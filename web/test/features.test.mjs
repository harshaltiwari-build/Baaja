import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLink } from '../importer.mjs';
import { fingerprint } from '../public/shazam.js';
import { readHistory } from '../public/takeout.js';
import { findVersion, pickVersion } from '../public/versions.js';
import { blend } from '../public/similar.js';
import { needsRomanizing, romanize } from '../public/romanize.js';
import { mixed, pickSurprise, playedLately } from '../public/variety.js';

test('playlist links are recognised and anything else is refused', () => {
  assert.equal(parseLink('https://open.spotify.com/playlist/37i9dQZF1DX0XUfTFmNBRM?si=x').service, 'Spotify');
  assert.equal(parseLink('https://www.deezer.com/en/playlist/1282495565').service, 'Deezer');
  for (const bad of ['http://127.0.0.1/playlist/1', 'https://open.spotify.com.evil.test/playlist/37i9dQZF1DX0XUfTFmNBRM', 'file:///etc/passwd', 'hello']) {
    assert.throws(() => { if (!parseLink(bad)) throw new Error('refused'); });
  }
});

test('Indian scripts read naturally in English letters', () => {
  assert.equal(romanize('वो भीगी-भीगी यादें'), 'vo bheegee-bheegee yaaden');
  assert.equal(romanize('தமிழ் love'), 'tamizh love');
  assert.equal(needsRomanizing('plain words'), false);
});

test('the same sound always gives the same fingerprint', () => {
  const tone = Int16Array.from({ length: 16_000 * 4 }, (_, i) => 9000 * Math.sin(i / 7) + 5000 * Math.sin((i * i) / 90_000));
  assert.match(fingerprint(tone), /^data:audio\/vnd\.shazam\.sig;base64,/);
  assert.equal(fingerprint(tone), fingerprint(tone));
});

test('a Google Takeout history file gives music plays, without ads and removed videos', () => {
  const watched = (id, extra) => ({ header: 'YouTube', title: `Watched Song ${id}`, titleUrl: `https://www.youtube.com/watch?v=${id}`, subtitles: [{ name: 'Arijit Singh - Topic', url: 'https://www.youtube.com/channel/UCDxKh1gFWeYsqePvgVzmPoQ' }], time: '2026-01-02T03:04:05.000Z', ...extra });
  const { music, videos } = readHistory(JSON.stringify([
    watched('aaaaaaaaaaa'),
    watched('bbbbbbbbbbb', { header: 'YouTube Music', titleUrl: 'https://music.youtube.com/watch?v=bbbbbbbbbbb', subtitles: [{ name: 'T-Series' }] }),
    watched('ccccccccccc', { subtitles: [{ name: 'A cooking channel' }] }),
    watched('ddddddddddd', { details: [{ name: 'From Google Ads' }] }),
    { header: 'YouTube', title: 'Watched a video that has been removed', time: '2026-01-02T03:04:05.000Z' },
    watched('eeeeeeeeeee', { titleUrl: 'https://evil.test/watch?v=eeeeeeeeeee' }), null,
  ]));
  assert.deepEqual(music.map((p) => p.song.id), ['aaaaaaaaaaa', 'bbbbbbbbbbb']);
  assert.deepEqual(videos.map((p) => p.song.id), ['ccccccccccc']);
  assert.equal(music[0].song.title, 'Song aaaaaaaaaaa');
  assert.deepEqual(music[0].song.artists, [{ name: 'Arijit Singh', id: 'UCDxKh1gFWeYsqePvgVzmPoQ' }]);
  for (const wrong of ['<html>', 'PK\u0003', '{}', 'hello']) assert.throws(() => readHistory(wrong), /Takeout|zip/);
});

const made = (id, title, artist, duration, video) => ({ type: 'song', id, title, artists: artist.split(', ').map((name) => ({ name })), duration, video });

test('the music video of a song is found, but never a cover, remix or live version', () => {
  const lights = made('a', 'Blinding Lights', 'The Weeknd', 202, false);
  const found = [
    made('cover', 'The Weeknd - Blinding Lights (IMY2 Cover)', 'IMY2', 201, true),
    made('live', 'Blinding Lights (Live On The 2020 MTV VMAs)', 'The Weeknd', 199, true),
    made('lyric', 'Blinding Lights (Official Lyric Video)', 'The Weeknd', 202, true),
    made('other', 'Save Your Tears', 'The Weeknd', 249, true),
    made('right', 'Blinding Lights (Official Video)', 'The Weeknd', 263, true),
    made('music', 'Blinding Lights', 'The Weeknd', 202, false),
  ];
  assert.equal(pickVersion(lights, found, true).id, 'right');
  assert.equal(pickVersion(lights, found.slice(0, 2), true), null);
  assert.equal(pickVersion(found[4], found, false).id, 'music');
  assert.equal(pickVersion(made('b', 'Papa Kahte Hain', 'Udit Narayan', 354, false), [made('c', 'Papa Kehte Hain', 'Udit Narayan', 367, true)], true).id, 'c');
  assert.equal(pickVersion(made('d', 'Excuses', 'AP Dhillon, Intense', 177, false), [made('e', 'Excuses (Official Video) | AP Dhillon | Gurinder Gill', 'Intense', 177, true)], true).id, 'e');
  assert.equal(pickVersion(made('f', 'तुम ही हो', 'Arijit Singh', 262, false), [made('g', 'तुम भी हो ना', 'Arijit Singh', 262, true)], true), null);
});

test('no version is a plain answer, not an error', async () => {
  assert.equal(await findVersion(made('a', 'Nothing', 'Nobody', 100, false), true, async () => ({ sections: [] })), null);
});

test('similar songs take turns between lists and never repeat', () => {
  const list = (...names) => names.map((n) => made(n, n, 'A', 100, false));
  const songs = blend([list('one', 'two'), [made('x', 'One (From "Film")', 'A', 100, false), ...list('three')], [{ type: 'episode', id: 'e', title: 'Talk' }]], made('me', 'Two', 'A', 100, false));
  assert.deepEqual(songs.map((s) => s.id), ['one', 'three']);
});

test('YouTube likes come in once, and unliking here is respected', async () => {
  const { store } = await import('../public/store.js');
  store.put('liked', []); store.put('copied', {});
  const song = (id) => ({ type: 'song', id, title: id, artists: [] });
  const from = (...ids) => ({ songs: ids.map(song), whole: true });
  const ids = () => store.liked.map((s) => s.id).join();
  store.toggleLike(song('mine'));
  assert.equal(store.copyLiked(from('b', 'a', 'mine')), 2);
  assert.equal(ids(), 'b,a,mine');
  assert.ok(store.liked[0].at > store.liked[1].at);
  store.toggleLike(song('a'));
  assert.equal(store.copyLiked(from('c', 'b', 'a', 'mine')), 1);
  assert.equal(ids(), 'c,b,mine');
  assert.equal(store.copyLiked(from()), 0);
  assert.equal(ids(), 'c,b,mine');
  assert.equal(store.copyLiked(from('a')), 1);
});

test('playlists from YouTube come over once, and what was removed stays away', async () => {
  const { store } = await import('../public/store.js');
  const song = (id) => ({ id, title: id, artists: [] });
  const list = { id: 'PL1', title: 'Road trip' };
  const mine = () => store.playlists.find((p) => p.youtube === 'PL1');
  assert.equal(store.copyPlaylist(list, []), 0);
  assert.equal(mine(), undefined);
  assert.equal(store.copyPlaylist(list, [song('a'), song('b')]), 2);
  assert.equal(mine().name, 'Road trip');
  store.editPlaylist(mine().id, () => ({ songs: [song('b')] }));
  assert.equal(store.copyPlaylist(list, [song('a'), song('b'), song('c')]), 1);
  assert.deepEqual(mine().songs.map((s) => s.id), ['b', 'c']);
  store.deletePlaylist(mine().id);
  assert.equal(store.copyPlaylist(list, [song('a'), song('d')]), 0);
  assert.equal(mine(), undefined);
  assert.equal(store.copyPlaylist(list, [song('a'), song('b')], { again: true }), 2);
  store.addTo(mine().id, song('added here'));
  assert.equal(store.copyPlaylist(list, [song('b')]), 0);
  assert.deepEqual(mine().songs.map((s) => s.id), ['b', 'added here']);
  assert.equal(store.copyPlaylist(list, [song('b'), song('a')]), 1);
});

test('Home brings other songs first every half hour, and stays the same until then', () => {
  const songs = Array.from({ length: 40 }, (_, i) => ({ id: `song${i}` }));
  const ids = (list) => list.map((s) => s.id);
  const at = (turn) => turn * 1_800_000;
  const firsts = Array.from({ length: 50 }, (_, i) => ids(mixed(songs, at(1_000_000 + i)).slice(0, 7)));
  assert.equal(new Set(firsts.map(String)).size, 50);
  assert.equal(new Set(firsts.flat()).size, 40);
  const before = ids(mixed(songs, at(5)));
  assert.deepEqual(ids(mixed(songs, at(6) - 1)), before);
  assert.deepEqual(ids(mixed([{ id: 'later' }, ...songs], at(5))).filter((id) => id !== 'later'), before);
});

test('Surprise me uses the library and new music, and skips what was played this week', () => {
  const songs = Array.from({ length: 40 }, (_, i) => ({ id: `song${i}` }));
  const own = songs.slice(0, 20);
  const fresh = songs.slice(20);
  const day = 86_400_000;
  const skip = new Set(playedLately([['song0', day], ['song1', 9 * day], ['song39', 10 * day]], 10 * day));
  assert.deepEqual([...skip], ['song1', 'song39']);
  const picks = Array.from({ length: 4000 }, () => pickSurprise(own, fresh, skip).id);
  assert.deepEqual(new Set(picks), new Set(songs.map((s) => s.id).filter((id) => !skip.has(id))));
  const share = picks.filter((id) => fresh.some((s) => s.id === id)).length / picks.length;
  assert.ok(share > .4 && share < .6);
  assert.equal(pickSurprise([{ id: 'only' }], [], new Set(['only'])).id, 'only');
  assert.equal(pickSurprise([], [], skip), undefined);
});
