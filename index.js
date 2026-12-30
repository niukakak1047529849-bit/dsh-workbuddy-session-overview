/**
 * Host half of dsh-workbuddy-session-overview.
 *
 * Reads local session stores through pluggable read-only adapters and exposes
 * them through loopback-only, same-origin WebServer routes for the Client page.
 * SQLite and IndexedDB/LevelDB stores are always read from temporary snapshots
 * so a running app's exclusive lock never blocks or corrupts the source.
 */
import os from 'node:os';
import { collectSessions } from './adapters/index.js';

export const inject = ['webServer'];

const ROUTE = '/plugins/dsh-workbuddy-session-overview/sessions';
const LEGACY_ROUTE = '/plugin-dsh-workbuddy-session-overview/sessions';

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
    const body = JSON.stringify(collectSessions(os.homedir()));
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
