/**
 * Host half of dsh-workbuddy-session-overview.
 *
 * Reads the two local session stores on demand and exposes them through a
 * loopback-only, same-origin WebServer route for the Client sidebar page.
 * WorkBuddy's SQLite file can be exclusively locked while WorkBuddy is running,
 * so this copies it to a temporary file before reading it read-only.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

export const inject = ['webServer'];

const ROUTE = '/plugins/dsh-workbuddy-session-overview/sessions';
const LEGACY_ROUTE = '/plugin-dsh-workbuddy-session-overview/sessions';
const PREVIEW_LIMIT = 180;

function readDshSessions(home) {
  const dir = path.join(home, '.dsh', 'storages', 'session_projcache', 'sessions');
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    const file = path.join(dir, name);
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue;
    }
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
    const updatedAt = lastPromptAt || createdAt;
    out.push({
      id: name.slice(0, -5),
      source: 'dsh',
      title: String(title).slice(0, PREVIEW_LIMIT) || 'Untitled session',
      preview: turns[0] && turns[0].prompt ? String(turns[0].prompt).slice(0, PREVIEW_LIMIT) : '',
      cwd: record.identity.cwd || '',
      createdAt,
      updatedAt,
      turns: turns.length,
      steps: Number(stats.steps) || 0,
      tokens: Number(usage.totalTokens) || 0,
      status: stats.openStep ? 'active' : 'completed'
    });
  }
  return out;
}

function readWorkBuddySessions(home) {
  const src = path.join(home, '.workbuddy', 'workbuddy.db');
  if (!fs.existsSync(src)) return [];
  const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite');
  const base = `dsh-wb-overview-${process.pid}-${Date.now()}`;
  const tmpDir = os.tmpdir();
  const copied = [];
  const sidecars = ['-wal', '-shm'];
  let db;
  try {
    for (const suffix of ['', ...sidecars]) {
      const from = src + suffix;
      if (!fs.existsSync(from)) continue;
      const to = path.join(tmpDir, base + suffix);
      fs.copyFileSync(from, to);
      copied.push(to);
    }
    const mainCopy = path.join(tmpDir, base);
    db = new DatabaseSync(mainCopy, { readOnly: true });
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
        title: String(r.custom_title || r.title || '').slice(0, PREVIEW_LIMIT) || 'Untitled session',
        preview: '',
        cwd: String(r.cwd || ''),
        createdAt,
        updatedAt: Number(r.last_activity_at) || Number(r.updated_at) || createdAt,
        status: String(r.status || ''),
        mode: String(r.mode || ''),
        model: String(r.model || '')
      };
    });
  } finally {
    if (db) db.close();
    for (const file of copied) {
      try { fs.unlinkSync(file); } catch { /* best effort */ }
    }
  }
}

export function apply(ctx) {
  const handler = (req, res) => {
      if (req.method !== 'GET') {
        res.writeHead(405, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'method not allowed' }));
        return;
      }
      const remote = req.socket && req.socket.remoteAddress;
      if (remote && !/^127\.|^::1$|^::ffff:127\./.test(remote)) {
        res.writeHead(403, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'loopback only' }));
        return;
      }
      const home = os.homedir();
      const errors = [];
      let dsh = [];
      let workbuddy = [];
      try {
        dsh = readDshSessions(home);
      } catch (error) {
        errors.push(`DSH: ${error && error.message ? error.message : String(error)}`);
      }
      try {
        workbuddy = readWorkBuddySessions(home);
      } catch (error) {
        errors.push(`WorkBuddy: ${error && error.message ? error.message : String(error)}`);
      }
      const body = JSON.stringify({ generatedAt: Date.now(), dsh, workbuddy, errors });
      res.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'content-length': Buffer.byteLength(body)
      });
    res.end(body);
  };
  return ctx.effect(() => [
    ctx.webServer.register({ kind: 'exact', path: ROUTE, auth: 'anonymous', handler }),
    // Legacy route kept for clients loaded before the package rename.
    ctx.webServer.register({ kind: 'exact', path: LEGACY_ROUTE, auth: 'anonymous', handler })
  ]);
}
