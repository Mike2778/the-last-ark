'use strict';
/* WebSocket layer backed by the mature `ws` library (RFC 6455).
   Replaces the phase-1 hand-rolled implementation per PR #5 review:
   handshake validation, control frames, fragmentation, masking,
   UTF-8 validation and payload limits are handled by `ws`.
   This module only adds: Origin allowlist, binary-message rejection,
   a small connection wrapper matching the server's needs, and
   heartbeat bookkeeping. Run `npm install` before starting. */
const { WebSocketServer, WebSocket } = require('ws');
const { EventEmitter } = require('node:events');

const MAX_PAYLOAD = 64 * 1024;

function parseAllowedOrigins(value) {
  if (Array.isArray(value)) return value.map(String).map((s) => s.trim()).filter(Boolean);
  return String(value || '').split(',').map((s) => s.trim()).filter(Boolean);
}

/* Origin policy:
   - Same-origin (Origin host == Host header) is always allowed:
     that is our own coop page, in dev and production alike.
   - Explicit allowlist (ARK_ALLOWED_ORIGINS, comma-separated full
     origins) for a separately hosted frontend.
   - Development additionally allows localhost origins (any port).
   - Production rejects every other browser Origin, so arbitrary
     websites cannot open sockets to the production service.
   - Requests without Origin (native clients, tests, curl) are
     allowed in development; in production they are rejected unless
     ARK_ALLOW_NO_ORIGIN=1 (browsers always send Origin on WS). */
function isOriginAllowed(origin, host, opts) {
  opts = opts || {};
  const production = opts.production != null
    ? !!opts.production : process.env.NODE_ENV === 'production';
  const allowNoOrigin = opts.allowNoOrigin != null
    ? !!opts.allowNoOrigin
    : (process.env.ARK_ALLOW_NO_ORIGIN === '1' || !production);
  if (!origin) return allowNoOrigin;
  let url;
  try { url = new URL(origin); } catch (e) { return false; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
  if (host && url.host === host) return true;
  const allowed = parseAllowedOrigins(
    opts.allowedOrigins != null ? opts.allowedOrigins : process.env.ARK_ALLOWED_ORIGINS);
  if (allowed.includes(url.origin) || allowed.includes(origin)) return true;
  if (!production && ['localhost', '127.0.0.1', '::1'].includes(url.hostname)) return true;
  return false;
}

class WSConnection extends EventEmitter {
  constructor(ws) {
    super();
    this.ws = ws;
    this.isAlive = true;
    ws.on('pong', () => { this.isAlive = true; this.emit('pong'); });
    ws.on('message', (data, isBinary) => {
      if (isBinary) { this.close(1003); return; } // protocol is JSON text only
      this.emit('message', data.toString('utf8'));
    });
    ws.on('close', () => this.emit('close'));
    ws.on('error', () => { /* close event follows; avoid crashing */ });
  }
  get open() { return this.ws.readyState === WebSocket.OPEN; }
  send(text) { if (this.open) this.ws.send(String(text)); }
  ping() { if (this.open) this.ws.ping(); }
  close(code) {
    try { this.ws.close(code || 1000); } catch (e) { /* already closing */ }
  }
  terminate() { try { this.ws.terminate(); } catch (e) { /* ignore */ } }
}

function createWebSocketServer(opts) {
  opts = opts || {};
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_PAYLOAD,
    perMessageDeflate: false,
    verifyClient(info, cb) {
      const host = info.req.headers.host;
      if (isOriginAllowed(info.origin, host, opts)) cb(true);
      else cb(false, 403, 'Forbidden origin');
    },
  });
  return {
    handleUpgrade(req, socket, head, onConnection) {
      wss.handleUpgrade(req, socket, head, (ws) => {
        onConnection(new WSConnection(ws), req);
      });
    },
    close() { wss.close(); },
  };
}

module.exports = { createWebSocketServer, isOriginAllowed, parseAllowedOrigins, MAX_PAYLOAD };
