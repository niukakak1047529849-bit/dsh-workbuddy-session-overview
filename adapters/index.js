// Pluggable, read-only session adapters for the Session Overview plugin.
// Each adapter returns NormalizedSession[]:
// { id, source, title, preview, cwd, createdAt, updatedAt, turns, status, mode, model, cloudCached }
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { readLevelDb } from './leveldb.js';

const require = createRequire(import.meta.url);
const fsp = fs.promises;
const PREVIEW_LIMIT = 180;

export function cleanTitle(text, fallback) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  return s ? s.slice(0, PREVIEW_LIMIT) : fallback;
}

async function withTempCopy(src, fn) {
  const base = `dsh-wb-overview-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const tmpDir = os.tmpdir();
  const copied = [];
  try {
    for (const suffix of ['', '-wal', '-shm']) {
      const from = src + suffix;
      if (!fs.existsSync(from)) continue;
      const to = path.join(tmpDir, base + suffix);
      await fsp.copyFile(from, to);
      copied.push(to);
    }
    return await fn(path.join(tmpDir, base));
  } finally {
    for (const file of copied) {
      try { await fsp.unlink(file); } catch { /* best effort */ }
    }
  }
}

async function withLevelDbSnapshot(src, fn) {
  const base = `dsh-wb-leveldb-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const tmp = path.join(os.tmpdir(), base);
  try {
    await fsp.cp(src, tmp, { recursive: true });
    return await fn(tmp);
  } finally {
    try { await fsp.rm(tmp, { recursive: true, force: true }); } catch { /* best effort */ }
  }
}

// ---- DSH ---------------------------------------------------------------
export const dshAdapter = {
  id: 'dsh',
  label: 'DSH',
  color: '#4f8cff',
  detect(home) {
    return fs.existsSync(path.join(home, '.dsh', 'storages', 'session_projcache', 'sessions'));
  },
  async read(home) {
    const dir = path.join(home, '.dsh', 'storages', 'session_projcache', 'sessions');
    if (!fs.existsSync(dir)) return [];
    const names = fs.readdirSync(dir).filter((name) => name.endsWith('.json'));
    const parsedList = await Promise.all(names.map(async (name) => {
      try { return JSON.parse(await fsp.readFile(path.join(dir, name), 'utf8')); }
      catch { return null; }
    }));
    const out = [];
    for (let i = 0; i < names.length; i++) {
      const parsed = parsedList[i];
      if (!parsed) continue;
      const record = parsed && parsed.record;
      if (!record || !record.identity) continue;
      const rows = record.rows || {};
      const meta = rows.sessionListMetadata && rows.sessionListMetadata.val;
      const turns = (rows.turnOutline && rows.turnOutline.val && rows.turnOutline.val.turns) || [];
      const title = (rows.title && rows.title.val) || (turns[0] && turns[0].prompt) || '';
      if (meta && meta.blank && !title && turns.length === 0) continue;
      const createdAt = Number(record.identity.createdAt) || 0;
      const lastPromptAt = meta && Number(meta.lastPromptAt);
      const stats = (rows.sessionStats && rows.sessionStats.val) || {};
      const usage = (rows.tokenMeasurement && rows.tokenMeasurement.val && rows.tokenMeasurement.val.anchor
        && rows.tokenMeasurement.val.anchor.usage) || {};
      out.push({
        id: names[i].slice(0, -5),
        source: 'dsh',
        title: cleanTitle(title, 'Untitled session'),
        preview: turns[0] && turns[0].prompt ? String(turns[0].prompt).slice(0, PREVIEW_LIMIT) : '',
        cwd: record.identity.cwd || '',
        createdAt,
        updatedAt: lastPromptAt || createdAt,
        turns: turns.length,
        steps: Number(stats.steps) || 0,
        tokens: Number(usage.totalTokens) || 0,
        status: stats.openStep ? 'active' : 'completed',
        cloudCached: false
      });
    }
    return out;
  }
};

// ---- WorkBuddy ---------------------------------------------------------
export const workbuddyAdapter = {
  id: 'workbuddy',
  label: 'WorkBuddy',
  color: '#00b96b',
  detect(home) {
    return fs.existsSync(path.join(home, '.workbuddy', 'workbuddy.db'));
  },
  async read(home) {
    const src = path.join(home, '.workbuddy', 'workbuddy.db');
    if (!fs.existsSync(src)) return [];
    return await withTempCopy(src, (mainCopy) => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(mainCopy, { readOnly: true });
      try {
        const rows = db.prepare(
          'SELECT id, cwd, title, custom_title, status, mode, model, created_at, updated_at, last_activity_at'
          + ' FROM sessions WHERE deleted_at IS NULL'
          + ' ORDER BY COALESCE(last_activity_at, updated_at, created_at) DESC'
        ).all();
        return rows.map((r) => {
          const createdAt = Number(r.created_at) || 0;
          return {
            id: String(r.id),
            source: 'workbuddy',
            title: cleanTitle(r.custom_title || r.title, 'Untitled session'),
            preview: '',
            cwd: String(r.cwd || ''),
            createdAt,
            updatedAt: Number(r.last_activity_at) || Number(r.updated_at) || createdAt,
            status: String(r.status || ''),
            mode: String(r.mode || ''),
            model: String(r.model || ''),
            cloudCached: false
          };
        });
      } finally {
        db.close();
      }
    });
  }
};

// ---- Qwen Work / 通义千问 ----------------------------------------------
export const qwenAdapter = {
  id: 'qwen',
  label: '通义千问',
  color: '#7c5cff',
  detect(home) {
    return fs.existsSync(path.join(home, 'AppData', 'Roaming', 'QwenWorkCN', 'data', 'agents.db'));
  },
  async read(home) {
    const src = path.join(home, 'AppData', 'Roaming', 'QwenWorkCN', 'data', 'agents.db');
    if (!fs.existsSync(src)) return [];
    return await withTempCopy(src, (mainCopy) => {
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(mainCopy, { readOnly: true });
      try {
        const rows = db.prepare(
          'SELECT c.id, c.name, c.created_at, c.updated_at, c.chat_type, c.worktree_path,'
          + ' (SELECT m.searchable_text FROM messages m WHERE m.chat_id = c.id ORDER BY m.sequence ASC LIMIT 1) AS first_prompt,'
          + ' (SELECT COUNT(*) FROM messages m WHERE m.chat_id = c.id) AS msg_count'
          + ' FROM chats c WHERE c.deleted_at IS NULL'
          + ' ORDER BY COALESCE(c.updated_at, c.created_at) DESC'
        ).all();
        return rows.map((r) => {
          const createdAt = Number(r.created_at) || 0;
          const updatedAt = Number(r.updated_at) || createdAt;
          return {
            id: String(r.id),
            source: 'qwen',
            title: cleanTitle(r.name, '通义千问会话'),
            preview: String(r.first_prompt || '').slice(0, PREVIEW_LIMIT),
            cwd: String(r.worktree_path || ''),
            createdAt,
            updatedAt: updatedAt > 1e12 ? Math.round(updatedAt / 1000) : updatedAt,
            turns: Number(r.msg_count) || 0,
            status: 'completed',
            mode: String(r.chat_type || ''),
            model: '',
            cloudCached: false
          };
        });
      } finally {
        db.close();
      }
    });
  }
};

// ---- Blink/V8 IndexedDB text helpers -----------------------------------
// Common Chinese characters help separate real text from ASCII-in-UTF16 mojibake
// (e.g. "content" read at an odd byte offset becomes "潣瑮湥").
const COMMON_HAN = new Set(
  '的一是不了人我在有他这为之大来以个中上们到说国和地也子时道出而要于就下得可你年生自会那后能对着事其里所去行过家十用发天如然作方成者多日都三小军二无同么经法当起与好看学进种将还分此心前面又定见只主没公从' +
  '知全文三入正业外将两高间由问很最重并物手应战向头文体政美相见被利什二等产或新己制身果加西斯月话合回特代内信表化老给世位次度门任常先海通教儿原东声提立及比员解水名真论处走义各入几口认条平系气题活尔更别打女变四神总何电数安少报才结反受目太量再感建务做接必场件计管期市直德资命山金指克许统区保至队形社便空决治展马科司五基眼书非则听白却界达光放强即像难且权思王象完设式色路记南品住告类求据程北边死张该交规万取拉格望觉术领共确传师观清今切院让识候带导争运笑飞风步改收根干造言联持组每济车亲极林服快办议往元英士证近失转夫令准布始怎呢存未远叫台单影具罗字爱击流备兵连调深商算质团集百需价花党华城石级整府离况亚请技际约示复病息究线似官火断精满支视消越器容照须九增研写称企功包片史委乎查轻易早曾除农找装广显吧阿李标谈吃图念六引历首医局突专费号尽另周较注语仅考落青随选列武红响推势参希古众构房半节土投某案黑维革划敌致陈律足态护七增念测' +
  '输液监护系统按照国家新规电量耗尽关机前需要有什么动作譬如否夹紧管路松开保持原状安装使用配置连接网络文件数据代码程序功能测试修复优化总结分析整理对比说明报告示例教程文档窗口页面按钮菜单工具插件会话记录云端本地登录同步导出导入消息标题内容时间状态模型智能助手问答对话请帮我给一下这个那个如何哪些是否能否可以没有因为所以但是如果然后还要以及或者关于通过根据按照'
);
const RUN_PUNCT = '，。？！：、（）【】-_. ';

function isRunChar(ch) {
  if (!ch) return false;
  const n = ch.charCodeAt(0);
  return (n >= 0x4e00 && n <= 0x9fff)
    || (n >= 0x30 && n <= 0x39)
    || (n >= 0x41 && n <= 0x5a)
    || (n >= 0x61 && n <= 0x7a)
    || RUN_PUNCT.includes(ch);
}

function coherentChinese(run) {
  let start = 0;
  while (start < run.length && !COMMON_HAN.has(run[start])) start++;
  if (start >= run.length) return '';
  let end = run.length;
  while (end > start + 2 && !COMMON_HAN.has(run[end - 1])) end--;
  const s = run.slice(start, end).trim();
  const common = [...s].filter((c) => COMMON_HAN.has(c)).length;
  if (s.length < 4 || common < 2) return '';
  return s;
}

export function cjkTitleFrom(value, marker) {
  const latin = value.toString('latin1');
  const at = marker ? latin.indexOf(marker) : -1;
  const start = at >= 0 ? at : 0;
  const slice = value.subarray(start, Math.min(value.length, start + 3000));
  let best = '';
  for (const shift of [0, 1]) {
    const sub = slice.subarray(shift);
    // Node 24.19 can corrupt the heap when decoding an odd-length buffer as
    // UTF-16LE; always decode an even number of bytes.
    const text = sub.subarray(0, sub.length - (sub.length % 2)).toString('utf16le');
    let run = '';
    for (let i = 0; i <= text.length; i++) {
      if (i < text.length && isRunChar(text[i])) {
        run += text[i];
        if (run.length > 140) run = run.slice(-140);
      } else {
        if (run.length >= 4) {
          const s = coherentChinese(run);
          if (s.length > best.length) best = s;
        }
        run = '';
      }
    }
  }
  return best.slice(0, PREVIEW_LIMIT);
}

// Blink/V8 IndexedDB structured clone stores Numbers as a 1-byte tag ('N')
// followed by an 8-byte little-endian IEEE754 double.
export function structuredTimes(value, field) {
  const s = value.toString('latin1');
  const needle = String.fromCharCode(field.length) + field + 'N';
  const out = [];
  let at = -1;
  while ((at = s.indexOf(needle, at + 1)) >= 0) {
    const pos = at + needle.length;
    if (pos + 8 > value.length) continue;
    const d = value.readDoubleLE(pos);
    if (Number.isFinite(d) && d > 1e11 && d < 1e14) out.push(d);
  }
  return out;
}

// Read a V8 two-byte string immediately following a known structured-clone
// field marker (e.g. "\x04name\x63"): tag 0x63, 1-byte byte length, UTF-16LE.
export function utf16Field(value, marker) {
  const latin = value.toString('latin1');
  const at = latin.indexOf(marker);
  if (at < 0) return '';
  const pos = at + marker.length;
  if (pos + 1 >= value.length) return '';
  const byteLen = value[pos];
  if (byteLen < 4 || byteLen % 2 || pos + 1 + byteLen > value.length) return '';
  return value.toString('utf16le', pos + 1, pos + 1 + byteLen);
}

export function secondsOrMsToMs(v) {
  if (!v) return 0;
  return v > 1e12 ? v : v * 1000;
}

// ---- Doubao / 豆包 (cloud list mirrored in local IndexedDB) -------------
export const doubaoAdapter = {
  id: 'doubao',
  label: '豆包',
  color: '#ff7a45',
  detect(home) {
    return fs.existsSync(path.join(home, 'AppData', 'Local', 'Doubao', 'User Data', 'Default', 'IndexedDB', 'chrome_doubao-chat_0.indexeddb.leveldb'));
  },
  async read(home) {
    const src = path.join(home, 'AppData', 'Local', 'Doubao', 'User Data', 'Default', 'IndexedDB', 'chrome_doubao-chat_0.indexeddb.leveldb');
    if (!fs.existsSync(src)) return [];
    return await withLevelDbSnapshot(src, (tmp) => {
      const values = [...readLevelDb(tmp).values()];
      const out = new Map();
      for (const value of values) {
        const s = value.toString('latin1');
        if (!s.includes('conversation-list-data-overall-v2')) continue;
        const ids = [...s.matchAll(/id\x22([\x01-\x7f])([0-9]{10,22})\x22\x0emessage_cursor/g)]
          .filter((m) => m[1].charCodeAt(0) === m[2].length);
        const names = [...s.matchAll(/\x22\x04name\x63([\x01-\x7f])/g)].map((m) => ({
          p: m.index,
          v: value.subarray(
            m.index + m[0].length,
            m.index + m[0].length + (m[1].charCodeAt(0) - (m[1].charCodeAt(0) % 2))
          ).toString('utf16le')
        }));
        const times = [...s.matchAll(/\x22\x0b(create_time|update_time)\x22([\x01-\x7f])([0-9]{9,13})/g)]
          .map((m) => ({ p: m.index, k: m[1], v: Number(m[3]) }));
        for (let i = 0; i < ids.length; i++) {
          const m = ids[i];
          const next = i + 1 < ids.length ? ids[i + 1].index : value.length;
          const id = m[2];
          const title = names.find((n) => n.p > m.index && n.p < next)?.v
            || cjkTitleFrom(value.subarray(m.index, Math.min(value.length, m.index + 1500)));
          const createdAt = secondsOrMsToMs(times.find((t) => t.p > m.index && t.p < next && t.k === 'create_time')?.v || 0);
          const updatedAt = secondsOrMsToMs(times.find((t) => t.p > m.index && t.p < next && t.k === 'update_time')?.v || 0);
          out.set(id, {
            id,
            source: 'doubao',
            title: cleanTitle(title, `豆包会话 ${id.slice(-6)}`),
            preview: '',
            cwd: '',
            createdAt,
            updatedAt: updatedAt || createdAt,
            status: 'completed',
            cloudCached: true
          });
        }
      }
      return [...out.values()];
    });
  }
};

// ---- Kimi 桌面版 (cloud cache mirrored in local IndexedDB) -------------
export const kimiAdapter = {
  id: 'kimi',
  label: 'Kimi',
  color: '#2f54eb',
  detect(home) {
    return fs.existsSync(path.join(home, 'AppData', 'Roaming', 'kimi-desktop', 'IndexedDB', 'https_www.kimi.com_0.indexeddb.leveldb'));
  },
  async read(home) {
    const src = path.join(home, 'AppData', 'Roaming', 'kimi-desktop', 'IndexedDB', 'https_www.kimi.com_0.indexeddb.leveldb');
    if (!fs.existsSync(src)) return [];
    return await withLevelDbSnapshot(src, (tmp) => {
      const values = [...readLevelDb(tmp).values()];
      const records = [];
      const alias = new Map();
      for (const value of values) {
        const s = value.toString('latin1');
        if (!s.includes('tempId"') && !s.includes('chatId"') && !s.includes('realId"')) continue;
        const tempId = (s.match(/tempId"\$([0-9a-z-]{20,40})/i) || s.match(/tempId"\(([0-9a-f-]{20,40})/i) || [])[1];
        const chatId = (s.match(/chatId"\$([0-9a-z-]{20,40})/i) || s.match(/chat:([0-9a-f-]{20,40})/i) || [])[1];
        const realId = (s.match(/realId"\$([0-9a-z-]{20,40})/i) || [])[1];
        const id = chatId || realId || tempId;
        if (!id) continue;
        if (tempId && (chatId || realId)) alias.set(tempId, chatId || realId);
        records.push({ value, s, id, hasName: s.includes('\x04name\x63') });
      }
      const out = new Map();
      for (const { value, id: rawId, hasName } of records) {
        const id = alias.get(rawId) || rawId;
        const title = (hasName ? utf16Field(value, '\x04name\x63') : '')
          || cjkTitleFrom(value, hasName ? 'name' : 'content');
        const content = utf16Field(value, '\x07content\x63')
          || cjkTitleFrom(value, 'content');
        const cTimes = structuredTimes(value, 'createdAt');
        const uTimes = [...structuredTimes(value, 'updatedAt'), ...structuredTimes(value, 'ts')];
        const createdAt = cTimes.length ? Math.min(...cTimes) : 0;
        const updatedAt = uTimes.length ? Math.max(...uTimes) : 0;
        const prev = out.get(id);
        if (prev) {
          if (createdAt && (!prev.createdAt || createdAt < prev.createdAt)) prev.createdAt = createdAt;
          if (updatedAt && updatedAt > prev.updatedAt) prev.updatedAt = updatedAt;
          if (hasName && !prev.fromName) { prev.title = title || prev.title; prev.fromName = true; }
          else if (!prev.fromName && title.length > prev.title.length) prev.title = title;
          if (content.length > prev.preview.length) prev.preview = content.slice(0, PREVIEW_LIMIT);
          continue;
        }
        out.set(id, {
          id,
          source: 'kimi',
          title: title || content || `Kimi 会话 ${id.slice(0, 8)}`,
          preview: content.slice(0, PREVIEW_LIMIT),
          cwd: '',
          createdAt,
          updatedAt: updatedAt || createdAt,
          status: 'completed',
          cloudCached: true,
          fromName: hasName
        });
      }
      return [...out.values()].map(({ fromName, ...row }) => ({
        ...row,
        updatedAt: row.updatedAt || row.createdAt
      }));
    });
  }
};

// ---- Codex (local desktop/CLI sessions in SQLite) -----------------------
function codexSecondsToMs(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n > 1e12 ? Math.round(n) : Math.round(n * 1000);
}

function codexCwd(cwd) {
  const s = String(cwd || '');
  if (s.startsWith('\\\\?\\UNC\\')) return '\\\\' + s.slice(8);
  if (s.startsWith('\\\\?\\')) return s.slice(4);
  return s;
}

function codexMode(source) {
  const s = String(source || '');
  if (s.startsWith('{')) {
    try {
      const parsed = JSON.parse(s);
      if (parsed && parsed.subagent) return 'subagent';
    } catch { /* keep raw source */ }
  }
  return s;
}

function latestCodexStateDb(dir) {
  let best = '';
  let bestVersion = -1;
  try {
    for (const name of fs.readdirSync(dir)) {
      const m = /^state_(\d+)\.sqlite$/.exec(name);
      if (!m) continue;
      const version = Number(m[1]);
      if (version > bestVersion) {
        bestVersion = version;
        best = path.join(dir, name);
      }
    }
  } catch { /* directory unreadable */ }
  return best;
}

function readCodexStateThreads(src) {
  return withTempCopy(src, (copy) => {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const hasThreads = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'threads'"
      ).get();
      if (!hasThreads) return [];
      const cols = new Set(db.prepare('PRAGMA table_info(threads)').all().map((c) => c.name));
      if (!cols.has('id')) return [];
      const wanted = ['id', 'title', 'cwd', 'created_at', 'updated_at', 'source', 'model_provider', 'archived', 'first_user_message']
        .filter((name) => cols.has(name));
      return db.prepare(`SELECT ${wanted.join(', ')} FROM threads`).all();
    } finally {
      db.close();
    }
  });
}

function readCodexLocalCatalog(src) {
  if (!fs.existsSync(src)) return [];
  return withTempCopy(src, (copy) => {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const hasCatalog = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'local_thread_catalog'"
      ).get();
      if (!hasCatalog) return [];
      const cols = new Set(db.prepare('PRAGMA table_info(local_thread_catalog)').all().map((c) => c.name));
      if (!cols.has('thread_id')) return [];
      const wanted = ['thread_id', 'display_title', 'cwd', 'source_created_at', 'source_updated_at', 'source_kind', 'model_provider', 'host_id']
        .filter((name) => cols.has(name));
      const select = wanted.map((name) => `c.${name} AS ${name}`).join(', ');
      const hasHosts = db.prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'local_thread_catalog_hosts'"
      ).get();
      if (hasHosts && cols.has('host_id')) {
        // Only threads hosted by this machine. Rows synced from a ChatGPT
        // account (host_kind = 'chatgpt') are cloud-derived and stay hidden.
        return db.prepare(
          `SELECT ${select} FROM local_thread_catalog c`
          + ' JOIN local_thread_catalog_hosts h ON h.host_id = c.host_id'
          + " WHERE h.host_kind = 'local'"
        ).all();
      }
      if (!cols.has('host_id')) return db.prepare(`SELECT ${select} FROM local_thread_catalog c`).all();
      return db.prepare(`SELECT ${select} FROM local_thread_catalog c WHERE c.host_id = 'local'`).all();
    } finally {
      db.close();
    }
  });
}

export const codexAdapter = {
  id: 'codex',
  label: 'Codex',
  color: '#0d9488',
  detect(home) {
    return fs.existsSync(path.join(home, '.codex'));
  },
  async read(home) {
    const dir = path.join(home, '.codex');
    if (!fs.existsSync(dir)) return [];
    const out = new Map();
    const stateDb = latestCodexStateDb(dir);
    const threads = stateDb ? await readCodexStateThreads(stateDb) : [];
    for (const row of threads) {
      const id = String(row.id || '');
      if (!id) continue;
      const title = row.title || row.first_user_message || '';
      const createdAt = codexSecondsToMs(row.created_at);
      const updatedAt = codexSecondsToMs(row.updated_at) || createdAt;
      out.set(id, {
        id,
        source: 'codex',
        title: cleanTitle(title, `Codex 会话 ${id.slice(0, 8)}`),
        preview: row.first_user_message && row.first_user_message !== title
          ? String(row.first_user_message).slice(0, PREVIEW_LIMIT) : '',
        cwd: codexCwd(row.cwd),
        createdAt,
        updatedAt,
        status: Number(row.archived) ? 'archived' : 'completed',
        mode: codexMode(row.source),
        model: String(row.model_provider || ''),
        cloudCached: false
      });
    }
    const catalog = await readCodexLocalCatalog(path.join(dir, 'sqlite', 'codex.db'));
    for (const row of catalog) {
      const id = String(row.thread_id || '');
      if (!id) continue;
      const createdAt = codexSecondsToMs(row.source_created_at);
      const updatedAt = codexSecondsToMs(row.source_updated_at);
      const existing = out.get(id);
      if (existing) {
        if (!existing.createdAt && createdAt) existing.createdAt = createdAt;
        const bestUpdated = Math.max(existing.updatedAt || 0, updatedAt || 0);
        if (bestUpdated) existing.updatedAt = bestUpdated;
        if (!existing.cwd && row.cwd) existing.cwd = codexCwd(row.cwd);
        if (!existing.model && row.model_provider) existing.model = String(row.model_provider);
        if (!existing.mode && row.source_kind) existing.mode = String(row.source_kind);
        // A catalog title ending in an ellipsis is truncated upstream; prefer
        // it only when no full title was available from the state database.
        const catalogTitle = String(row.display_title || '').trim();
        if ((!existing.title || existing.title.startsWith('Codex 会话 ')) && catalogTitle) {
          existing.title = cleanTitle(catalogTitle, existing.title);
        }
        continue;
      }
      out.set(id, {
        id,
        source: 'codex',
        title: cleanTitle(row.display_title, `Codex 会话 ${id.slice(0, 8)}`),
        preview: '',
        cwd: codexCwd(row.cwd),
        createdAt,
        updatedAt: updatedAt || createdAt,
        status: 'completed',
        mode: String(row.source_kind || ''),
        model: String(row.model_provider || ''),
        cloudCached: false
      });
    }
    return [...out.values()];
  }
};

export const ADAPTERS = [dshAdapter, workbuddyAdapter, qwenAdapter, doubaoAdapter, kimiAdapter, codexAdapter];

const CLOUD_AUTH_SOURCES = new Set(['doubao', 'kimi', 'qwen']);
// Sources that actually mirror cloud conversations into a local LevelDB cache.
const CLOUD_CACHE_SOURCES = new Set(['doubao', 'kimi']);

// Collect from every adapter independently; one failure never blocks others.
export async function collectSessions(home = os.homedir(), options = {}) {
  const generatedAt = Date.now();
  const authorized = options.authorizedSources instanceof Set
    ? options.authorizedSources
    : new Set(options.authorizedSources || []);
  const bySource = Object.create(null);
  const errors = [];
  const results = await Promise.all(ADAPTERS.map(async (adapter) => {
    const detected = adapter.detect(home);
    const entry = {
      id: adapter.id,
      label: adapter.label,
      color: adapter.color,
      detected,
      requiresAuth: CLOUD_AUTH_SOURCES.has(adapter.id),
      authorized: authorized.has(adapter.id),
      hiddenCloud: 0,
      pendingAuth: false
    };
    if (!detected) {
      bySource[adapter.id] = [];
      return { entry, rows: [] };
    }
    // Unauthorized cloud caches are never copied or scanned; only a cheap
    // existence probe runs so the UI can show a "pending authorization" hint.
    if (CLOUD_CACHE_SOURCES.has(adapter.id) && !authorized.has(adapter.id)) {
      entry.pendingAuth = true;
      bySource[adapter.id] = [];
      return { entry, rows: [] };
    }
    try {
      const rows = await adapter.read(home);
      const visible = [];
      for (const row of rows) {
        if (row.cloudCached && !authorized.has(row.source)) {
          entry.hiddenCloud++;
          continue;
        }
        visible.push(row);
      }
      bySource[adapter.id] = visible;
      return { entry, rows: visible };
    } catch (error) {
      bySource[adapter.id] = [];
      errors.push(`${adapter.label}: ${error && error.message ? error.message : String(error)}`);
      return { entry, rows: [] };
    }
  }));
  const sources = results.map((r) => r.entry);
  const sessions = results.flatMap((r) => r.rows);
  sessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
  return { generatedAt, dsh: bySource.dsh || [], workbuddy: bySource.workbuddy || [], sources, sessions, errors };
}
