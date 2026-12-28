// "New releases": new music in the person's languages, with the artists they play first. Signed in with Google, the
// languages also come from what they play and like. That is worked out here, so none of it leaves the browser.
import { api } from './player.js';
import { stats, store } from './store.js';
import { plainTitle } from './lyrics.js';

const MOST = 60;
const MOST_LANGUAGES = 3;
const ENOUGH = .5; // a language counts when it scores at least this much of the strongest one
const PER_ARTIST = 2; // songs by one artist that move to the front, so a favourite doesn't fill the row

const nameKey = (name) => name.trim().toLowerCase();
// Albums say who made them in their second line only: "Single • Arijit Singh, Pritam".
const makers = (item) => item.artists?.map((a) => a.name) ?? (item.subtitle ?? '').split(' • ').slice(1).join(',').split(/,|&/).map((n) => n.trim()).filter(Boolean);

/** How much the person plays each artist, by name. */
export const tasteOf = ({ played = [], followed = [], liked = [] }) => {
  const weights = new Map();
  const add = (name, weight) => name && weights.set(nameKey(name), (weights.get(nameKey(name)) ?? 0) + weight);
  for (const a of played.slice(0, 20)) add(a, 3);
  for (const a of followed) add(a, 3);
  for (const s of liked.slice(0, 100)) for (const a of s.artists ?? []) add(a.name, 1);
  return weights;
};

/** The languages whose new music features these artists, strongest first. [singers]: language → names. */
export const languagesOf = (weights, singers) => {
  // Playback singers record in many languages, so each says less about any one of them.
  const spread = new Map();
  for (const names of Object.values(singers)) for (const n of names) spread.set(n, (spread.get(n) ?? 0) + 1);
  const scores = Object.entries(singers).map(([language, names]) => [language, names.reduce((sum, n) => sum + (weights.get(n) ?? 0) / spread.get(n), 0)]);
  const best = Math.max(0, ...scores.map(([, score]) => score));
  return scores.filter(([, score]) => score > 0 && score >= best * ENOUGH).sort((a, b) => b[1] - a[1]).slice(0, MOST_LANGUAGES).map(([language]) => language);
};

/** Releases and a few songs by artists they play, then the songs of each language in turn. */
export const arrange = (albums, lists, weights) => {
  const weight = (item) => Math.max(0, ...makers(item).map((n) => weights.get(nameKey(n)) ?? 0));
  const byPlays = (items) => items.map((item) => [weight(item), item]).sort((a, b) => b[0] - a[0]).map(([, item]) => item);
  const fresh = albums.map((a) => ({ ...a, isNew: true }));
  const songs = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.items.length)); i++) for (const l of lists) if (l.items[i]) songs.push({ ...l.items[i], isNew: l.fresh });
  if (!songs.length) return byPlays(fresh);

  const used = new Map();
  const favourite = (item) => nameKey(makers(item).reduce((a, b) => ((weights.get(nameKey(b)) ?? 0) > (weights.get(nameKey(a)) ?? 0) ? b : a)));
  const loved = byPlays([...fresh, ...songs].filter((item) => weight(item) > 0)).filter((item) => {
    const who = favourite(item);
    used.set(who, (used.get(who) ?? 0) + 1);
    return used.get(who) <= PER_ARTIST;
  });
  const seen = new Set();
  return [...loved, ...songs].filter((item) => {
    const key = `${plainTitle(item.title).toLowerCase()} ${nameKey(makers(item)[0] ?? '')}`;
    return !seen.has(item.id) && !seen.has(key) && seen.add(item.id).add(key);
  }).slice(0, MOST);
};

/** What goes under "New releases" for this person. */
export const newReleases = async () => {
  const { language, languages } = store.settings;
  const known = Boolean(store.account?.on);
  const weights = tasteOf({ played: stats('month').artists.map((a) => a.item.name), followed: store.artists.map((a) => a.title), liked: store.tasted(store.liked) });
  const found = known && weights.size ? languagesOf(weights, (await api('singers').catch(() => ({ singers: {} }))).singers) : [];
  const wanted = [...new Set([...found, ...(languages.length || !found.length ? [languages.length ? languages : language].flat() : [])])];
  const [albums, ...lists] = await Promise.all([
    api('browse', { id: 'FEmusic_new_releases_albums' }).then((page) => page.sections.flatMap((s) => s.items), () => []),
    ...wanted.map((l) => api('fresh', { language: l }).catch(() => ({ items: [], fresh: false }))),
  ]);
  return arrange(store.allowed(albums), lists.map((l) => ({ ...l, items: store.allowed(l.items) })), weights);
};
