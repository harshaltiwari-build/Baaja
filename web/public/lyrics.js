// Time-synced lyrics from LRCLIB, a free community lyrics library, or plain ones from YouTube Music.
import { api } from './player.js';

const cache = new Map();

export const parseLrc = (lrc) =>
  lrc
    .split('\n')
    .flatMap((line) => {
      const words = line.replace(/\[[^\]]*]/g, '').trim();
      return [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)]/g)].map((m) => ({ at: Number(m[1]) * 60 + Number(m[2]), words }));
    })
    .sort((a, b) => a.at - b.at);

/** "Kesariya (From "Brahmastra")" is listed as plain "Kesariya". */
export const plainTitle = (title) => title.replace(/\s*[([].*?[)\]]/g, '').replace(/\s*[-|].*$/, '').trim() || title;

const lookup = async (path, params) => {
  const response = await fetch(`https://lrclib.net/api/${path}?${new URLSearchParams(params)}`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Lyrics are not available right now');
  return response.json();
};

const fromLrclib = async (song, duration) => {
  const artist = (song.artists?.[0]?.name ?? '').replace(/ - Topic$/, '');
  const length = duration || song.duration;
  const found = await lookup('search', { track_name: plainTitle(song.title), artist_name: artist });
  const near = (found ?? []).filter((l) => (l.syncedLyrics || l.plainLyrics) && (!length || Math.abs(l.duration - length) < 12));
  near.sort((a, b) => Boolean(b.syncedLyrics) - Boolean(a.syncedLyrics) || Math.abs(a.duration - length) - Math.abs(b.duration - length));
  const best = near[0];
  if (!best) return null;
  return best.syncedLyrics ? { source: 'LrcLib', synced: true, lines: parseLrc(best.syncedLyrics) } : plain(best.plainLyrics, 'LrcLib');
};

const plain = (words, source) => ({ source, synced: false, lines: words.split(/\r?\n/).map((line) => ({ words: line })) });

const fromYouTube = async (song) => {
  const { lyrics } = await api('lyrics', { id: song.playId ?? song.id });
  return lyrics ? plain(lyrics, 'YouTube Music') : null;
};

const find = async (song, duration) => {
  if (song.type === 'episode') return null;
  const first = await fromLrclib(song, duration).catch(() => undefined);
  const best = first ?? (await fromYouTube(song).catch(() => null));
  if (!best && first === undefined) throw new Error('Lyrics are not available right now');
  return best;
};

export const getLyrics = (song, duration) => {
  const key = `${song.id} ${song.using?.id ?? ''} ${song.using?.duration ?? ''}`;
  if (!cache.has(key)) {
    const job = find(song, duration);
    cache.set(key, job);
    job.catch(() => cache.delete(key));
  }
  return cache.get(key);
};

/** The line being sung at [time], or -1 before the first. */
export const lineAt = (lines, time) => lines.findLastIndex((l) => l.at <= time + 0.2);
