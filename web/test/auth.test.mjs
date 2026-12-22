import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAuth, SCOPES } from '../auth.mjs';

const SITE = 'https://baaja.test';
const setup = (google) => {
  const auth = createAuth({ id: 'x', secret: 'shh', fetch: async (url, { body }) => google(url, Object.fromEntries(body)) });
  const jar = {};
  return async (path, { method = 'GET', origin = SITE, cookies = jar } = {}) => {
    const cookie = Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; ');
    const response = await auth(new Request(SITE + path, { method, headers: { cookie, origin } }), SITE);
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
