import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../api.mjs';
import { parseMore, parseRow, parseSearch } from '../youtube.mjs';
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

test('sign-in is only offered when the site has a Google setup', async () => {
  const ask = async (options) => (await createApi(options)(new Request('http://localhost/api/config'))).json();
  assert.deepEqual(await ask({}), { google: false, backup: false });
  assert.deepEqual(await ask({ google: true }), { google: true, backup: false });
});

test('the official search steps in only for typed searches that are refused, once per search', async () => {
  const asked = { music: 0, search: 0, videos: 0 };
  let music = 403;
  let quota = 200;
  const item = (videoId, title, channelTitle) => ({ id: { videoId }, snippet: { title, channelTitle } });
  const fetch = async (url, init) => {
    const { hostname, pathname, search } = new URL(url);
    if (hostname === 'music.youtube.com') { asked.music++; return music === 200 ? Response.json({}) : new Response('', { status: music }); }
    assert.equal(hostname, 'www.googleapis.com');
    assert.equal(init.headers['X-Goog-Api-Key'], 'secret');
    assert.ok(!search.includes('secret'));
    const name = pathname.split('/').at(-1);
    asked[name]++;
    if (quota !== 200) return Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: quota });
    return Response.json(name === 'search'
      ? { items: [item('aaaaaaaaaaa', 'Tum &amp; Main &quot;Live&quot;', 'Someone - Topic'), item('bbbbbbbbbbb', 'Video', 'Label'), { id: {} }] }
      : { items: [{ id: 'aaaaaaaaaaa', contentDetails: { duration: 'PT1H2M3S' } }, { id: 'bbbbbbbbbbb', contentDetails: { duration: 'P0D' } }] });
  };
  const get = async (api, path) => { const r = await api(new Request(`http://x/api/${path}`)); return { status: r.status, body: await r.json() }; };
  const none = createApi({ fetch });
  assert.equal((await get(none, 'search?q=a&typed=1')).status, 502);
  const api = createApi({ fetch, key: 'secret' });
  assert.equal((await get(api, 'search?q=a')).status, 502);
  assert.equal((await get(api, 'search?q=a&typed=1&filter=albums')).status, 502);
  assert.equal(asked.search, 0);
  const { body } = await get(api, 'search?q=Tum+Main&typed=1');
  assert.equal(body.official, true);
  assert.deepEqual(body.sections[0].items.map((s) => [s.title, s.artists[0].name, s.duration, s.video]), [['Tum & Main "Live"', 'Someone - Topic', 3723, false], ['Video', 'Label', null, true]]);
  const before = asked.music;
  await get(api, 'search?q=tum++main&typed=1&filter=songs');
  assert.deepEqual([asked.search, asked.videos, asked.music], [1, 1, before]);
  quota = 403;
  assert.equal((await get(api, 'search?q=b&typed=1')).status, 502);
  assert.equal((await get(api, 'search?q=c&typed=1')).status, 502);
  assert.equal(asked.search, 2);
  music = 200;
  const well = createApi({ fetch, key: 'secret' });
  assert.equal((await get(well, 'search?q=a&typed=1')).body.official, undefined);
  assert.equal(asked.search, 2);
});

test('a shared song still opens when the search is refused', async () => {
  const api = createApi({ fetch: async (url) => (String(url).includes('oembed') ? Response.json({ title: 'Kesariya', author_name: 'Pritam - Topic' }) : new Response('', { status: 403 })) });
  const { song } = await (await api(new Request('http://x/api/song?id=aaaaaaaaaaa'))).json();
  assert.deepEqual([song.title, song.artists[0].name, song.video], ['Kesariya', 'Pritam', false]);
});

test('after YouTube refuses similar songs once, it is not asked again for a while', async () => {
  let asked = 0;
  const api = createApi({ fetch: async () => { asked++; return new Response('', { status: 403 }); } });
  const radio = (id) => api(new Request(`http://localhost/api/radio?id=${id}`));
  assert.equal((await radio('aaaaaaaaaaa')).status, 502);
  assert.equal((await radio('bbbbbbbbbbb')).status, 502);
  assert.equal(asked, 1);
});

test('a music video tagged as an episode is a song when it names an artist', () => {
  const row = (page) => ({
    playlistItemData: { videoId: 'aaaaaaaaaaa' },
    overlay: { musicItemThumbnailOverlayRenderer: { content: { musicPlayButtonRenderer: { playNavigationEndpoint: { watchEndpoint: { videoId: 'aaaaaaaaaaa', watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: 'MUSIC_VIDEO_TYPE_PODCAST_EPISODE' } } } } } } } },
    flexColumns: [{ text: { runs: [{ text: 'Ranjha' }] } }, { text: { runs: [{ text: 'B Praak', navigationEndpoint: { browseEndpoint: { browseId: 'UC1', browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: page } } } } }] } }].map((c) => ({ musicResponsiveListItemFlexColumnRenderer: c })),
  });
  assert.equal(parseRow(row('MUSIC_PAGE_TYPE_ARTIST')).type, 'song');
  assert.equal(parseRow(row('MUSIC_PAGE_TYPE_PODCAST_SHOW_DETAIL_PAGE')).type, 'episode');
});

test('songs under an artist in the top result carry that artist', () => {
  const card = { title: { runs: [link('Arijit Singh', 'ARTIST', 'UC1')] }, contents: [{ musicResponsiveListItemRenderer: row(column({ text: 'Zaalima' }), column({ text: 'Song' }, { text: ' • ' }, { text: '5:00' })) }] };
  const { sections } = parseSearch({ contents: { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicCardShelfRenderer: card }] } } } }] } } });
  assert.deepEqual(sections[0].items[1].artists, [{ name: 'Arijit Singh', id: 'UC1' }]);
});
