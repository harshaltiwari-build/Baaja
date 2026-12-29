// Keeps this browser, the person's other devices and their YouTube playlists the same while they are signed in.
// The library lives in one file in the private app folder of their own Google Drive. merge.js has the rules.
import { allows, google, MOST, peekLiked, readLiked, readPlaylist, readPlaylists, signedIn, token, unliked } from './google.js';
import { merge, pack } from './merge.js';
import { onStore, store } from './store.js';
import { toast } from './ui.js';

const LISTS = ['liked', 'playlists', 'artists', 'saved', 'pins', 'episodes', 'blocked', 'hidden', 'folders', 'aside'];
const TABLES = ['offsets', 'copied', 'settings'];
const SYNCED = [...LISTS, ...TABLES, 'plays'];
const LOCAL = new Set(['volume', 'level', 'server', 'room', 'slimSide', 'installCard', 'appIcon']); // settings that belong to a device
const MARKS = 'baaja.sync';
const YOUTUBE = 'baaja.youtube'; // what YouTube had at the last look, and when all of it was read
const FILE = 'baaja-library';
const LOOK = 60_000;
// Google allows this site a fixed number of YouTube requests a day, for everyone together.
const LOOK_EVERY = 120_000;
const RETURN_EVERY = 15_000;
const READ_EVERY = 3_600_000;

const events = new EventTarget();
export const onSync = (listener) => events.addEventListener('change', listener);
/** [library] and [playlists] (everything from YouTube) say how it is going. [other]: this browser holds the library of another account. */
export const sync = { library: '', playlists: '', busy: false, other: false };
const say = (changes) => { Object.assign(sync, changes); events.dispatchEvent(new Event('change')); };
const count = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;

const load = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } };

let full = false;
let applying = false;

// ---------- The library as lists of items, and back ----------

// A YouTube playlist is the same playlist on every device, whatever each device named its copy.
const nameOf = (list, item) => (list === 'playlists' && item.youtube ? `yt:${item.youtube}` : item.id);

const gather = () => {
  const all = {};
  for (const list of LISTS) {
    const kept = store.kept(list);
    all[list] = kept && new Map(kept.map((item) => [nameOf(list, item), item]));
  }
  for (const table of TABLES) {
    const kept = store.kept(table);
    all[table] = kept && new Map(Object.entries(kept).filter(([id]) => table !== 'settings' || !LOCAL.has(id)));
  }
  const plays = store.kept('plays');
  all.plays = plays && new Map(plays.map((play) => [String(play[1]), play]));
  return all;
};

const apply = (all, changed, songs) => {
  applying = true;
  try {
    for (const list of changed) {
      const items = [...all[list].values()];
      if (LISTS.includes(list)) store.put(list, items.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)));
      else if (list === 'plays') store.putPlays(items, songs);
      else if (list === 'settings') store.set(Object.fromEntries(all.settings));
      else store.put(list, Object.fromEntries(all[list]));
    }
  } finally {
    applying = false;
  }
  if (changed.has('settings')) dispatchEvent(new Event('baaja-theme'));
};

// ---------- The file in Drive ----------

const squeeze = async (text) => (typeof CompressionStream === 'undefined' ? new Blob([text]) : new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob());
const unsqueeze = async (blob) => {
  const [a, b] = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  return a === 0x1f && b === 0x8b ? new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).text() : blob.text();
};
const drive = async (path, init) => {
  const response = await google(path, init);
  if (response.ok) return response;
  throw new Error(response.status === 403 ? 'Google Drive did not let Baaja save your library. Is your Drive full?' : 'Google Drive is not answering right now.');
};
const find = async () => (await (await drive(`drive/v3/files?${new URLSearchParams({ spaces: 'appDataFolder', q: `name='${FILE}'`, orderBy: 'createdTime', fields: 'files(id,md5Checksum)' })}`)).json()).files[0];
const download = async (id) => {
  const file = JSON.parse(await unsqueeze(await (await drive(`drive/v3/files/${id}?alt=media`)).blob()));
  if (file?.app !== 'baaja' || file.version !== 1) throw new Error('Your saved library is from a newer Baaja. Refresh this page to update.');
  return file;
};
const upload = async (id, content) => {
  const body = await squeeze(JSON.stringify({ app: 'baaja', version: 1, ...content }));
  const type = 'application/octet-stream';
  if (id) return (await drive(`upload/drive/v3/files/${id}?uploadType=media&fields=id,md5Checksum`, { method: 'PATCH', headers: { 'Content-Type': type }, body })).json();
  const edge = `baaja${crypto.randomUUID()}`;
  const about = JSON.stringify({ name: FILE, parents: ['appDataFolder'] });
  return (await drive('upload/drive/v3/files?uploadType=multipart&fields=id,md5Checksum', {
    method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${edge}` },
    body: new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${about}\r\n--${edge}\r\nContent-Type: ${type}\r\n\r\n`, body, `\r\n--${edge}--`]),
  })).json();
};

const syncLibrary = async () => {
  if (full) return say({ library: 'This browser’s storage is full, so your library can’t sync.' });
  if (!allows('drive.appdata')) return say({ library: 'To sync your library, sign in again and allow Baaja’s own folder in Google Drive.' });
  const owner = store.account.id;
  const left = () => !signedIn() || store.account.id !== owner;
  const file = await find();
  let known = load(MARKS);
  if (known?.owner !== owner) known = null;
  const cloud = !file ? { lists: {}, songs: {} } : file.md5Checksum === known?.sum ? null : await download(file.id);
  if (left()) return;
  // From here to the save nothing may wait, or a change made in between would be lost.
  const all = gather();
  const result = merge(all, known?.marks ?? {}, cloud?.lists ?? null, Date.now(), !known);
  const songs = { ...cloud?.songs, ...store.kept('songs') };
  apply(all, result.changed, songs);
  if (full) return say({ library: 'This browser’s storage is full, so your library can’t sync.' });
  const wanted = result.upload || !file || Boolean(known?.waiting);
  const now = { owner, marks: result.marks, sum: file?.md5Checksum, waiting: wanted };
  if (!keep(MARKS, now)) { full = true; return say({ library: 'This browser’s storage is full, so your library can’t sync.' }); }
  if (wanted) {
    const used = Object.fromEntries([...all.plays.values()].map(([id]) => [id, songs[id]]).filter(([, song]) => song));
    const saved = await upload(file?.id, { lists: pack(all, result.marks), songs: used });
    keep(MARKS, { ...now, sum: saved.md5Checksum, waiting: false });
  }
  say({ library: `Your library is synced. Last checked at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` });
};

// ---------- Liked songs and playlists on YouTube ----------

const inLibrary = (p) => store.playlists.some((mine) => mine.youtube === p.id);
/** Copied before, and then removed here. */
export const removed = (p) => Boolean(store.copied[p.id]) && !inLibrary(p);

const printOf = (p) => `${p.count} ${p.title}`;
let looked = 0; // when this page last asked YouTube whether anything changed
let back = true; // the page was just opened or returned to

const syncYouTube = async (now) => {
  if (!allows('youtube.readonly')) return say({ playlists: 'To add your liked songs and playlists, sign in again and allow Baaja to view your YouTube account.' });
  const owner = store.account.id;
  const saved = load(YOUTUBE);
  const known = saved?.owner === owner ? saved : { lists: {} };
  // A quick look finds nearly everything. Reading it all finds the rest, like a song swapped for another in a playlist.
  const whole = now || !store.copied.liked || !(Date.now() - known.at < READ_EVERY);
  const since = Date.now() - looked;
  if (!now && since < (back ? RETURN_EVERY : LOOK_EVERY)) return;
  looked = Date.now();
  back = false;
  if (whole) say({ playlists: 'Looking for new liked songs and playlists on YouTube…' });
  const left = () => !signedIn() || store.account.id !== owner;
  const [likes, lists] = await Promise.all([peekLiked(), readPlaylists()]);
  let liked = 0;
  let gone = [];
  if (whole || likes !== known.likes) {
    const read = await readLiked();
    const missing = store.missingLikes(read.all);
    if (missing.length) gone = await unliked(missing);
    if (left()) return;
    liked = store.copyLiked(read, { gone, missing });
  }
  if (left()) return;
  for (const p of lists) {
    const mine = store.playlists.find((m) => m.youtube === p.id);
    const before = known.lists[p.id]?.replace(/^\d+ /, '');
    if (mine && before && before !== p.title && mine.name === before) store.editPlaylist(mine.id, () => ({ name: p.title }));
  }
  const wanted = lists.filter((p) => p.count && !removed(p) && (whole || !inLibrary(p) || known.lists[p.id] !== printOf(p))).reverse(); // new ones go on top, so the first comes last
  let songs = 0;
  let fresh = 0;
  try {
    for (const [i, p] of wanted.entries()) {
      const isNew = !inLibrary(p);
      if (isNew) say({ playlists: `Adding “${p.title}” to your library (${i + 1} of ${wanted.length})…` });
      const list = await readPlaylist(p.id);
      if (left()) return;
      const added = store.copyPlaylist(p, list, { whole: list.length < MOST });
      songs += added;
      if (isNew && added) fresh++;
    }
  } catch (error) {
    throw new Error(`${error.message}${fresh ? ` ${count(fresh, 'playlist')} made it to your library.` : ''}`);
  }
  keep(YOUTUBE, { owner, at: whole ? Date.now() : known.at, likes, lists: Object.fromEntries(lists.map((p) => [p.id, printOf(p)])) });
  const added = [liked && count(liked, 'liked song'), fresh && count(fresh, 'playlist'), songs && !fresh && count(songs, 'playlist song')].filter(Boolean);
  const news = [added.length && `Added ${added.join(' and ')} from YouTube.`, gone.length && `Removed ${count(gone.length, 'song')} you unliked on YouTube.`].filter(Boolean).join(' ');
  const none = !store.copied.liked?.length && !lists.length;
  say({ playlists: news || (none ? 'This YouTube account has no liked songs or playlists.' : 'Your YouTube likes and playlists are up to date.') });
  if (news) toast(news);
};

// ---------- When ----------

const alone = (work) => (navigator.locks ? navigator.locks.request('baaja-sync', { ifAvailable: true }, (lock) => (lock ? work() : 'busy')) : work());
let timer = null;
let due = Infinity;
const later = (wait) => {
  if (Date.now() + wait >= due) return;
  due = Date.now() + wait;
  clearTimeout(timer);
  timer = setTimeout(() => syncNow(), wait);
};

/** [now]: also read everything from YouTube, which otherwise happens once an hour. */
export const syncNow = async (now = false) => {
  clearTimeout(timer);
  due = Infinity;
  if (!signedIn() || !navigator.onLine) return;
  if (sync.busy) return later(3000);
  const last = load(MARKS)?.owner;
  if (last && last !== store.account.id) return say({ other: true });
  say({ busy: true, other: false });
  const failed = (what) => (error) => { console.error(error); say({ [what]: error.message }); };
  const outcome = await alone(async () => {
    try { await token(); } catch (error) { return failed('library')(error); }
    await syncLibrary().catch(failed('library'));
    if (signedIn()) await syncYouTube(now).catch(failed('playlists'));
  }).finally(() => say({ busy: false }));
  if (!signedIn() && store.account) toast('Google ended your sign-in. Sign in again to keep syncing.');
  if (document.visibilityState === 'visible') later(outcome === 'busy' ? 5000 : LOOK);
};

/** Lets the library in this browser and the one of the account that signed in become one. */
export const combine = () => { localStorage.removeItem(MARKS); say({ other: false }); return syncNow(true); };

export const startSync = () => {
  onStore((what) => {
    if (what === 'full') full = true;
    if (!applying && SYNCED.includes(what)) later(what === 'plays' ? 120_000 : 4000); // a playing song is noted every few seconds
  });
  document.addEventListener('visibilitychange', () => {
    back ||= document.visibilityState === 'visible';
    later(document.visibilityState === 'visible' ? 500 : 0);
  });
  addEventListener('online', () => later(1000));
  later(2000);
};
