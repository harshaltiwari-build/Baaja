import assert from 'node:assert/strict';
import { test } from 'node:test';

const kept = new Map();
globalThis.localStorage ??= { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
const { store } = await import('../public/store.js');
const { packPlaylist, SHARE_MOST, unpackPlaylist } = await import('../public/share.js');
const { player } = await import('../public/player.js');

const song = (id, more = {}) => ({ type: 'song', id: id.padEnd(11, '_'), title: `Song ${id}`, artists: [{ name: 'Asha', id: 'UC1' }], duration: 200, ...more });

test('a folder holds playlists and albums, and deleting it lets them out', () => {
  const list = store.createPlaylist('Trip', [song('a')]);
  store.toggleSaved({ type: 'album', id: 'MPRE1', title: 'Album' });
  const folder = store.createFolder('Holiday');
  store.edit(list.id, { folder: folder.id });
  store.edit('MPRE1', { folder: folder.id, pinned: true });
  assert.equal(store.playlist(list.id).folder, folder.id);
  assert.equal(store.saved[0].pinned, true);
  store.deleteFolder(folder.id);
  assert.equal(store.folders.length, 0);
  assert.equal(store.playlist(list.id).folder, undefined);
  assert.equal(store.playlist(list.id).songs.length, 1);
  assert.equal(store.saved[0].folder, undefined);
});

test('songs remember when they were added to a playlist', () => {
  const list = store.createPlaylist('Dates', [song('a', { at: 5 })]);
  assert.ok(store.playlist(list.id).songs[0].at > 5);
  store.addTo(list.id, song('b'));
  assert.ok(Date.now() - store.playlist(list.id).songs[1].at < 5000);
});

test('left out songs and playlists do not steer suggestions, unless a song is liked', () => {
  const [a, b, c] = [song('ta'), song('tb'), song('tc')];
  store.toggleAside(a);
  const list = store.createPlaylist('Kids', [b, c]);
  store.edit(list.id, { quiet: true });
  store.toggleLike(c);
  assert.deepEqual(store.tasted([a, b, c, song('td')]).map((s) => s.title), ['Song tc', 'Song td']);
});

test('a shared playlist survives the trip through a link', async () => {
  const songs = [song('a', { title: 'दिल “से” 🎵' }), song('b', { video: true })];
  const link = await packPlaylist({ name: 'मेरी list', about: 'For the road', songs });
  assert.match(link, /^[\w-]+$/);
  const back = await unpackPlaylist(link);
  assert.equal(back.name, 'मेरी list');
  assert.equal(back.about, 'For the road');
  assert.deepEqual(back.songs.map((s) => [s.id, s.title, s.artists[0].name, s.duration, s.video]), songs.map((s) => [s.id, s.title, 'Asha', 200, Boolean(s.video)]));
});

test('broken, huge and hostile links are refused or cleaned', async () => {
  for (const bad of ['', 'abc', '%%%', '!!!!']) await assert.rejects(unpackPlaylist(bad));
  const pack = async (value) => Buffer.from(await new Response(new Blob([JSON.stringify(value)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()).toString('base64url');
  await assert.rejects(unpackPlaylist(await pack([1, 'x', '', 'x'.repeat(2_000_000)])));
  await assert.rejects(unpackPlaylist(await pack([1, 'x', '', [['../../etc', 'Bad', '', 1, 0]]])));
  const { name, songs } = await unpackPlaylist(await pack([1, { a: 1 }, 7, [['abcdefghijk', 'Good', 5, -3, 0], ['abcdefghijk', 'Twice', '', 1, 0], null, 'x']]));
  assert.equal(name, 'Playlist');
  assert.deepEqual([songs.length, songs[0].title, songs[0].artists.length, songs[0].duration], [1, 'Good', 0, undefined]);
  const many = await unpackPlaylist(await packPlaylist({ name: 'Many', songs: Array.from({ length: 300 }, (_, i) => song(`m${i}`)) }));
  assert.equal(many.songs.length, SHARE_MOST);
});

test('shuffle goes on, mixes similar songs in, and goes back to the list as it was', async () => {
  const list = Array.from({ length: 7 }, (_, i) => song(`q${i}`));
  const old = globalThis.fetch;
  globalThis.fetch = async () => Response.json({ items: Array.from({ length: 5 }, (_, i) => song(`x${i}`)) });
  player.queue = list.map((s, i) => ({ ...s, key: `k${i}` }));
  player.index = 0;
  await player.cycleShuffle();
  assert.equal(player.shuffle, true);
  await player.cycleShuffle();
  assert.equal(player.smart, true);
  assert.equal(player.queue.filter((s) => s.mixed).length, 2);
  await player.cycleShuffle();
  assert.deepEqual([player.shuffle, player.smart], [false, false]);
  assert.deepEqual(player.queue.map((s) => s.id), list.map((s) => s.id));
  globalThis.fetch = old;
});

test('volume starts at the device\'s own, and a level someone chose is kept', async () => {
  const { store } = await import('../public/store.js');
  const restored = (settings) => { store.restore(JSON.stringify({ app: 'baaja-web', data: { settings } })); return store.settings.level; };
  assert.equal(restored({ volume: 80 }), 100);
  assert.equal(restored({ volume: 35 }), 35);
  assert.equal(restored({ level: 80, volume: 35 }), 80);
  assert.equal('volume' in store.settings, false);
});

test('the filters start on, whatever was saved before they did, and a later choice is kept', async () => {
  const songs = [{ id: 'a', type: 'song' }, { id: 'b', type: 'song', explicit: true }, { id: 'c', type: 'song', video: true }, { id: 'd', type: 'episode' }, { id: 'e', type: 'song', duration: 30 }];
  const shown = (settings) => { store.restore(JSON.stringify({ app: 'baaja-web', data: { settings } })); return store.allowed(songs).map((s) => s.id).join(''); };
  assert.equal(shown({ explicit: true, videos: true, podcasts: true, short: true }), 'a');
  assert.equal(shown({ hideExplicit: false, hideVideos: false, hidePodcasts: false, hideShort: false }), 'abcde');
  shown({});
  assert.equal(store.allowed(songs, true).map((s) => s.id).join(''), 'ac', 'an opened playlist keeps its video songs');
});
