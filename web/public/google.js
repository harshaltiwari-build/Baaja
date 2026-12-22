// Signing in with Google, to copy a person's liked songs, playlists and artists from YouTube.
// The access Google gives lasts an hour, stays in this page's memory and only ever goes to Google.
import { api } from './player.js';
import { store } from './store.js';

const SCOPE = 'https://www.googleapis.com/auth/youtube.readonly';
const TOPIC = / - Topic$/;
const MUSIC = '10'; // YouTube's category for music
const MAX_PAGES = 40;

let token = null;
let setup = null;

const loadScript = () => new Promise((resolve, reject) => {
  if (window.google?.accounts?.oauth2) return resolve();
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => resolve();
  script.onerror = () => { script.remove(); reject(new Error('Google’s sign-in could not load. Check your connection or ad blocker.')); };
  document.head.append(script);
});

/** Gets sign-in ready, so the click can open Google's window at once. False when this site has no Google setup. */
export const prepare = () => {
  setup ??= api('config').then(async ({ google }) => { if (google) await loadScript(); return google; }).catch((error) => { setup = null; throw error; });
  return setup;
};
export const signedIn = () => Boolean(token);

export const signIn = async (clientId) => {
  const answer = await new Promise((resolve, reject) => {
    window.google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: resolve,
      error_callback: ({ type }) => reject(new Error(type === 'popup_failed_to_open' ? 'Your browser blocked Google’s window. Allow pop-ups for this site and try again.' : 'Sign-in was closed before it finished.')),
    }).requestAccessToken();
  });
  if (answer.error || !window.google.accounts.oauth2.hasGrantedAllScopes(answer, SCOPE)) throw new Error('Baaja needs permission to see your YouTube account. Nothing was copied.');
  token = answer.access_token;
  const { items: [channel] = [] } = await call('channels', { part: 'snippet', mine: true });
  store.put('account', { name: channel?.snippet.title ?? 'Your YouTube account', thumb: channel?.snippet.thumbnails?.default?.url ?? null });
};

/** Ends the access, here and at Google. What was copied stays. */
export const signOut = () => {
  if (token) window.google?.accounts.oauth2.revoke(token, () => {});
  token = null;
  store.put('account', null);
};

const call = async (path, params) => {
  const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } })
    .catch(() => { throw new Error('No connection. Check your internet and try again.'); });
  if (response.ok) return response.json();
  const reason = (await response.json().catch(() => ({}))).error?.errors?.[0]?.reason;
  if (response.status === 401) {
    token = null;
    throw new Error('Your sign-in has ended. Sign in again.');
  }
  throw new Error(/quota|limit/i.test(reason) ? 'Today’s limit for reading YouTube accounts is used up. Try again tomorrow.' : 'YouTube did not let Baaja read that. Try again later.');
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

/** What the account has, before anything is copied. */
export const readAccount = async () => {
  const [liked, playlists, channels] = await Promise.all([
    everything('videos', { part: 'snippet,contentDetails', myRating: 'like' }),
    everything('playlists', { part: 'snippet,contentDetails', mine: true }),
    everything('subscriptions', { part: 'snippet', mine: true, order: 'alphabetical' }),
  ]);
  return {
    liked: liked.filter((v) => v.snippet.categoryId === MUSIC).map((v) => toSong(v.id, v.snippet, v.snippet.channelTitle, v.snippet.channelId, v.contentDetails?.duration)),
    playlists: playlists.map((p) => ({ id: p.id, title: p.snippet.title, count: p.contentDetails.itemCount })),
    artists: channels.map(({ snippet: s }) => ({ type: 'artist', id: s.resourceId.channelId, title: s.title.replace(TOPIC, ''), thumb: s.thumbnails?.medium?.url ?? null, sure: TOPIC.test(s.title) })),
  };
};

/** The songs of one of their playlists, without private and deleted videos. */
export const readPlaylist = async (id) => (await everything('playlistItems', { part: 'snippet', playlistId: id }))
  .filter(({ snippet: s }) => s.videoOwnerChannelTitle)
  .map(({ snippet: s }) => toSong(s.resourceId.videoId, s, s.videoOwnerChannelTitle, s.videoOwnerChannelId));
