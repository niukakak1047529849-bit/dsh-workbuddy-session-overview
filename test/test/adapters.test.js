import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cleanTitle,
  cjkTitleFrom,
  structuredTimes,
  utf16Field,
  secondsOrMsToMs,
  dshAdapter,
  collectSessions
} from '../adapters/index.js';

function cloneDouble(field, value) {
  const head = Buffer.from(String.fromCharCode(field.length) + field + 'N', 'latin1');
  const buf = Buffer.alloc(head.length + 8);
  head.copy(buf, 0);
  buf.writeDoubleLE(value, head.length);
  return buf;
}

function makeHome(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-wbov-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  return home;
}

function writeDshSession(home, name, record) {
  const dir = path.join(home, '.dsh', 'storages', 'session_projcache', 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), typeof record === 'string' ? record : JSON.stringify({ record }), 'utf8');
}

test('cleanTitle collapses whitespace, enforces fallback and length limit', () => {
  assert.equal(cleanTitle('  hello \n\t world  ', 'fb'), 'hello world');
  assert.equal(cleanTitle('   ', 'fallback'), 'fallback');
  assert.equal(cleanTitle(null, 'fallback'), 'fallback');
  assert.equal(cleanTitle('x'.repeat(300), 'fb').length, 180);
});

test('secondsOrMsToMs upgrades seconds and keeps milliseconds', () => {
  assert.equal(secondsOrMsToMs(0), 0);
  assert.equal(secondsOrMsToMs(undefined), 0);
  assert.equal(secondsOrMsToMs(1760354527), 1760354527000);
  assert.equal(secondsOrMsToMs(1793704121), 1793704121000);
  assert.equal(secondsOrMsToMs(1760354527000), 1760354527000);
});

test('structuredTimes reads little-endian structured-clone doubles per field', () => {
  const updated = 1760524800000;
  const ts = 1760611200000;
  const buf = Buffer.concat([
    Buffer.from('prefix', 'latin1'),
    cloneDouble('updatedAt', updated),
    Buffer.from('middle', 'latin1'),
    cloneDouble('ts', ts),
    cloneDouble('createdAt', 42), // out of the plausible millisecond range
    cloneDouble('updatedAt', updated + 1000)
  ]);
  assert.deepEqual(structuredTimes(buf, 'updatedAt'), [updated, updated + 1000]);
  assert.deepEqual(structuredTimes(buf, 'ts'), [ts]);
  assert.deepEqual(structuredTimes(buf, 'createdAt'), []);
  assert.deepEqual(structuredTimes(buf, 'missing'), []);
});

test('utf16Field decodes a marked two-byte field and rejects bad lengths', () => {
  const title = '帮我整理工作区会话';
  const text = Buffer.from(title, 'utf16le');
  const marker = '\x04name\x63';
  const good = Buffer.concat([
    Buffer.from('pad', 'latin1'),
    Buffer.from(marker, 'latin1'),
    Buffer.from([text.length]),
    text,
    Buffer.from('tail', 'latin1')
  ]);
  assert.equal(utf16Field(good, marker), title);

  const odd = Buffer.concat([Buffer.from(marker, 'latin1'), Buffer.from([text.length - 1]), text]);
  assert.equal(utf16Field(odd, marker), '');
  assert.equal(utf16Field(Buffer.from('no marker here', 'latin1'), marker), '');
  assert.equal(utf16Field(Buffer.from(marker, 'latin1'), marker), '');
});

test('cjkTitleFrom extracts the UTF-16LE title from either byte alignment without crashing', () => {
  const title = '请帮我整理本周的工作总结报告';
  const text = Buffer.from(title, 'utf16le');
  // Byte offset of the title is odd relative to the marker, so the scanner has to try shift=1.
  const buf = Buffer.concat([Buffer.from('name', 'latin1'), Buffer.from([0]), text]);
  const found = cjkTitleFrom(buf, 'name');
  assert.ok(found.length >= 4, `expected a title, got ${JSON.stringify(found)}`);
  assert.ok(title.includes(found), `unexpected title ${JSON.stringify(found)}`);

  // Odd-length input must not throw or corrupt the heap (Node 24.19 regression guard).
  assert.doesNotThrow(() => cjkTitleFrom(Buffer.from([1, 2, 3, 4, 5]), 'name'));
  assert.equal(cjkTitleFrom(Buffer.from([0, 1, 2]), 'missing'), '');
});

test('dshAdapter reads session fixtures, skips blanks and tolerates broken JSON', async (t) => {
  const home = makeHome(t);
  writeDshSession(home, 'abc123.json', {
    identity: { createdAt: 1760000000000, cwd: 'C:/work/demo' },
    rows: {
      title: { val: '测试会话' },
      sessionListMetadata: { val: { lastPromptAt: 1760000100000 } },
      turnOutline: { val: { turns: [{ prompt: '第一轮提问' }] } },
      sessionStats: { val: { steps: 3 } },
      tokenMeasurement: { val: { anchor: { usage: { totalTokens: 1234 } } } }
    }
  });
  writeDshSession(home, 'blank.json', {
    identity: { createdAt: 1760000000001, cwd: 'C:/work/blank' },
    rows: { sessionListMetadata: { val: { blank: true } } }
  });
  writeDshSession(home, 'broken.json', 'not valid json');

  assert.equal(dshAdapter.detect(home), true);
  const rows = await dshAdapter.read(home);
  assert.equal(rows.length, 1);
  const row = rows[0];
  assert.equal(row.id, 'abc123');
  assert.equal(row.source, 'dsh');
  assert.equal(row.title, '测试会话');
  assert.equal(row.preview, '第一轮提问');
  assert.equal(row.cwd, 'C:/work/demo');
  assert.equal(row.createdAt, 1760000000000);
  assert.equal(row.updatedAt, 1760000100000);
  assert.equal(row.turns, 1);
  assert.equal(row.steps, 3);
  assert.equal(row.tokens, 1234);
  assert.equal(row.status, 'completed');
  assert.equal(row.cloudCached, false);
});

test('collectSessions skips unauthorized cloud caches and reports pendingAuth', async (t) => {
  const home = makeHome(t);
  writeDshSession(home, 'local-1.json', {
    identity: { createdAt: 1760000000000, cwd: 'C:/work/demo' },
    rows: { title: { val: '本地会话' }, turnOutline: { val: { turns: [{ prompt: 'hi' }] } } }
  });
  const doubaoDir = path.join(
    home, 'AppData', 'Local', 'Doubao', 'User Data', 'Default', 'IndexedDB',
    'chrome_doubao-chat_0.indexeddb.leveldb'
  );
  fs.mkdirSync(doubaoDir, { recursive: true });
  fs.writeFileSync(path.join(doubaoDir, 'CURRENT'), 'MANIFEST-000001\n', 'utf8');

  const payload = await collectSessions(home, { authorizedSources: [] });
  assert.deepEqual(payload.errors, []);
  assert.equal(payload.sessions.length, 1);
  assert.equal(payload.sessions[0].id, 'local-1');
  assert.deepEqual(payload.dsh.map((r) => r.id), ['local-1']);
  assert.deepEqual(payload.workbuddy, []);
  const byId = Object.fromEntries(payload.sources.map((s) => [s.id, s]));
  assert.equal(byId.doubao.detected, true);
  assert.equal(byId.doubao.pendingAuth, true);
  assert.equal(byId.doubao.authorized, false);
  assert.equal(byId.doubao.requiresAuth, true);
  assert.equal(byId.dsh.pendingAuth, false);
  assert.equal(byId.kimi.detected, false);
});
