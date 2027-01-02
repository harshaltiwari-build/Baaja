// Everything personal lives only in this browser: likes, playlists, history, settings.
const KEYS = {
  liked: [], playlists: [], recent: [], session: null, plays: [], songs: {}, artists: [], saved: [], pins: [], episodes: [],
  blocked: [], hidden: [], searches: [], alarms: [], heard: [], offsets: {}, settings: {}, account: null,
  folders: [], opened: {}, // library item → when it was last opened
  aside: [], // songs left out of suggestions
  facts: {}, // song id → 'e' when explicit, 'v' when a music video. Only the phone app can tell that about a liked song.
  copied: {}, // YouTube playlist id (or 'liked') → the video ids already brought over
};
const DEFAULTS = {
  language: 'Hindi', languages: [], theme: null, level: 100, black: false, welcomed: false, name: '',
  hideExplicit: true, hideVideos: true, hidePodcasts: true, hideShort: true,
  form: 'music', similar: true, noDuplicates: false, keepQueue: true, skipBroken: true, seekStep: 10, rate: 1, wavy: true, motion: true,
  sponsor: false, history: true, searchHistory: true,
  fade: true, romanize: true, lyricSize: 100, lyricTap: true, lyricFollow: true, homeOff: [], room: null, server: '',
  libSort: 'recent', libView: 'list', slimSide: false, installCard: true, appIcon: 'original', slimRows: false,
};
// Full is as loud as the device is set. It used to start at 80, saved as `volume` whether or not anyone chose it.
// The filters started out off, under the names left out here.
const withDefaults = ({ volume = 80, explicit, videos, podcasts, short, ...saved } = {}) => ({ ...DEFAULTS, level: volume === 80 ? DEFAULTS.level : volume, ...saved, form: saved.form || DEFAULTS.form });
export const MAX_PLAYS = 6000;

const read = (key, fallback) => {
  try {
    const saved = JSON.parse(localStorage.getItem(`baaja.${key}`)) ?? fallback;
    // Something of another kind would stop the app from opening every time.
    return typeof saved === 'object' && (!fallback || Array.isArray(saved) === Array.isArray(fallback)) ? saved : fallback;
  } catch {
    return fallback;
  }
};

const events = new EventTarget();
export const onStore = (listener) => events.addEventListener('change', (e) => listener(e.detail));
/** Changes the person made here that also belong on YouTube, not what sync or a backup brought. */
export const onEdit = (listener) => events.addEventListener('edit', (e) => listener(e.detail));
const edited = (edit) => events.dispatchEvent(new CustomEvent('edit', { detail: edit }));

const data = Object.fromEntries(Object.entries(KEYS).map(([key, empty]) => [key, read(key, empty)]));
data.settings = withDefaults(data.settings);

const write = (key, value) => {
  data[key] = value;
  try {
    localStorage.setItem(`baaja.${key}`, JSON.stringify(value));
  } catch {
    // Storage is full or blocked: the change still holds until the page closes.
    events.dispatchEvent(new CustomEvent('change', { detail: 'full' }));
  }
  events.dispatchEvent(new CustomEvent('change', { detail: key }));
};

// Another tab changed something: take it over, or this tab would write its old copy back.
globalThis.addEventListener?.('storage', ({ key }) => {
  const names = key ? [key.replace('baaja.', '')] : Object.keys(KEYS);
  for (const name of names) {
    if (!Object.hasOwn(KEYS, name) || name === 'session') continue;
    data[name] = read(name, KEYS[name]);
    if (name === 'settings') data.settings = withDefaults(data.settings);
    events.dispatchEvent(new CustomEvent('change', { detail: name }));
  }
  dispatchEvent(new Event('baaja-theme'));
});

const slim = ({ type, id, title, subtitle, artists, album, duration, thumb, explicit, video, playId }) => ({
  type: type === 'episode' ? 'episode' : 'song', id, title, artists: artists ?? [], album, duration, thumb, explicit, video, playId, ...(type === 'episode' && { subtitle }),
});
const dated = (songs) => songs.map((s) => ({ ...slim(s), at: s.at ?? Date.now() }));
const brief = ({ type, id, title, subtitle, thumb }) => ({ type, id, title, subtitle, thumb });

// Adds to the front of a list, or takes it out. Returns whether it is in the list now.
const flip = (key, item, shape = brief) => {
  const there = data[key].some((i) => i.id === item.id);
  write(key, there ? data[key].filter((i) => i.id !== item.id) : [{ ...shape(item), at: Date.now() }, ...data[key]]);
  return !there;
};
const has = (key, id) => data[key].some((i) => i.id === id);
// A song counted as copied stays away once it is taken out here. One put in here must not count, or it would go again
// while YouTube doesn't have it yet.
const recall = (list, id, there) => {
  const seen = data.copied[list];
  if (seen && seen.includes(id) !== there) write('copied', { ...data.copied, [list]: there ? [...seen, id] : seen.filter((i) => i !== id) });
};
const append = (id, songs) => {
  const have = new Set(store.playlist(id)?.songs.map((s) => s.id));
  const fresh = songs.filter((s) => !have.has(s.id) && have.add(s.id));
  if (fresh.length) store.editPlaylist(id, (p) => ({ songs: [...p.songs, ...dated(fresh)] }));
  return fresh;
};
const editedSongs = (id, ids, on) => {
  const list = store.playlist(id)?.youtube;
  if (list) for (const song of ids) { recall(list, song, !on); edited({ kind: 'song', list, id: song, on }); }
};

export const store = {
  set: (changes) => write('settings', { ...data.settings, ...changes }),
  saveSession: (queue, index, from) => {
    const start = Math.max(0, index - 50);
    write('session', { queue: queue.slice(start, start + 250).map(slim), index: index - start, from });
  },

  /** Liked songs without the ones the filters hide, like in the phone app. */
  get likedShown() {
    const { hideExplicit, hideVideos } = data.settings;
    return data.liked.filter(({ id, explicit }) => !(hideExplicit && (explicit || data.facts[id]?.includes('e'))) && !(hideVideos && data.facts[id]?.includes('v')));
  },
  isLiked: (id) => has('liked', id),
  toggleLike(song) {
    const on = flip('liked', song, slim);
    recall('liked', song.id, !on);
    edited({ kind: 'like', id: song.id, on });
    return on;
  },
  isFollowed: (id) => has('artists', id),
  toggleFollow: (artist) => flip('artists', { ...artist, type: 'artist' }),
  isSaved: (id) => has('saved', id),
  toggleSaved: (item) => flip('saved', item),
  isPinned: (id) => has('pins', id),
  togglePin: (item) => flip('pins', item, item.type === 'song' ? slim : brief),
  isEpisodeSaved: (id) => has('episodes', id),
  toggleEpisode: (episode) => flip('episodes', episode, slim),
  isBlocked: (id) => has('blocked', id),
  toggleBlocked: (artist) => flip('blocked', { ...artist, type: 'artist' }),
  toggleHidden: (item) => flip('hidden', item),

  /** Changes a playlist, or a saved album, artist or podcast. */
  edit(id, changes) {
    const { youtube, name } = this.playlist(id) ?? {};
    if (youtube && changes.name && changes.name !== name) edited({ kind: 'name', list: youtube, name: changes.name });
    for (const key of ['playlists', 'saved', 'artists']) if (has(key, id)) write(key, data[key].map((i) => (i.id === id ? { ...i, ...changes } : i)));
  },
  createFolder(name) {
    const folder = { id: crypto.randomUUID(), name, at: Date.now() };
    write('folders', [folder, ...data.folders]);
    return folder;
  },
  renameFolder: (id, name) => write('folders', data.folders.map((f) => (f.id === id ? { ...f, name } : f))),
  /** What was inside goes back to the library. */
  deleteFolder(id) {
    for (const key of ['playlists', 'saved', 'artists']) if (data[key].some((i) => i.folder === id)) write(key, data[key].map((i) => (i.folder === id ? { ...i, folder: undefined } : i)));
    write('folders', data.folders.filter((f) => f.id !== id));
  },
  opening: (id) => write('opened', Object.fromEntries([[id, Date.now()], ...Object.entries(data.opened).filter(([other]) => other !== id)].slice(0, 300))),
  isAside: (id) => has('aside', id),
  toggleAside: (song) => flip('aside', song),
  /** Songs that may steer suggestions: not the ones left out, and not those that are only in a playlist left out. */
  tasted(songs) {
    const quiet = new Set(data.playlists.filter((p) => p.quiet).flatMap((p) => p.songs.map((s) => s.id)));
    return songs.filter((s) => !has('aside', s.id) && (!quiet.has(s.id) || has('liked', s.id)));
  },

  /** What the person allows to be shown: filters, blocked artists and hidden items applied. In a playlist or album they
   *  open, [opened], video songs stay: they play as the album version, and hit playlists are made of little else. */
  allowed(items, opened = false) {
    const { hideExplicit, hideVideos, hidePodcasts, hideShort } = data.settings;
    return items.filter((i) => !(hideExplicit && i.explicit) && !(hideVideos && !opened && i.video) && !(hidePodcasts && (i.type === 'podcast' || i.type === 'episode'))
      && (!hideShort || !i.duration || i.duration >= 60) && !has('hidden', i.id) && !(i.type === 'artist' && has('blocked', i.id)) && !i.artists?.some((a) => a.id && has('blocked', a.id)));
  },

  played: (song) => data.settings.history && write('recent', [slim(song), ...data.recent.filter((s) => s.id !== song.id)].slice(0, 100)),
  /** Adds a listen, or updates its length when [at] is already there. */
  listened(song, at, seconds) {
    if (!data.settings.history) return;
    if (!data.songs[song.id]) write('songs', { ...data.songs, [song.id]: slim(song) });
    const last = data.plays.at(-1);
    const entry = [song.id, at, Math.round(seconds)];
    if (last?.[1] === at) return write('plays', [...data.plays.slice(0, -1), entry]);
    const plays = [...data.plays, entry].slice(-MAX_PLAYS);
    if (plays.length <= data.plays.length) {
      const kept = new Set(plays.map((p) => p[0]));
      write('songs', Object.fromEntries(Object.entries(data.songs).filter(([id]) => kept.has(id))));
    }
    write('plays', plays);
  },
  /** Adds plays from somewhere else, whose length isn't known. Returns how many were new. */
  addPlays(plays) {
    const key = (id, at) => `${id} ${at}`;
    const have = new Set(data.plays.map((p) => key(p[0], p[1])));
    const fresh = plays.filter(({ song, at }) => !have.has(key(song.id, at)) && have.add(key(song.id, at)));
    this.putPlays([...data.plays, ...fresh.map(({ song, at }) => [song.id, at, 0])], { ...Object.fromEntries(fresh.map(({ song }) => [song.id, slim(song)])), ...data.songs });
    const kept = new Set(data.plays.map((p) => key(p[0], p[1])));
    return fresh.filter(({ song, at }) => kept.has(key(song.id, at))).length;
  },
  /** Replaces the history. [known]: song id → song. */
  putPlays(plays, known) {
    const all = plays.sort((a, b) => a[1] - b[1]).slice(-MAX_PLAYS);
    const songs = Object.fromEntries(all.filter(([id]) => known[id]).map(([id]) => [id, known[id]]));
    write('songs', songs);
    write('plays', all);
    write('recent', [...new Set(all.map((p) => p[0]).reverse())].map((id) => songs[id]).filter(Boolean).slice(0, 100));
  },
  forget(at) { write('plays', data.plays.filter((p) => p[1] !== at)); },
  clearHistory() { write('plays', []); write('songs', {}); write('recent', []); },
  searched: (q) => data.settings.searchHistory && write('searches', [q, ...data.searches.filter((s) => s.toLowerCase() !== q.toLowerCase())].slice(0, 20)),
  put: write,
  /** What is really kept in this browser, also when another tab just changed it. Null when there is nothing. */
  kept: (key) => read(key, null),

  playlist: (id) => data.playlists.find((p) => p.id === id),
  createPlaylist(name, songs = []) {
    const playlist = { id: crypto.randomUUID(), name, songs: dated(songs.map(({ at, ...s }) => s)), at: Date.now() };
    write('playlists', [playlist, ...data.playlists]);
    return playlist;
  },
  editPlaylist: (id, change) => write('playlists', data.playlists.map((p) => (p.id === id ? { ...p, ...change(p) } : p))),
  deletePlaylist: (id) => write('playlists', data.playlists.filter((p) => p.id !== id)),
  /** How many were new to the playlist. */
  addTo(id, ...songs) {
    const fresh = append(id, songs);
    editedSongs(id, fresh.map((s) => s.id), true);
    return fresh.length;
  },
  takeFrom(id, ids) {
    this.editPlaylist(id, (p) => ({ songs: p.songs.filter((s) => !ids.includes(s.id)) }));
    editedSongs(id, ids, false);
  },

  /** Songs that came from YouTube's likes, are still liked here, and are missing from [all], the likes there now. */
  missingLikes(all) {
    const there = new Set(all);
    const seen = new Set(data.copied.liked);
    return data.liked.filter((s) => seen.has(s.id) && !there.has(s.id)).map((s) => s.id);
  },
  /**
   * Brings over what was newly liked on YouTube, and takes out [gone], what was unliked there. What was unliked here
   * stays away. [missing]: not among the songs, but not known to be unliked either. Returns how many songs came in.
   */
  copyLiked({ songs, whole }, { gone = [], missing = [] } = {}) {
    const out = new Set(gone);
    if (data.liked.some((s) => out.has(s.id))) write('liked', data.liked.filter((s) => !out.has(s.id)));
    const seen = data.copied.liked?.filter((id) => !out.has(id));
    const old = new Set(seen);
    const fresh = songs.filter((s) => !old.has(s.id) && !has('liked', s.id));
    const now = Date.now();
    if (fresh.length) write('liked', [...fresh.map((s, i) => ({ ...slim(s), at: now - i })), ...data.liked]);
    const ids = [...new Set([...(whole ? missing.filter((id) => !out.has(id)) : seen ?? []), ...songs.map((s) => s.id)])];
    if (!seen || ids.join() !== data.copied.liked.join()) write('copied', { ...data.copied, liked: ids });
    return fresh.length;
  },
  /**
   * Brings a YouTube playlist over, or makes the copy follow it. Songs added here stay, and what was removed here stays
   * away, unless [again]. [whole]: these are all of its songs. Returns how many songs came in.
   */
  copyPlaylist({ id: youtube, title }, songs, { again = false, whole = true } = {}) {
    const seen = data.copied[youtube];
    const mine = data.playlists.find((p) => p.youtube === youtube);
    if (!songs.length || (seen && !mine && !again)) return 0;
    const old = new Set(again ? [] : seen);
    let added = songs.length;
    const there = new Set(songs.map((s) => s.id));
    if (mine) {
      const gone = new Set(whole ? (seen ?? []).filter((id) => !there.has(id)) : []);
      if (mine.songs.some((s) => gone.has(s.id))) this.editPlaylist(mine.id, (p) => ({ songs: p.songs.filter((s) => !gone.has(s.id)) }));
      added = append(mine.id, songs.filter((s) => !old.has(s.id))).length;
    } else write('playlists', [{ id: crypto.randomUUID(), name: title, songs: dated(songs), at: Date.now(), youtube }, ...data.playlists]);
    const ids = [...new Set([...(whole ? [] : seen ?? []), ...there])];
    if (ids.join() !== seen?.join()) write('copied', { ...data.copied, [youtube]: ids });
    return added;
  },

  backup: () => JSON.stringify({ app: 'baaja-web', version: 1, made: new Date().toISOString(), data: { ...data, session: null, account: null, settings: { ...data.settings, room: null } } }),
  /** Throws when the file is not a Baaja website backup. */
  restore(text) {
    const file = JSON.parse(text);
    if (file?.app !== 'baaja-web' || typeof file.data !== 'object') throw new Error('Not a backup');
    for (const [key, empty] of Object.entries(KEYS)) {
      const value = file.data[key];
      if (key === 'session' || key === 'account' || value === undefined || value === null || Array.isArray(value) !== Array.isArray(empty) || typeof value !== 'object') continue;
      const good = (item) => (key === 'searches' ? typeof item === 'string' : item && typeof item === 'object' && (key !== 'playlists' || Array.isArray(item.songs)) && (key !== 'alarms' || Array.isArray(item.days)));
      write(key, key === 'settings' ? withDefaults({ ...value, server: data.settings.server, room: data.settings.room }) : Array.isArray(value) ? value.filter(good) : value);
    }
  },
};
for (const key of Object.keys(KEYS)) Object.defineProperty(store, key, { get: () => data[key] });

const PERIODS = { day: 864e5, week: 7 * 864e5, month: 30 * 864e5, year: 365 * 864e5, all: Infinity };

/** Most played songs and artists since [period] began. */
export const stats = (period) => {
  const since = Date.now() - PERIODS[period];
  const songs = new Map();
  const artists = new Map();
  let seconds = 0;
  let plays = 0;
  let untimed = 0; // plays brought in from YouTube, whose length isn't known
  const count = (map, key, item, s) => {
    const row = map.get(key) ?? { item, plays: 0, seconds: 0 };
    row.plays++;
    row.seconds += s;
    map.set(key, row);
  };
  for (const [id, at, s] of data.plays) {
    const song = data.songs[id];
    if (at < since || !song) continue;
    seconds += s;
    plays++;
    if (!s) untimed++;
    count(songs, id, song, s);
    for (const a of song.artists ?? []) count(artists, a.id ?? a.name, { ...a, type: 'artist', title: a.name, thumb: song.thumb }, s);
  }
  const rank = (map) => [...map.values()].sort((a, b) => b.plays - a.plays || b.seconds - a.seconds);
  return { seconds, plays, untimed, songs: rank(songs), artists: rank(artists) };
};
