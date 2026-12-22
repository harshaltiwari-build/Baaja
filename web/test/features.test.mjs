import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseLink } from '../importer.mjs';
import { fingerprint } from '../public/shazam.js';
import { readHistory } from '../public/takeout.js';
import { needsRomanizing, romanize } from '../public/romanize.js';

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
