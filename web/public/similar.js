// Songs that go with a song. YouTube's own radio comes first; it refuses some servers, and then the artist's songs
// and the playlists they are in take its place.
import { api } from './player.js';
import { plainTitle } from './lyrics.js';
import { kinds } from './versions.js';

const TAKE = 40;
const key = (title) => plainTitle(title).toLowerCase().replace(/\s+/g, '');
const shuffled = (list) => list.map((item) => [Math.random(), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
const search = (q, filter) => api('search', { q: q.slice(0, 120), filter }).then((r) => r.sections.flatMap((s) => s.items), () => []);

/** One from each list in turn, each song once and never [not] itself. */
export const blend = (lists, not) => {
  const seen = new Set([not.id, key(not.title)]);
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
    for (const song of lists.map((l) => l[i])) {
      if (song?.type !== 'song' || seen.has(song.id) || seen.has(key(song.title))) continue;
      seen.add(song.id).add(key(song.title));
      out.push(song);
    }
  }
  return out.slice(0, TAKE);
};

const around = async (song) => {
  const artists = song.artists?.map((a) => a.name).filter(Boolean).slice(0, 2) ?? [];
  const names = artists.length ? artists : [plainTitle(song.title)];
  const [found, ...own] = await Promise.all([search(names[0], 'playlists'), ...names.map((n) => search(n, 'songs'))]);
  const playlists = found.filter((p) => p.type === 'playlist' && !/charts/i.test(p.subtitle ?? ''));
  const near = await Promise.all(playlists.slice(0, 2).map((p) => api('browse', { id: p.id }).then((r) => shuffled(r.sections.flatMap((s) => s.items)), () => [])));
  // Slowed, lo-fi and karaoke edits only follow a song that is one itself.
  const fits = (s) => kinds(song.title) || !kinds(s.title);
  const songs = blend([...near, ...own].map((l) => l.filter(fits)), song);
  if (!songs.length) throw new Error('No similar songs found right now');
  return { songs, playlists };
};

export const similar = async (song) => {
  const { items } = await api('radio', { id: song.playId ?? song.id }).catch(() => ({ items: [] }));
  return items.length > 1 ? items : (await around(song)).songs;
};

/** Shelves for the page about a song. */
export const related = async (song) => {
  const own = await api('related', { id: song.id }).catch(() => null);
  if (own?.sections.length) return own.sections;
  const { songs, playlists } = await around(song);
  return [{ title: 'You might also like', items: songs }, playlists.length > 0 && { title: 'Playlists to try', items: playlists }].filter(Boolean);
};
