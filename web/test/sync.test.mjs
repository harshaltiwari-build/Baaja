import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

const kept = new Map();
globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
const node = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === 'visibilityState' ? 'hidden' : node()), set: () => true, apply: () => node(), construct: () => node(), has: () => true });
globalThis.document = node();
globalThis.matchMedia = node;
globalThis.CSS = { supports: () => false };
globalThis.addEventListener ??= () => {};
globalThis.dispatchEvent ??= () => true;
globalThis.setTimeout = ((real) => (work, wait, ...rest) => { const timer = real(work, wait, ...rest); timer.unref?.(); return timer; })(setTimeout); // the next look must not keep the test open
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const { store } = await import('../public/store.js');
const { sync, syncNow } = await import('../public/sync.js');

const HOUR = 3_600_000;
let clock = Date.now();
Date.now = () => clock;

// A pretend Google: what the person likes and their playlists, and what was asked of it.
let likes, lists, short, broken, asked, file;
const video = (id) => ({ id, snippet: { title: id, categoryId: '10', channelTitle: 'Asha' }, contentDetails: { duration: 'PT3M' } });
globalThis.fetch = async (url, init) => {
  const { pathname, searchParams: q } = new URL(url, 'https://baaja.test');
  if (pathname === '/auth/token') return Response.json({ token: 't', seconds: 1e6, scopes: ['youtube.readonly', 'drive.appdata'].map((s) => `https://www.googleapis.com/auth/${s}`) });
  if (pathname === '/drive/v3/files') return Response.json({ files: file ? [{ id: 'f', md5Checksum: file.sum }] : [] });
  if (pathname.startsWith('/drive/v3/files/')) return new Response(file.body);
  if (pathname.startsWith('/upload/')) {
    const all = Buffer.from(await init.body.arrayBuffer());
    file = { sum: String(Math.random()), body: init.method === 'PATCH' ? all : all.subarray(all.indexOf('\r\n\r\n', all.indexOf('octet-stream')) + 4, all.lastIndexOf('\r\n--')) };
    return Response.json({ id: 'f', md5Checksum: file.sum });
  }
  asked.push(pathname.split('/v3/')[1] + (q.get('playlistId') ? ` ${q.get('playlistId')}` : ''));
  if (broken) return Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
  if (pathname.endsWith('/videos/getRating')) return Response.json({ items: q.get('id').split(',').map((videoId) => ({ videoId, rating: likes.includes(videoId) ? 'like' : 'none' })) });
  if (pathname.endsWith('/videos')) { const shown = short ?? likes; return Response.json({ items: shown.map(video), pageInfo: { totalResults: shown.length } }); }
  if (pathname.endsWith('/playlists')) return Response.json({ items: lists.map((p) => ({ id: p.id, snippet: { title: p.title }, contentDetails: { itemCount: p.songs.length } })) });
  return Response.json({ items: lists.find((p) => p.id === q.get('playlistId')).songs.map((id) => ({ snippet: { title: id, resourceId: { videoId: id }, videoOwnerChannelTitle: 'Asha' } })) });
};
const ids = () => store.liked.map((s) => s.id).sort().join();
const songs = (id) => store.playlists.find((p) => p.youtube === id)?.songs.map((s) => s.id).join();
const after = async (wait) => { clock += wait; asked = []; await syncNow(); return asked; };

beforeEach(async () => {
  kept.clear();
  for (const [key, empty] of [['liked', []], ['playlists', []], ['copied', {}]]) store.put(key, empty);
  store.put('account', { on: true, id: 'me', name: 'Asha' });
  [likes, lists, short, broken, asked, file] = [['a', 'b', 'c'], [{ id: 'P1', title: 'Road', songs: ['x', 'y'] }, { id: 'P2', title: 'Rain', songs: ['z'] }], null, false, [], null];
  clock += HOUR;
  await syncNow(true);
});

test('likes and unlikes on YouTube arrive without waiting an hour', async () => {
  assert.equal(ids(), 'a,b,c');
  likes = ['d', 'a', 'c'];
  await after(121_000);
  assert.equal(ids(), 'a,c,d');
  assert.match(sync.playlists, /Added 1 liked song.*Removed 1 song you unliked/);
});

test('when nothing changed a look costs two requests, and looks are not repeated too soon', async () => {
  assert.deepEqual((await after(121_000)).sort(), ['playlists', 'videos']);
  assert.deepEqual(await after(30_000), []);
});

test('an incomplete answer from YouTube removes nothing', async () => {
  short = ['a'];
  await after(121_000);
  assert.equal(ids(), 'a,b,c');
  short = [];
  await after(HOUR);
  assert.equal(ids(), 'a,b,c');
  [short, likes] = [null, ['a', 'b']];
  await after(121_000);
  assert.equal(ids(), 'a,b', 'a later real unlike is still followed');
});

test('what was only liked here stays, and what was unliked here stays away', async () => {
  store.toggleLike({ id: 'mine', title: 'mine' });
  store.toggleLike({ id: 'a', title: 'a' });
  likes = ['c', 'd', 'a'];
  await after(121_000);
  assert.equal(ids(), 'c,d,mine');
  likes = ['c', 'd'];
  await after(121_000);
  store.toggleLike({ id: 'a', title: 'a' });
  await after(HOUR);
  assert.equal(ids(), 'a,c,d,mine', 'liking it here again is kept');
});

test('only the playlist that changed is read, and its name follows unless it was renamed here', async () => {
  lists[0].songs = ['y', 'w'].concat('v');
  assert.deepEqual((await after(121_000)).filter((a) => a.startsWith('playlistItems')), ['playlistItems P1']);
  assert.equal(songs('P1'), 'y,w,v');
  [lists[0].title, lists[1].title] = ['Drive', 'Monsoon'];
  store.editPlaylist(store.playlists.find((p) => p.youtube === 'P2').id, () => ({ name: 'My rain' }));
  await after(121_000);
  assert.deepEqual(store.playlists.map((p) => p.name).sort(), ['Drive', 'My rain']);
});

test('a swapped song is found by the hourly read', async () => {
  lists[1].songs = ['q'];
  await after(121_000);
  assert.equal(songs('P2'), 'z');
  await after(HOUR);
  assert.equal(songs('P2'), 'q');
});

test('when the daily limit is used up it does not keep asking', async () => {
  broken = true;
  await after(HOUR);
  assert.match(sync.playlists, /limit/);
  assert.deepEqual(await after(61_000), []);
  assert.equal(ids(), 'a,b,c');
});
