// The same song as plain music or as its music video. YouTube only pairs the two for people who are signed in,
// so the other one is searched for, and only taken when title, artist and kind of recording all agree.

const KINDS = /\b(live|remix|mix|cover|karaoke|slowed|reverb|sped|lo-?fi|8d|3d|acoustic|unplugged|instrumental|mashup|reprise|female|male|dance|dj|extended|reaction|teaser|trailer|promo|choreography|flute|piano|guitar|jukebox|clean)\b/g;
const MOST_APART = 180; // seconds; a video can have a long intro, but this far off it is something else

const letters = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const parts = (title) => title.replace(/[([].*?[)\]]/g, ' ').split(/\s[-–—:]\s|\|/).map(letters).filter(Boolean);
/** What kind of recording a title says it is: '' for the plain one, else 'live', 'remix'… */
export const kinds = (title) => [...new Set(title.toLowerCase().match(KINDS))].sort().join();

// "Papa Kahte Hain" is also written "Papa Kehte Hain": one letter in eight may differ.
const alike = (a, b) => {
  const allowed = Math.floor(Math.max(a.length, b.length) / 8);
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > allowed) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) row = b.split('').reduce((next, c, j) => [...next, Math.min(next[j] + 1, row[j + 1] + 1, row[j] + (a[i - 1] !== c))], [i]);
  return row[b.length] <= allowed;
};

/** Whether this plays as a video. Album songs are a still, square cover. */
export const isVideo = (song) => song.using?.video ?? (Boolean(song.playId) || (song.video ?? /\.ytimg\.com\//.test(song.thumb ?? '')) || song.type === 'episode');

export const pickVersion = (song, found, video) => {
  const singers = new Set(song.artists?.map((a) => letters(a.name)));
  const names = parts(song.title).filter((p) => !singers.has(p));
  const score = (c) => {
    const title = c.title.toLowerCase();
    const apart = c.duration && song.duration ? Math.abs(c.duration - song.duration) : 60;
    const still = /lyric|audio|visuali[sz]er/.test(title);
    return apart + (video && still ? 80 : 0) - (video && !still && /official|full video/.test(title) ? 100 : 0);
  };
  return found
    .filter((c) => c.type === 'song' && c.id !== song.id && (video ? c.video !== false : c.video === false))
    .filter((c) => c.artists?.some((a) => singers.has(letters(a.name))) && kinds(c.title) === kinds(song.title))
    .filter((c) => {
      const theirs = parts(c.title).filter((p) => !singers.has(p));
      return names.length && theirs.length && (theirs.some((p) => alike(p, names[0])) || names.some((p) => alike(p, theirs[0])));
    })
    .filter((c) => !c.duration || !song.duration || Math.abs(c.duration - song.duration) <= MOST_APART)
    .sort((a, b) => score(a) - score(b))[0] ?? null;
};

/** The other version of a song, as { id, video, duration, thumb }, or null when there is none. */
export const findVersion = async (song, video, api) => {
  const plain = song.title.replace(/[([].*?[)\]]/g, ' ');
  const query = (...words) => words.join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
  const singer = song.artists?.[0]?.name ?? '';
  // Film songs are better known by their film.
  const film = song.album?.name ?? song.title.match(/\bfrom\s+["“]?([^"”)\]]+)/i)?.[1];
  const rounds = video
    ? [[{ q: query(plain, singer, 'official video') }, film && { q: query(plain, film, 'full video song') }], [{ q: query(plain, singer), filter: 'videos' }]]
    : [[{ q: query(plain, singer), filter: 'songs' }]];
  for (const round of rounds) {
    const pages = await Promise.all(round.filter(Boolean).map((search) => api('search', search)));
    const best = pickVersion(song, pages.flatMap((p) => p.sections).flatMap((s) => s.items), video);
    if (best) return { id: best.id, video, duration: best.duration ?? null, thumb: best.thumb };
  }
  return null;
};
