import assert from 'node:assert/strict';
import { test } from 'node:test';

const kept = new Map();
globalThis.localStorage ??= { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
const { store } = await import('../public/store.js');
const { arrive, signedIn, signOut, token } = await import('../public/google.js');

const SCOPES = ['https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/drive.appdata'];
const web = ({ youtube = 200, signout = 200 } = {}) => {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    if (url === '/auth/token') return Response.json({ token: `t${asked.length}`, seconds: 3600, scopes: SCOPES });
    if (url === '/auth/signout') return new Response('{}', { status: signout });
    if (String(url).includes('/youtube/')) return Response.json({ items: [{ id: 'UC1', snippet: { title: 'Asha' } }] }, { status: youtube });
    return Response.json({ user: { permissionId: 'me', displayName: 'Asha' } });
  };
  return asked;
};

test('a sign-in that fails halfway is closed again', async () => {
  const asked = web({ youtube: 403 });
  await assert.rejects(arrive());
  assert.ok(asked.includes('/auth/signout'));
  assert.equal(signedIn(), false);
  assert.equal(store.account, null);
});

test('when it can’t be closed, the page still knows there is an account to forget', async () => {
  web({ youtube: 403, signout: 502 });
  await assert.rejects(arrive());
  assert.equal(signedIn(), false);
  assert.ok(store.account);
});

test('signing out says so only when it worked', async () => {
  web({ signout: 429 });
  await arrive();
  await assert.rejects(signOut());
  assert.equal(signedIn(), true);
  web();
  await signOut();
  assert.equal(store.account, null);
});

test('access of one account is not used for another', async () => {
  web();
  await arrive();
  const first = await token();
  assert.equal(await token(), first);
  const asked = web();
  store.put('account', { on: true, id: 'someone else', name: 'Ravi' });
  await token();
  assert.ok(asked.includes('/auth/token'));
});

test('a backup leaves the room out, and restoring keeps this device’s room server', () => {
  store.set({ room: { code: 'ABC', token: 'pass', at: 1 }, server: 'wss://mine.test' });
  const file = JSON.parse(store.backup());
  assert.equal(file.data.settings.room, null);
  file.data.settings = { ...file.data.settings, server: 'wss://theirs.test', room: { token: 'x', at: 1 }, name: 'Ravi' };
  store.restore(JSON.stringify(file));
  assert.equal(store.settings.server, 'wss://mine.test');
  assert.equal(store.settings.room.token, 'pass');
  assert.equal(store.settings.name, 'Ravi');
});
