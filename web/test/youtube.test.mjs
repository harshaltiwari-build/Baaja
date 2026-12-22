import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../api.mjs';
import { parseMore, parseRow } from '../youtube.mjs';
import { lineAt, parseLrc, plainTitle } from '../public/lyrics.js';

const link = (text, type, browseId) => ({ text, navigationEndpoint: { browseEndpoint: { browseId, browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: `MUSIC_PAGE_TYPE_${type}` } } } } });
const column = (...runs) => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs } } });
const row = (...columns) => ({ playlistItemData: { videoId: 'abcdefghijk' }, flexColumns: columns });

test('a song row gives its artists, album and length', () => {
  const song = parseRow(row(column({ text: 'Kesariya' }), column(link('Arijit Singh', 'ARTIST', 'UC1'), { text: ' • ' }, link('Brahmastra', 'ALBUM', 'MPRE1'), { text: ' • ' }, { text: '4:29' })));
  assert.deepEqual(song.artists, [{ name: 'Arijit Singh', id: 'UC1' }]);
  assert.equal(song.album.id, 'MPRE1');
  assert.equal(song.duration, 269);
});

test('an artist without a page is still named', () => {
  const song = parseRow(row(column({ text: 'Tune' }), column({ text: 'Song' }, { text: ' • ' }, { text: 'Someone' }, { text: ' • ' }, { text: '12M plays' })));
  assert.deepEqual(song.artists, [{ name: 'Someone', id: null }]);
});

test('unplayable rows are dropped and empty pages do not crash', () => {
  assert.equal(parseRow({ flexColumns: [column({ text: 'Gone' })] }), null);
  assert.deepEqual(parseMore({}), { items: [], more: null });
});

test('the api checks input, caches answers and hides upstream errors', async () => {
  let calls = 0;
  let ok = true;
  const api = createApi({ fetch: async () => { calls++; return ok ? Response.json({}) : new Response('', { status: 500 }); } });
  const get = (path, init) => api(new Request(`http://x/api/${path}`, init));
  assert.equal((await get('browse?id=../../etc')).status, 400);
  assert.equal((await get('radio?id=short')).status, 400);
  assert.equal((await get('search?q=a&filter=constructor')).status, 400);
  assert.equal((await get('__proto__')).status, 404);
  assert.equal((await get('search?q=a', { method: 'POST' })).status, 405);
  assert.equal(calls, 0);
  assert.equal((await get('search?q=a')).status, 200);
  await get('search?q=a');
  assert.equal(calls, 1);
  ok = false;
  assert.equal((await get('search?q=b')).status, 502);
});

test('lyrics are read in time order and followed by position', () => {
  const lines = parseLrc('[00:10.50]two\n[00:01.00][00:20.00]chorus\n[ar:Someone]');
  assert.deepEqual(lines.map((l) => [l.at, l.words]), [[1, 'chorus'], [10.5, 'two'], [20, 'chorus']]);
  assert.equal(lineAt(lines, 0), -1);
  assert.equal(lineAt(lines, 11), 1);
  assert.equal(plainTitle('Kesariya (From "Brahmastra")'), 'Kesariya');
});

test('sign-in is only offered when the site has a Google ID', async () => {
  const ask = async (options) => (await createApi(options)(new Request('http://localhost/api/config'))).json();
  assert.deepEqual(await ask({}), { google: null });
  assert.deepEqual(await ask({ google: 'x.apps.googleusercontent.com' }), { google: 'x.apps.googleusercontent.com' });
});
