import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  cleanTitle,
  cjkTitleFrom,
  structuredTimes,
  utf16Field,
  secondsOrMsToMs,
  dshAdapter,
  qwenAdapter,
  codexAdapter,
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

test('codexAdapter merges state threads with the local catalog and skips synced cloud threads', async (t) => {
  const home = makeHome(t);
  const codexDir = path.join(home, '.codex');
  const sqliteDir = path.join(codexDir, 'sqlite');
  fs.mkdirSync(sqliteDir, { recursive: true });

  const statePath = path.join(codexDir, 'state_5.sqlite');
  const stateDb = new DatabaseSync(statePath);
  stateDb.exec(
    'CREATE TABLE threads (id TEXT, title TEXT, cwd TEXT, created_at INTEGER, updated_at INTEGER,'
    + ' source TEXT, model_provider TEXT, archived INTEGER, first_user_message TEXT)'
  );
  const insertThread = stateDb.prepare('INSERT INTO threads VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  insertThread.run('thread-local-1', '真实标题：完整标题', '\\\\?\\C:\\work\\demo', 1790216078, 1790229049, 'vscode', 'openai', 0, 'hi');
  insertThread.run('thread-local-2', '', '\\\\?\\C:\\work\\demo', 1790300000, 1790300100, '{"subagent":{"other":"guardian"}}', 'openai', 1, '仅首条消息');
  stateDb.close();

  const catalogDb = new DatabaseSync(path.join(sqliteDir, 'codex.db'));
  catalogDb.exec(
    'CREATE TABLE local_thread_catalog_hosts (host_id TEXT, host_kind TEXT);'
    + 'CREATE TABLE local_thread_catalog (host_id TEXT, thread_id TEXT, display_title TEXT, cwd TEXT,'
    + ' source_created_at REAL, source_updated_at REAL, source_kind TEXT, model_provider TEXT);'
  );
  const insertHost = catalogDb.prepare('INSERT INTO local_thread_catalog_hosts VALUES (?, ?)');
  insertHost.run('local', 'local');
  insertHost.run('chatgpt:account-1', 'chatgpt');
  const insertCatalog = catalogDb.prepare('INSERT INTO local_thread_catalog VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  insertCatalog.run('local', 'thread-local-1', '目录里被截断的标题…', null, 1790216078, 1790229100, 'vscode', 'openai');
  insertCatalog.run('local', 'thread-cat-3', '仅在目录中的本地线程', null, 1790400000.5, 1790400100.25, 'cli', 'openai');
  insertCatalog.run('chatgpt:account-1', 'thread-cloud-9', 'ChatGPT 云端线程', null, 1790500000, 1790500100, 'chatgpt', 'openai');
  catalogDb.close();

  assert.equal(codexAdapter.detect(home), true);
  const rows = await codexAdapter.read(home);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.deepEqual(Object.keys(byId).sort(), ['thread-cat-3', 'thread-local-1', 'thread-local-2']);
  assert.equal(byId['thread-cloud-9'], undefined);

  const merged = byId['thread-local-1'];
  assert.equal(merged.source, 'codex');
  assert.equal(merged.title, '真实标题：完整标题');
  assert.equal(merged.cwd, 'C:\\work\\demo');
  assert.equal(merged.createdAt, 1790216078000);
  assert.equal(merged.updatedAt, 1790229100000);
  assert.equal(merged.mode, 'vscode');
  assert.equal(merged.model, 'openai');
  assert.equal(merged.status, 'completed');
  assert.equal(merged.cloudCached, false);

  const subagent = byId['thread-local-2'];
  assert.equal(subagent.title, '仅首条消息');
  assert.equal(subagent.mode, 'subagent');
  assert.equal(subagent.status, 'archived');
  assert.equal(subagent.createdAt, 1790300000000);

  const catalogOnly = byId['thread-cat-3'];
  assert.equal(catalogOnly.title, '仅在目录中的本地线程');
  assert.equal(catalogOnly.mode, 'cli');
  assert.equal(catalogOnly.createdAt, 1790400000500);
  assert.equal(catalogOnly.updatedAt, 1790400100250);
  assert.equal(catalogOnly.cwd, '');
});

test('qwenAdapter normalizes both millisecond and second timestamps to ms', async (t) => {
  const home = makeHome(t);
  const dir = path.join(home, 'AppData', 'Roaming', 'QwenWorkCN', 'data');
  fs.mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'agents.db'));
  db.exec(
    'CREATE TABLE chats (id TEXT, name TEXT, created_at REAL, updated_at REAL, deleted_at REAL, chat_type TEXT, worktree_path TEXT);'
    + 'CREATE TABLE messages (chat_id TEXT, sequence INTEGER, searchable_text TEXT);'
  );
  const insert = db.prepare('INSERT INTO chats VALUES (?, ?, ?, ?, ?, ?, ?)');
  insert.run('ms-chat', '毫秒时间戳会话', 1790000000000, 1790000100000, null, 'task', 'C:\\work\\ms');
  insert.run('s-chat', '秒时间戳会话', 1790000000, 1790000200, null, 'task', 'C:\\work\\s');
  db.close();

  const rows = await qwenAdapter.read(home);
  const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  assert.equal(rows.length, 2);
  assert.equal(byId['ms-chat'].createdAt, 1790000000000);
  assert.equal(byId['ms-chat'].updatedAt, 1790000100000);
  assert.equal(byId['s-chat'].createdAt, 1790000000000);
  assert.equal(byId['s-chat'].updatedAt, 1790000200000);
  for (const r of rows) {
    assert.ok(r.createdAt > 1e12, `${r.id} createdAt must be milliseconds`);
    assert.ok(r.updatedAt > 1e12, `${r.id} updatedAt must be milliseconds`);
  }
});
