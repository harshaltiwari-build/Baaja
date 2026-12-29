// Google sign-in. The lasting permission sits encrypted in the visitor's own cookie, which page scripts can't read, so
// this server stores nothing about anyone. The browser gets hour-long access and talks to Google itself.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';

// Viewing and changing YouTube are asked for apart, so people can allow the first without the second.
export const SCOPES = ['youtube.readonly', 'youtube', 'drive.appdata'].map((scope) => `https://www.googleapis.com/auth/${scope}`);
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const KEEP = 180 * 86_400; // seconds; Google may end it sooner
const LOGIN = 600;

export const createAuth = ({ id, secret, fetch = globalThis.fetch }) => {
  const key = Buffer.from(hkdfSync('sha256', secret, '', 'baaja sign-in cookie', 32));
  // [purpose] is part of the seal, so one kind of cookie can't pass for another.
  const seal = (purpose, value) => {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv).setAAD(Buffer.from(purpose));
    const body = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
  };
  const open = (purpose, text) => {
    try {
      const all = Buffer.from(text, 'base64url');
      const cipher = createDecipheriv('aes-256-gcm', key, all.subarray(0, 12), { authTagLength: 16 }).setAAD(Buffer.from(purpose)).setAuthTag(all.subarray(12, 28));
      return JSON.parse(Buffer.concat([cipher.update(all.subarray(28)), cipher.final()]));
    } catch {
      return null;
    }
  };

  const ask = (fields) => fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams({ client_id: id, client_secret: secret, ...fields }), signal: AbortSignal.timeout(10_000) });
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
  const redirect = (to) => new Response(null, { status: 302, headers: { Location: to, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });

  /** Answers /auth/… requests. [origin] is the address people see, like https://example.com */
  return async (request, origin) => {
    const url = new URL(request.url);
    const secure = origin.startsWith('https:');
    const name = (kind) => `${secure ? '__Host-' : ''}baaja-${kind}`;
    const read = (kind) => open(kind, (request.headers.get('cookie') ?? '').split('; ').find((c) => c.startsWith(`${name(kind)}=`))?.slice(name(kind).length + 1) ?? '');
    const write = (response, kind, value, age) => {
      response.headers.append('Set-Cookie', `${name(kind)}=${value ? seal(kind, value) : ''}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${value ? age : 0}${secure ? '; Secure' : ''}`);
      return response;
    };
    const callback = `${origin}/auth/google/callback`;

    if (url.pathname === '/auth/google' && request.method === 'GET') {
      const state = randomBytes(24).toString('base64url');
      const verifier = randomBytes(48).toString('base64url');
      const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      to.search = new URLSearchParams({
        client_id: id, redirect_uri: callback, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'select_account consent',
        state, code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
      });
      return write(redirect(to.href), 'login', { state, verifier, at: Date.now() }, LOGIN);
    }

    if (url.pathname === '/auth/google/callback' && request.method === 'GET') {
      const back = (result) => write(redirect(`/account?signin=${result}`), 'login', null);
      const login = read('login');
      if (!login || login.state !== url.searchParams.get('state') || Date.now() - login.at > LOGIN * 1000) return back('expired');
      const code = url.searchParams.get('code');
      if (!code) return back('refused');
      const answer = await ask({ grant_type: 'authorization_code', code, redirect_uri: callback, code_verifier: login.verifier }).catch(() => null);
      const got = await answer?.json().catch(() => null);
      if (!answer?.ok || !got?.refresh_token) {
        console.error('sign-in:', got?.error ?? answer?.status ?? 'no answer');
        return back('failed');
      }
      if (!SCOPES.some((scope) => got.scope?.split(' ').includes(scope))) return back('refused');
      return write(back('ok'), 'account', { refresh: got.refresh_token }, KEEP);
    }

    if (!['/auth/token', '/auth/signout'].includes(url.pathname)) return json({ error: 'Not found' }, 404);
    if (request.method !== 'POST') return json({ error: 'Only POST is supported' }, 405);
    if (request.headers.get('origin') !== origin) return json({ error: 'Not allowed from here' }, 403);
    const account = read('account');

    if (url.pathname === '/auth/signout') {
      if (account) await fetch('https://oauth2.googleapis.com/revoke', { method: 'POST', body: new URLSearchParams({ token: account.refresh }), signal: AbortSignal.timeout(5000) }).catch(() => {});
      return write(json({ ok: true }), 'account', null);
    }
    if (!account) return json({ error: 'Not signed in' }, 401);
    const answer = await ask({ grant_type: 'refresh_token', refresh_token: account.refresh }).catch(() => null);
    const got = await answer?.json().catch(() => null);
    if (answer?.ok && got?.access_token) return json({ token: got.access_token, seconds: got.expires_in, scopes: got.scope?.split(' ') ?? SCOPES });
    if (got?.error === 'invalid_grant') return write(json({ error: 'Google ended this sign-in' }, 401), 'account', null);
    console.error('token:', got?.error ?? answer?.status ?? 'no answer');
    return json({ error: 'Google is not answering right now' }, 502);
  };
};
