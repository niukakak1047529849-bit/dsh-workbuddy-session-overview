/**
 * Host half of dsh-workbuddy-session-overview.
 *
 * Reads local session stores through pluggable read-only adapters and exposes
 * them through loopback-only, same-origin WebServer routes for the Client page.
 * SQLite and IndexedDB/LevelDB stores are always read from temporary snapshots
 * so a running app's exclusive lock never blocks or corrupts the source.
 *
 * Cloud-cached sessions are gated by an explicit account authorization stored in
 * DSH's credential records via ctx.authorization / ctx.credentials. The plugin
 * never collects vendor usernames or passwords.
 */
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { collectSessions } from './adapters/index.js';

export const inject = ['webServer', 'authorization', 'credentials'];

const SCOPE = 'dsh-workbuddy-session-overview';
const ROUTE = '/plugins/dsh-workbuddy-session-overview/sessions';
const LEGACY_ROUTE = '/plugin-dsh-workbuddy-session-overview/sessions';
const AUTH_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization';
const BEGIN_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization/begin';
const REVOKE_ROUTE = '/plugins/dsh-workbuddy-session-overview/authorization/revoke';
const OPEN_ROUTE = '/plugins/dsh-workbuddy-session-overview/open-directory';

// Sources whose cloud conversations are mirrored into a local cache by their
// official desktop app. Authorizing only unlocks reading that local cache.
const AUTHORIZABLE = [
  { id: 'doubao', label: '豆包', loginUrl: 'https://www.doubao.com/chat/' },
  { id: 'kimi', label: 'Kimi', loginUrl: 'https://www.kimi.com/' },
  { id: 'qwen', label: '通义千问', loginUrl: 'https://chat.qwen.ai/' }
];
const METHOD = 'official-login';
const CACHE_TTL_MS = 8000;

function keyOf(source) {
  return `${SCOPE}/${source}`;
}

function send(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body)
  });
  res.end(body);
}

function allowed(req) {
  const remote = req.socket && req.socket.remoteAddress;
  if (remote && !/^127\.|^::1$|^::ffff:127\./.test(remote)) return false;
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 16384) throw new Error('request too large');
  }
  return raw ? JSON.parse(raw) : {};
}

async function readGrants(ctx) {
  const grants = {};
  for (const item of AUTHORIZABLE) {
    try {
      const record = await ctx.credentials.readRecord(keyOf(item.id));
      const payload = record && record.kind === 'grant' && record.payload && typeof record.payload === 'object'
        ? record.payload : {};
      grants[item.id] = {
        authorized: Boolean(record && record.kind === 'grant'),
        authorizedAt: Number(payload.authorizedAt) || 0,
        scope: payload.scope || 'local-cloud-cache'
      };
    } catch {
      grants[item.id] = { authorized: false, authorizedAt: 0, scope: 'local-cloud-cache' };
    }
  }
  return grants;
}

function authorizedSet(grants) {
  return new Set(Object.keys(grants).filter((id) => grants[id] && grants[id].authorized));
}

function authSnapshot(grants) {
  return {
    items: AUTHORIZABLE.map((item) => ({
      ...item,
      method: METHOD,
      grantsKey: keyOf(item.id),
      authorized: Boolean(grants[item.id] && grants[item.id].authorized),
      authorizedAt: grants[item.id] ? grants[item.id].authorizedAt : 0
    }))
  };
}

export function apply(ctx) {
  // Short-lived result cache keyed by the authorized-source set. Authorization
  // changes invalidate it immediately, so switching grants is never stale.
  let cache = null;
  // Workspace directories that were actually observed in session results; the
  // open-directory route refuses anything else.
  let knownCwds = new Set();
  const rememberCwds = (payload) => {
    knownCwds = new Set((payload.sessions || []).map((row) => row && row.cwd).filter(Boolean));
  };
  const authKey = (set) => [...set].sort().join(',');

  const registerFlows = () => {
    const disposers = [];
    for (const item of AUTHORIZABLE) {
      const key = keyOf(item.id);
      disposers.push(ctx.authorization.registerFlow({
        key,
        label: `${item.label} 账号授权`,
        methods: [{ id: METHOD, label: '打开官方登录并授权' }],
        async run(session) {
          session.notify({
            message: `请在 ${item.label} 官方客户端或网页完成登录，然后回到 DSH 点击「已完成登录，确认授权」`,
            url: item.loginUrl
          });
          const answer = await session.prompt({
            kind: 'select',
            message: `是否确认授权读取 ${item.label} 已同步到本机的云端会话缓存？`,
            options: [
              { id: 'done', label: '已完成登录，确认授权' },
              { id: 'cancel', label: '暂不授权' }
            ]
          });
          if (answer !== 'done') throw new Error('AUTHORIZATION_DECLINED');
          await ctx.credentials.modifyRecord(key, async () => ({
            kind: 'grant',
            payload: {
              source: item.id,
              scope: 'local-cloud-cache',
              method: METHOD,
              version: 1,
              authorizedAt: Date.now()
            }
          }));
        }
      }));
    }
    return disposers;
  };

  const sessionsHandler = async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'loopback only' });
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    try {
      const grants = await readGrants(ctx);
      const allowedSources = authorizedSet(grants);
      const key = authKey(allowedSources);
      let payload = cache && cache.key === key && (Date.now() - cache.at) < CACHE_TTL_MS
        ? cache.payload : null;
      if (!payload) {
        payload = await collectSessions(os.homedir(), { authorizedSources: allowedSources });
        cache = { key, at: Date.now(), payload };
      }
      rememberCwds(payload);
      send(res, 200, { ...payload, authorization: authSnapshot(grants) });
    } catch (error) {
      send(res, 500, { error: error && error.message ? error.message : String(error) });
    }
  };

  const authHandler = async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'loopback only' });
    if (req.method !== 'GET') return send(res, 405, { error: 'method not allowed' });
    try {
      const grants = await readGrants(ctx);
      const flows = ctx.authorization.list()
        .filter((flow) => flow && typeof flow.key === 'string' && flow.key.startsWith(`${SCOPE}/`));
      send(res, 200, { ...authSnapshot(grants), flows });
    } catch (error) {
      send(res, 500, { error: error && error.message ? error.message : String(error) });
    }
  };

  const beginHandler = async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'loopback only' });
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    try {
      const body = await readBody(req);
      const item = AUTHORIZABLE.find((entry) => entry.id === body.source);
      if (!item) return send(res, 400, { error: 'unknown authorization source' });
      const method = body.method || METHOD;
      const notice = {
        message: `请在 ${item.label} 官方客户端或网页完成登录，然后回到 DSH 点击「已完成登录，确认授权」`,
        url: item.loginUrl
      };
      if (body.confirm !== true) {
        return send(res, 200, {
          status: 'cancelled', notices: [notice], grants: await readGrants(ctx)
        });
      }
      const notices = [];
      const outcome = await ctx.authorization.begin({
        key: keyOf(item.id),
        method,
        interaction: {
          notify: (entry) => notices.push(entry),
          prompt: async () => 'done'
        }
      });
      cache = null;
      send(res, 200, { ...outcome, notices, grants: await readGrants(ctx) });
    } catch (error) {
      send(res, 400, { error: error && error.message ? error.message : String(error) });
    }
  };

  const revokeHandler = async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'loopback only' });
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    try {
      const body = await readBody(req);
      const item = AUTHORIZABLE.find((entry) => entry.id === body.source);
      if (!item) return send(res, 400, { error: 'unknown authorization source' });
      await ctx.credentials.deleteRecord(keyOf(item.id));
      cache = null;
      send(res, 200, { status: 'revoked', grants: await readGrants(ctx) });
    } catch (error) {
      send(res, 400, { error: error && error.message ? error.message : String(error) });
    }
  };

  // Open one of the already-listed workspace directories in the OS file
  // manager. Only loopback same-origin POSTs and only paths that came from a
  // collected session row are accepted; nothing is written by this plugin.
  const openDirectoryHandler = async (req, res) => {
    if (!allowed(req)) return send(res, 403, { error: 'loopback only' });
    if (req.method !== 'POST') return send(res, 405, { error: 'method not allowed' });
    try {
      const body = await readBody(req);
      const target = typeof body.path === 'string' ? body.path : '';
      if (!target) return send(res, 400, { error: 'path required' });
      if (!knownCwds.has(target)) return send(res, 400, { error: 'unknown workspace path' });
      // Normalize separators for the OS file manager (stores may keep "C:/...").
      const dir = path.resolve(target);
      if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) {
        return send(res, 404, { error: 'directory not found' });
      }
      const command = process.platform === 'win32'
        ? 'explorer.exe'
        : (process.platform === 'darwin' ? 'open' : 'xdg-open');
      const child = spawn(command, [dir], { detached: true, stdio: 'ignore' });
      child.on('error', () => {});
      child.unref();
      send(res, 200, { ok: true });
    } catch (error) {
      send(res, 400, { error: error && error.message ? error.message : String(error) });
    }
  };

  return ctx.effect(() => [
    ...registerFlows(),
    ctx.webServer.register({ kind: 'exact', path: ROUTE, auth: 'anonymous', handler: sessionsHandler }),
    // Legacy route kept for clients loaded before the package rename.
    ctx.webServer.register({ kind: 'exact', path: LEGACY_ROUTE, auth: 'anonymous', handler: sessionsHandler }),
    ctx.webServer.register({ kind: 'exact', path: AUTH_ROUTE, auth: 'anonymous', handler: authHandler }),
    ctx.webServer.register({ kind: 'exact', path: BEGIN_ROUTE, auth: 'anonymous', handler: beginHandler }),
    ctx.webServer.register({ kind: 'exact', path: REVOKE_ROUTE, auth: 'anonymous', handler: revokeHandler }),
    ctx.webServer.register({ kind: 'exact', path: OPEN_ROUTE, auth: 'anonymous', handler: openDirectoryHandler })
  ]);
}
