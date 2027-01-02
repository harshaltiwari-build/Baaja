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
let likes, lists, short, broken, asked, file, stop, scopes, refuse, wrote;
const video = (id) => ({ id, snippet: { title: id, categoryId: '10', channelTitle: 'Asha' }, contentDetails: { duration: 'PT3M' } });
globalThis.fetch = async (url, init = {}) => {
  const { pathname, searchParams: q } = new URL(url, 'https://baaja.test');
  if (pathname === '/auth/token') return Response.json({ token: 't', seconds: 86_400, scopes: scopes.map((s) => `https://www.googleapis.com/auth/${s}`) });
  if (pathname === '/drive/v3/files') return Response.json({ files: file ? [{ id: 'f', md5Checksum: file.sum }] : [] });
  if (pathname.startsWith('/drive/v3/files/')) return new Response(file.body);
  if (pathname.startsWith('/upload/')) {
    const all = Buffer.from(await init.body.arrayBuffer());
    file = { sum: String(Math.random()), body: init.method === 'PATCH' ? all : all.subarray(all.indexOf('\r\n\r\n', all.indexOf('octet-stream')) + 4, all.lastIndexOf('\r\n--')) };
    return Response.json({ id: 'f', md5Checksum: file.sum });
  }
  asked.push(pathname.split('/v3/')[1] + (q.get('playlistId') ? ` ${q.get('playlistId')}` : ''));
  const { method = 'GET', body } = init;
  if (method !== 'GET') {
    if (refuse) return Response.json({ error: { errors: [{ reason: refuse[1] }] } }, { status: refuse[0] });
    const sent = body && JSON.parse(body);
    wrote.push([method, pathname.split('/v3/')[1], q.get('id') ?? sent.id ?? sent.snippet.resourceId.videoId, q.get('rating')].filter(Boolean).join(' '));
    if (pathname.endsWith('/rate')) likes = [...(q.get('rating') === 'like' ? [q.get('id')] : []), ...likes.filter((id) => id !== q.get('id'))];
    else if (method === 'PUT') Object.assign(lists.find((p) => p.id === sent.id), { title: sent.snippet.title, about: sent.snippet.description });
    else if (method === 'DELETE') { const [list, song] = q.get('id').split('/'); const p = lists.find((x) => x.id === list); p.songs = p.songs.filter((s) => s !== song); }
    else lists.find((p) => p.id === sent.snippet.playlistId).songs.push(sent.snippet.resourceId.videoId);
    return new Response(null, { status: 204 });
  }
  if (pathname.endsWith('/playlistItems') && q.get('videoId')) return Response.json({ items: lists.find((p) => p.id === q.get('playlistId')).songs.filter((s) => s === q.get('videoId')).map((s) => ({ id: `${q.get('playlistId')}/${s}` })) });
  if (broken || stop?.includes(q.get('playlistId'))) return Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
  if (pathname.endsWith('/videos/getRating')) return Response.json({ items: q.get('id').split(',').map((videoId) => ({ videoId, rating: likes.includes(videoId) ? 'like' : 'none' })) });
  if (pathname.endsWith('/videos')) { const shown = short ?? likes; return Response.json({ items: shown.map(video), pageInfo: { totalResults: shown.length } }); }
  if (pathname.endsWith('/playlists')) return Response.json({ items: lists.map((p) => ({ id: p.id, snippet: { title: p.title, description: p.about }, contentDetails: { itemCount: p.songs.length } })) });
  return Response.json({ items: lists.find((p) => p.id === q.get('playlistId')).songs.map((id) => ({ snippet: { title: id, resourceId: { videoId: id }, videoOwnerChannelTitle: 'Asha' } })) });
};
const ids = () => store.liked.map((s) => s.id).sort().join();
const songs = (id) => store.playlists.find((p) => p.youtube === id)?.songs.map((s) => s.id).join();
const after = async (wait) => { clock += wait; asked = []; await syncNow(); return asked; };

beforeEach(async () => {
  kept.clear();
  for (const [key, empty] of [['liked', []], ['playlists', []], ['copied', {}]]) store.put(key, empty);
  store.put('account', { on: true, id: 'me', name: 'Asha' });
  [stop, scopes, refuse, wrote] = [null, ['youtube.readonly', 'youtube', 'drive.appdata'], null, []];
  clock += 2 * 864e5; // a new day, and access that must be asked for again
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
  scopes = ['youtube.readonly', 'drive.appdata'];
  clock += 864e5;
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

test('a sync that was cut off goes on with what was left', async () => {
  lists = Array.from({ length: 10 }, (_, i) => ({ id: `L${i}`, title: `List ${i}`, songs: [`s${i}`] }));
  stop = ['L3', 'L0'];
  await after(121_000);
  assert.deepEqual(store.playlists.filter((p) => p.youtube.startsWith('L')).map((p) => p.name), ['List 6', 'List 7', 'List 8', 'List 9']);
  stop = null;
  const read = (await after(121_000)).filter((a) => a.startsWith('playlistItems'));
  assert.deepEqual(read.sort(), [0, 1, 2, 3, 4, 5].map((i) => `playlistItems L${i}`));
  assert.deepEqual(store.playlists.slice(0, 10).map((p) => p.name), lists.map((p) => p.title), 'in the order YouTube has them');
  assert.deepEqual((await after(121_000)).sort(), ['playlists', 'videos']);
});

const P1 = () => store.playlists.find((p) => p.youtube === 'P1').id;
const song = (id) => ({ type: 'song', id, title: id });

test('likes, unlikes and playlist changes made here go to YouTube', async () => {
  lists[0].about = 'For the drive';
  store.toggleLike(song('n'));
  store.toggleLike(song('b'));
  store.addTo(P1(), song('w'));
  store.takeFrom(P1(), ['x']);
  store.edit(P1(), { name: 'Highway' });
  await after(5000);
  assert.deepEqual(likes, ['n', 'a', 'c']);
  assert.deepEqual([lists[0].songs.join(), lists[0].title, lists[0].about], ['y,w', 'Highway', 'For the drive']);
  assert.match(sync.changes, /goes to YouTube too/);
  const sent = wrote.length;
  await after(HOUR);
  assert.deepEqual([ids(), songs('P1'), wrote.length], ['a,c,n', 'y,w', sent], 'nothing comes back or is sent twice');
});

test('what sync brings, a restored backup and other playlists are not sent', async () => {
  likes = ['d', ...likes];
  lists[0].songs = ['y', 'q'];
  const made = store.createPlaylist('Only here', [song('k')]);
  store.addTo(made.id, song('l'));
  store.restore(store.backup());
  store.deletePlaylist(P1());
  await after(HOUR);
  assert.deepEqual(wrote, []);
  assert.equal(lists.length, 2);
});

test('without a connection or when YouTube is full, a change waits and is not undone', async () => {
  refuse = [403, 'quotaExceeded'];
  store.toggleLike(song('n'));
  store.toggleLike(song('a'));
  store.toggleLike(song('b'));
  store.toggleLike(song('b'));
  await after(5000);
  assert.match(sync.changes, /^3 changes still to go/);
  await after(121_000);
  await after(HOUR);
  assert.equal(ids(), 'b,c,n');
  refuse = null;
  await after(HOUR);
  assert.deepEqual([[...likes].sort().join(), ids()], ['b,c,n', 'b,c,n']);
});

test('a change YouTube will never take does not hold up the rest', async () => {
  refuse = [404, 'videoNotFound'];
  store.toggleLike(song('gone'));
  await after(5000);
  refuse = null;
  store.toggleLike(song('n'));
  await after(5000);
  assert.deepEqual(wrote, ['POST videos/rate n like']);
  assert.equal(ids(), 'a,b,c,gone,n');
});

test('someone who only lets Baaja look keeps their changes here', async () => {
  scopes = ['youtube.readonly', 'drive.appdata'];
  clock += 864e5;
  store.toggleLike(song('n'));
  store.toggleLike(song('b'));
  await after(HOUR);
  assert.deepEqual([wrote, sync.ask, ids()], [[], true, 'a,c,n']);
});

test('one browser can’t use up everyone’s share of a day', async () => {
  for (let i = 0; i < 130; i++) store.toggleLike(song(`m${i}`));
  await after(5000);
  assert.equal(wrote.length, 100);
  assert.match(sync.changes, /^30 changes still to go to YouTube. Baaja sends the rest tomorrow/);
  await after(864e5);
  assert.equal(wrote.length, 130);
});

test('plays that drop off the end are not deleted on other devices', async () => {
  const day = 86_400_000;
  const old = (n) => ['s', 1e12 + n * day, 60];
  store.putPlays(Array.from({ length: 6000 }, (_, n) => old(n)), { s: { id: 's', title: 'S' } });
  await syncNow();
  const { gunzipSync } = await import('node:zlib');
  const there = () => JSON.parse(gunzipSync(file.body)).lists.plays;
  assert.equal(Object.keys(there()).length, 6000);
  store.listened({ id: 's', title: 'S' }, 1e12 + 7000 * day, 60);
  await after(5000);
  assert.equal(Object.keys(there()).length, 6000);
  assert.equal(there()[1e12], undefined, 'it is left out, not marked as removed');
  assert.ok(Object.values(there()).every((entry) => entry.length === 2));
  const same = file.sum;
  await after(5000);
  assert.equal(file.sum, same, 'and then there is nothing more to send');
});

test('the liked list hides what the phone app hides', async () => {
  store.put('liked', ['a', 'b', 'c'].map((id) => ({ id, title: id, at: 1 })));
  store.put('facts', { a: '', b: 'e', c: 'v' });
  store.set({ hideExplicit: true, hideVideos: true });
  assert.deepEqual(store.likedShown.map((s) => s.id), ['a']);
  store.set({ hideExplicit: false });
  assert.deepEqual(store.likedShown.map((s) => s.id), ['a', 'b']);
  store.put('facts', {});
});
