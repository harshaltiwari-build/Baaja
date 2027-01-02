import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createApi } from '../api.mjs';
import { arrange, languagesOf, tasteOf } from '../public/releases.js';

const song = (id, name, title = id) => ({ type: 'song', id, title, artists: [{ name, id: null }] });
const album = (id, names, title = id) => ({ type: 'album', id, title, subtitle: `Single • ${names}` });
const list = (fresh, ...items) => ({ fresh, items });
const ids = (items) => items.map((i) => i.id);
const plays = (names) => tasteOf({ played: names });
const nobody = new Map();

test('the languages someone chose take turns', () => {
  const out = arrange([album('x', 'Stranger')], [list(true, song('h1', 'A'), song('h2', 'B')), list(true, song('p1', 'C'), song('p2', 'D'))], nobody);
  assert.deepEqual(ids(out), ['h1', 'p1', 'h2', 'p2']);
});

test('artists they play come first, but only two songs of each', () => {
  const out = arrange([album('mine', 'Someone, Anirudh'), album('other', 'Stranger')], [list(true, song('o', 'Other'), song('a1', 'Anirudh'), song('a2', 'anirudh '), song('a3', 'Anirudh'))], plays(['Anirudh']));
  assert.deepEqual(ids(out), ['mine', 'a1', 'o', 'a2', 'a3']);
});

test('current hits are not called new, and a song is listed once', () => {
  const out = arrange([], [list(false, song('m1', 'Ajay', 'Ved')), list(true, song('m2', 'Ajay', 'Ved (From "Film")'), song('n', 'B'))], nobody);
  assert.deepEqual(out.map((i) => [i.id, i.isNew]), [['m1', false], ['n', true]]);
});

test('without songs the general releases stand in', () => {
  assert.deepEqual(ids(arrange([album('x', 'Stranger'), album('y', 'Dua Lipa')], [list(true)], plays(['Dua Lipa']))), ['y', 'x']);
  assert.deepEqual(arrange([], [], nobody), []);
});

test('languages follow what they play, and singers of many languages count less', () => {
  const singers = { Tamil: ['anirudh'], Hindi: ['arijit', 'vishal'], Bengali: ['arijit'], English: ['dua lipa'] };
  const taste = (n) => tasteOf({ liked: Object.entries(n).flatMap(([name, times]) => Array.from({ length: times }, () => song('x', name))) });
  assert.deepEqual(languagesOf(taste({ Arijit: 6, Vishal: 4 }), singers), ['Hindi']);
  assert.deepEqual(languagesOf(taste({ Arijit: 6, Vishal: 4, Anirudh: 5 }), singers), ['Hindi', 'Tamil']);
  assert.deepEqual(languagesOf(taste({ Unknown: 5 }), singers), []);
});

test('the api only opens the languages it knows', async () => {
  const asked = [];
  const api = createApi({ fetch: async (_, { body }) => { asked.push(JSON.parse(body).browseId); return Response.json({}); } });
  const get = (path) => api(new Request(`http://x/api/${path}`));
  assert.equal((await get('fresh?language=Klingon')).status, 400);
  assert.equal((await get('fresh?language=constructor')).status, 400);
  assert.equal(asked.length, 0);
  assert.deepEqual(await (await get('fresh?language=Marathi')).json(), { fresh: false, items: [] });
  assert.equal(asked.length, 2); // the playlist, then a search in its place
  assert.equal(Object.keys((await (await get('singers')).json()).singers).length, 12);
});

test('a language whose playlist is missing gets songs from a search, not called new', async () => {
  const found = { tabbedSearchResultsRenderer: { tabs: [{ tabRenderer: { content: { sectionListRenderer: { contents: [{ musicShelfRenderer: { title: { runs: [{ text: 'Songs' }] }, contents: [
    { musicResponsiveListItemRenderer: { playlistItemData: { videoId: 'aaaaaaaaaaa' }, flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Bulbuli' }] } } }, { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Ritu Raj' }] } } }] } }] } }] } } } }] } };
  const api = createApi({ fetch: async (url) => Response.json(String(url).includes('/search') ? { contents: found } : {}) });
  const { fresh, items } = await (await api(new Request('http://x/api/fresh?language=Bengali'))).json();
  assert.deepEqual([fresh, items.map((i) => i.title)], [false, ['Bulbuli']]);
});
