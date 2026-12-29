import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createAuth, SCOPES } from '../auth.mjs';

const SITE = 'https://baaja.test';
const setup = (google) => {
  const auth = createAuth({ id: 'x', secret: 'shh', fetch: async (url, { body }) => google(url, Object.fromEntries(body)) });
  const jar = {};
  return async (path, { method = 'GET', origin = SITE, cookies = jar, body } = {}) => {
    const cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await auth(new Request(SITE + path, { method, headers: { cookie, origin }, body }), SITE);
    for (const line of response.headers.getSetCookie()) {
      assert.match(line, /HttpOnly; SameSite=Lax; .*Secure/);
      const [, name, value] = line.match(/^([^=]+)=([^;]*)/);
      if (value) jar[name] = value; else delete jar[name];
    }
    return Object.assign(response, { jar });
  };
};
const signIn = async (visit) => {
  const to = new URL((await visit('/auth/google')).headers.get('location'));
  return visit(`/auth/google/callback?code=c&state=${to.searchParams.get('state')}`);
};

test('signing in lasts, without the lasting permission ever reaching the page', async () => {
  const visit = setup((url, form) => Response.json(form.grant_type === 'authorization_code'
    ? { refresh_token: 'LASTING', access_token: 'a', scope: SCOPES.join(' ') }
    : { access_token: `for ${form.refresh_token}`, expires_in: 3599, scope: SCOPES[0] }));
  assert.equal((await visit('/auth/token', { method: 'POST' })).status, 401);
  const back = await signIn(visit);
  assert.equal(back.headers.get('location'), '/account?signin=ok');
  assert.ok(!JSON.stringify(back.jar).includes('LASTING'));
  assert.deepEqual(await (await visit('/auth/token', { method: 'POST' })).json(), { token: 'for LASTING', seconds: 3599, scopes: [SCOPES[0]] });
  assert.equal((await visit('/auth/token', { method: 'POST', origin: 'https://evil.test' })).status, 403);
  assert.equal((await visit('/auth/token')).status, 405);
  await visit('/auth/signout', { method: 'POST' });
  assert.equal((await visit('/auth/token', { method: 'POST' })).status, 401);
});

test('a sign-in that was not started here, was refused or was tampered with is turned away', async () => {
  const visit = setup(() => Response.json({ refresh_token: 'r', scope: 'something else' }));
  const where = async (path, more) => (await visit(path, more)).headers.get('location');
  assert.equal(await where('/auth/google/callback?code=c&state=guess'), '/account?signin=expired');
  await visit('/auth/google');
  assert.equal(await where('/auth/google/callback?code=c&state=guess'), '/account?signin=expired');
  assert.equal((await signIn(visit)).headers.get('location'), '/account?signin=refused');
  await visit('/auth/google');
  const login = visit && (await visit('/auth/google')).jar['__Host-baaja-login'];
  assert.equal((await visit('/auth/token', { method: 'POST', cookies: { '__Host-baaja-account': login } })).status, 401);
});

test('when Google ends the permission the cookie goes, but not when Google is just down', async () => {
  let answer = () => Response.json({ refresh_token: 'r', scope: SCOPES[0] });
  const visit = setup(() => answer());
  await signIn(visit);
  answer = () => new Response('', { status: 500 });
  const down = await visit('/auth/token', { method: 'POST' });
  assert.equal(down.status, 502);
  assert.ok(down.jar['__Host-baaja-account']);
  answer = () => Response.json({ error: 'invalid_grant' }, { status: 400 });
  const ended = await visit('/auth/token', { method: 'POST' });
  assert.equal(ended.status, 401);
  assert.equal(ended.jar['__Host-baaja-account'], undefined);
});

const VERIFIER = 'a secret only the app knows';
const challenge = createHash('sha256').update(VERIFIER).digest('base64url');
const appSignIn = async (visit, app = 'com.baaja.music') => {
  const to = new URL((await visit(`/auth/app?app=${app}&challenge=${challenge}`)).headers.get('location'));
  const page = await visit(`/auth/google/callback?code=c&state=${to.searchParams.get('state')}`);
  const html = await page.text();
  return { page, html, code: html.match(/code=([\w%-]+)/)?.[1] };
};
const post = (visit, path, body) => visit(path, { method: 'POST', body: JSON.stringify(body) });

test('the phone app signs in through the same page, and only the app that asked can use it', async () => {
  const visit = setup((url, form) => Response.json(form.grant_type === 'authorization_code'
    ? { refresh_token: 'LASTING', access_token: 'a', scope: SCOPES.join(' ') }
    : { access_token: `for ${form.refresh_token}`, expires_in: 3599, scope: SCOPES[2] }));
  const { page, html, code } = await appSignIn(visit);
  assert.match(html, /intent:\/\/signin\?code=[^"]+#Intent;scheme=com\.baaja\.music;package=com\.baaja\.music;end/);
  assert.ok(!html.includes('LASTING'));
  assert.ok(!page.jar['__Host-baaja-account'], 'the browser is not signed in by it');
  assert.equal((await post(visit, '/auth/app/finish', { code, verifier: 'a guess' })).status, 401);
  assert.equal((await post(visit, '/auth/app/token', { session: code })).status, 401);
  const { session } = await (await post(visit, '/auth/app/finish', { code, verifier: VERIFIER })).json();
  assert.ok(!session.includes('LASTING'));
  assert.equal((await (await post(visit, '/auth/app/token', { session })).json()).token, 'for LASTING');
  assert.equal((await post(visit, '/auth/app/token', {})).status, 401);
  assert.equal((await visit('/auth/app/token', { method: 'POST', body: 'nonsense' })).status, 401);
});

test('only Baaja’s own apps can ask, and a sign-in that waited too long is over', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: 1e12 });
  const visit = setup(() => Response.json({ refresh_token: 'r', scope: SCOPES[0] }));
  assert.equal((await visit(`/auth/app?app=com.evil&challenge=${challenge}`)).status, 400);
  assert.equal((await visit('/auth/app?app=com.baaja.music&challenge=short')).status, 400);
  const { code } = await appSignIn(visit);
  t.mock.timers.tick(301_000);
  assert.equal((await post(visit, '/auth/app/finish', { code, verifier: VERIFIER })).status, 401);
});

test('refusing on Google’s page leads back to the app', async () => {
  const visit = setup(() => Response.json({}));
  const to = new URL((await visit(`/auth/app?app=com.baaja.music.debug&challenge=${challenge}`)).headers.get('location'));
  const html = await (await visit(`/auth/google/callback?error=access_denied&state=${to.searchParams.get('state')}`)).text();
  assert.match(html, /error=refused#Intent;scheme=com\.baaja\.music\.debug;package=com\.baaja\.music\.debug;end/);
});
