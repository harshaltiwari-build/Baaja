// Serves the site and its /api. No packages needed: `node server.mjs`, then open http://localhost:4173
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, readdir, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApi } from './api.mjs';
import { createAuth } from './auth.mjs';
import { serveRooms } from './rooms.mjs';

const ROOT = fileURLToPath(new URL('./public', import.meta.url));
const PORT = Number(process.env.PORT ?? 4173);
// Behind a proxy every visitor shares its address; set TRUST_PROXY=1 there to read the address it passes on.
const TRUST_PROXY = process.env.TRUST_PROXY === '1';
// A Google sign-in setup from Google Cloud. Without both the site has no sign-in.
const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
const GOOGLE = /^[\w-]+\.apps\.googleusercontent\.com$/.test(GOOGLE_CLIENT_ID?.trim() ?? '') && Boolean(GOOGLE_CLIENT_SECRET?.trim());
const LIMIT = 120; // API calls per visitor per minute

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

// Names this exact set of files, so a saved copy of the app knows when there is a newer one.
const fingerprint = createHash('sha256');
for (const file of (await readdir(ROOT, { recursive: true })).sort()) if (extname(file)) fingerprint.update(file).update(await readFile(join(ROOT, file)));
const VERSION = fingerprint.digest('hex').slice(0, 12);

// YouTube's player refuses to start without a referrer, so it must not be stripped.
const HEADERS = {
  'X-Baaja': VERSION,
  'Strict-Transport-Security': 'max-age=31536000',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' https://www.youtube.com",
    'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
    "style-src 'self' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob: https:",
    `connect-src 'self' https://lrclib.net https://sponsor.ajay.app wss:${GOOGLE ? ' https://www.googleapis.com' : ''}`,
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; '),
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Content-Type-Options': 'nosniff',
  // Browsers may lift a playing video out of the page on their own; this keeps YouTube's in its place.
  'Permissions-Policy': 'microphone=(self), camera=(), geolocation=(), picture-in-picture=()',
};

const api = createApi({ region: process.env.REGION ?? 'IN', google: GOOGLE });
const auth = GOOGLE ? createAuth({ id: GOOGLE_CLIENT_ID.trim(), secret: GOOGLE_CLIENT_SECRET.trim() }) : null;
const calls = new Map();
setInterval(() => calls.clear(), 60_000).unref();

// Cloudflare sets its own header and drops any copy a visitor sends, so prefer it.
const addressOf = (req) => (TRUST_PROXY && (req.headers['cf-connecting-ip'] ?? req.headers['x-forwarded-for']?.split(',')[0].trim())) || req.socket.remoteAddress;
const originOf = (req) => `${(TRUST_PROXY && req.headers['x-forwarded-proto']?.split(',')[0].trim()) || 'http'}://${req.headers.host}`;
const overLimit = (req) => {
  const who = addressOf(req);
  const count = (calls.get(who) ?? 0) + 1;
  calls.set(who, count);
  return count > LIMIT;
};

const readable = (path) => { try { return decodeURIComponent(path); } catch { return '/index.html'; } };

const readBody = async (req) => {
  let body = '';
  for await (const part of req) {
    body += part;
    if (body.length > 80_000) return null;
  }
  return body;
};

const sendFile = async (res, path, head) => {
  const icon = path.match(/^\/manifest-(ink|light|sunset|ocean)\.webmanifest$/)?.[1];
  const file = normalize(join(ROOT, icon ? 'manifest.webmanifest' : path));
  const inside = file.startsWith(ROOT + sep) && (await stat(file).catch(() => null))?.isFile();
  // Pages like /library exist only in the browser, so any unknown path without an extension gets the app.
  if (!inside && extname(path)) return res.writeHead(404, HEADERS).end('Not found');
  const target = inside ? file : join(ROOT, 'index.html');
  let body = await readFile(target);
  if (icon) body = body.toString().replaceAll('"/icons/', `"/icons/${icon}/`);
  if (path === '/sw.js') body = body.toString().replace('__VERSION__', VERSION);
  res.writeHead(200, { ...HEADERS, 'Content-Type': TYPES[extname(target)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' }).end(head ? undefined : body);
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const isAuth = auth && url.pathname.startsWith('/auth/');
    if (isAuth || url.pathname.startsWith('/api/')) {
      if (overLimit(req)) return res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' }).end('{"error":"Too many requests, try again in a minute"}');
      const body = req.method === 'POST' ? await readBody(req) : undefined;
      if (body === null) return res.writeHead(413, HEADERS).end();
      const answer = isAuth
        ? await auth(new Request(url, { method: req.method, headers: { cookie: req.headers.cookie ?? '', origin: req.headers.origin ?? '' }, body }), originOf(req))
        : await api(new Request(url, { method: req.method, body }));
      const cookies = answer.headers.getSetCookie();
      return res.writeHead(answer.status, { ...Object.fromEntries(answer.headers), ...(cookies.length && { 'set-cookie': cookies }) }).end(await answer.text());
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, HEADERS).end();
    await sendFile(res, readable(url.pathname === '/' ? '/index.html' : url.pathname), req.method === 'HEAD');
  } catch (error) {
    if (error.code !== 'ERR_INVALID_URL') console.error(error);
    if (!res.headersSent) res.writeHead(400, HEADERS);
    res.end();
  }
});
serveRooms(server, '/rooms', addressOf);
server
  .on('error', (error) => {
    if (error.code !== 'EADDRINUSE') throw error;
    console.error(`Port ${PORT} is busy. Baaja may already be running: open http://localhost:${PORT}, or pick another port with PORT=4174 node server.mjs`);
    process.exit(1);
  })
  .listen(PORT, () => console.log(`Baaja web is on http://localhost:${PORT}`));
