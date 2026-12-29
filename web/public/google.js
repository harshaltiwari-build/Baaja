// The person's Google account: their YouTube likes, playlists and artists, and a private folder in their Drive.
// auth.mjs keeps the sign-in. This page only gets access for an hour at a time, and uses it with Google directly.
import { onStore, store } from './store.js';

const SCOPE = 'https://www.googleapis.com/auth/';
const TOPIC = / - Topic$/;
const MUSIC = '10'; // YouTube's category for music
const MAX_PAGES = 40;
export const MOST = MAX_PAGES * 50; // songs read from one playlist

let access = null; // { token, until, scopes, owner }
let asking = null;
// Another tab may have signed out or switched to another account.
onStore((what) => { if (what === 'account' && access && access.owner !== store.account?.id) access = null; });

export const signedIn = () => Boolean(store.account?.on);
export const allows = (what) => Boolean(access?.scopes.includes(SCOPE + what) || (what === 'youtube.readonly' && access?.scopes.includes(`${SCOPE}youtube`)));
const offline = () => { throw new Error('No connection. Check your internet and try again.'); };
const over = () => {
  access = null;
  if (store.account?.on) store.put('account', { ...store.account, on: false });
  throw Object.assign(new Error('Your sign-in has ended. Sign in again.'), { ended: true });
};

/** Access that works now. */
export const token = async () => {
  if (access?.until > Date.now()) return access.token;
  asking ??= (async () => {
    const owner = store.account?.id;
    const response = await fetch('/auth/token', { method: 'POST' }).catch(offline);
    if (response.status === 401) over();
    if (!response.ok) throw new Error('Google is not answering right now. Try again in a minute.');
    const { token: value, seconds: left, scopes } = await response.json();
    access = { token: value, until: Date.now() + (left - 60) * 1000, scopes, owner };
  })().finally(() => { asking = null; });
  await asking;
  return access.token;
};

/** After coming back from Google's page: remembers whose account it is. */
export const arrive = async () => {
  access = null;
  try {
    await recognise();
  } catch (error) {
    // Without this the sign-in would stay open while the page says nobody is signed in.
    // If even that fails, the account is remembered, so the page keeps offering to forget it.
    await signOut().catch(() => store.put('account', { id: 'unknown', name: 'your Google account', thumb: null, ...store.account, on: false }));
    throw error;
  }
};

const recognise = async () => {
  await token();
  const { items: [channel] = [] } = allows('youtube.readonly') ? await call('channels', { part: 'snippet', mine: true }) : {};
  // Drive knows who this is even without a YouTube channel, and it is Drive that holds the library.
  const { user } = allows('drive.appdata') ? await google('drive/v3/about?fields=user(permissionId,displayName)').then((r) => (r.ok ? r.json() : Promise.reject(new Error('Google Drive is not answering right now. Sign in again in a minute.')))) : {};
  const id = user?.permissionId ?? channel?.id ?? 'unknown';
  access.owner = id;
  store.put('account', { on: true, id, name: channel?.snippet.title ?? user?.displayName ?? 'Your Google account', thumb: channel?.snippet.thumbnails?.default?.url ?? null });
};

/** Ends the access, here and at Google. What was copied stays. Throws when the sign-in could not be ended. */
export const signOut = async () => {
  const response = await fetch('/auth/signout', { method: 'POST' }).catch(() => null);
  if (!response?.ok) throw new Error('Could not sign out. Check your internet and try again.');
  access = null;
  store.put('account', null);
};

/** A request to Google as this person. A sign-in that just ran out is renewed once. */
export const google = async (path, init = {}, again = true) => {
  const response = await fetch(`https://www.googleapis.com/${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await token()}` } }).catch((error) => { if (error instanceof TypeError) offline(); throw error; });
  if (response.status !== 401) return response;
  access = null;
  return again ? google(path, init, false) : over();
};

const call = async (path, params, { method = 'GET', body } = {}) => {
  const response = await google(`youtube/v3/${path}?${new URLSearchParams(params)}`, { method, ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }) });
  if (response.status === 204) return null;
  if (response.ok) return response.json();
  const reason = (await response.json().catch(() => ({}))).error?.errors?.[0]?.reason;
  const spent = response.status === 429 || /quota|limit/i.test(reason);
  // [never]: asking again won't help
  throw Object.assign(new Error(spent ? 'Today’s limit for YouTube accounts is used up. Try again tomorrow.' : `YouTube did not let Baaja ${method === 'GET' ? 'read' : 'change'} that. Try again later.`), { never: !spent && [400, 403, 404].includes(response.status) });
};

const everything = async (path, params) => {
  const items = [];
  let pageToken;
  for (let page = 0; page < MAX_PAGES; page++) {
    const answer = await call(path, { ...params, maxResults: 50, ...(pageToken && { pageToken }) });
    items.push(...(answer.items ?? []));
    pageToken = answer.nextPageToken;
    if (!pageToken) break;
  }
  return items;
};

const seconds = (iso) => {
  const [, d, h, m, s] = iso?.match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/) ?? [];
  return ((Number(d) || 0) * 24 + (Number(h) || 0)) * 3600 + (Number(m) || 0) * 60 + (Number(s) || 0) || undefined;
};

export const toSong = (id, { title, thumbnails }, channel, channelId, duration) => ({
  type: 'song', id, title, artists: [{ name: channel.replace(TOPIC, ''), ...(channelId && { id: channelId }) }],
  thumb: thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, video: !TOPIC.test(channel), duration: seconds(duration),
});

export const readPlaylists = async () => (await everything('playlists', { part: 'snippet,contentDetails', mine: true }))
  .map((p) => ({ id: p.id, title: p.snippet.title, count: p.contentDetails.itemCount }));

/** What tells whether they liked or unliked something since the last look, for a fraction of what reading it all costs. */
export const peekLiked = async () => {
  const { items = [], pageInfo } = await call('videos', { part: 'id', myRating: 'like', maxResults: 50 });
  return `${pageInfo?.totalResults} ${items.map((v) => v.id).join()}`;
};

/** Which of these videos YouTube says they don't like now. One it says nothing about, like a deleted one, is left out. */
export const unliked = async (ids) => {
  const gone = [];
  for (let i = 0; i < ids.length; i += 50) {
    const { items = [] } = await call('videos/getRating', { id: ids.slice(i, i + 50).join() });
    gone.push(...items.filter((v) => v.rating === 'none' || v.rating === 'dislike').map((v) => v.videoId));
  }
  return gone;
};

/** The music among the videos they liked, latest first. [whole] is false when there was more than could be read. [all]: every video's id. */
export const readLiked = async () => {
  const liked = await everything('videos', { part: 'snippet,contentDetails', myRating: 'like' });
  return {
    songs: liked.filter(({ snippet: s }) => s.categoryId === MUSIC || TOPIC.test(s.channelTitle)).map((v) => toSong(v.id, v.snippet, v.snippet.channelTitle, v.snippet.channelId, v.contentDetails?.duration)),
    whole: liked.length < MOST,
    all: liked.map((v) => v.id),
  };
};

/** The channels they follow. */
export const readArtists = async () => (await everything('subscriptions', { part: 'snippet', mine: true, order: 'alphabetical' }))
  .map(({ snippet: s }) => ({ type: 'artist', id: s.resourceId.channelId, title: s.title.replace(TOPIC, ''), thumb: s.thumbnails?.medium?.url ?? null, sure: TOPIC.test(s.title) }));

/** The songs of one of their playlists, without private and deleted videos. */
export const readPlaylist = async (id) => (await everything('playlistItems', { part: 'snippet', playlistId: id }))
  .filter(({ snippet: s }) => s.videoOwnerChannelTitle)
  .map(({ snippet: s }) => ({ ...toSong(s.resourceId.videoId, s, s.videoOwnerChannelTitle, s.videoOwnerChannelId), ...(s.publishedAt && { at: Date.parse(s.publishedAt) }) }));

// ---------- Changes in their account ----------

export const rate = (id, liked) => call('videos/rate', { id, rating: liked ? 'like' : 'none' }, { method: 'POST' });

/** Puts a song in a playlist, or takes it out. Looks first, so it is never in there twice. */
export const setInPlaylist = async (playlistId, videoId, there) => {
  const { items = [] } = await call('playlistItems', { part: 'id', playlistId, videoId, maxResults: 50 });
  if (!there) for (const { id } of items) await call('playlistItems', { id }, { method: 'DELETE' });
  else if (!items.length) await call('playlistItems', { part: 'snippet' }, { method: 'POST', body: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } } });
};

export const renamePlaylist = async (id, title) => {
  const { items: [playlist] = [] } = await call('playlists', { part: 'snippet', id });
  if (!playlist || playlist.snippet.title === title) return;
  const { description, defaultLanguage } = playlist.snippet; // YouTube clears what is left out
  await call('playlists', { part: 'snippet' }, { method: 'PUT', body: { id, snippet: { title, description, ...(defaultLanguage && { defaultLanguage }) } } });
};
