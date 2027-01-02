// The Google account page, and what Baaja does with people's data.
import { arrive, readArtists, readLiked, readPlaylist, readPlaylists, signedIn, signOut } from './google.js';
import { combine, onSync, removed, sync, syncNow } from './sync.js';
import { api } from './player.js';
import { store } from './store.js';
import { refresh } from './nav.js';
import { button, empty, picture } from './kit.js';
import { h, icon, toast } from './ui.js';

const count = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const HISTORY = () => h('p', { class: 'quiet note' }, 'Google doesn’t let any website read your watch history. ', h('a', { class: 'more', href: '/import' }, 'Bring it in from a file instead'), '.');
const WHY = {
  refused: 'Google didn’t give Baaja permission, so nothing was copied. To sync, choose your account and allow what Google asks.',
  expired: 'That took too long or started in another window. Try again.',
  failed: 'Google couldn’t finish the sign-in. Try again in a minute.',
};

let found = null; // what else the signed-in account has

const status = h('div', { role: 'status', class: 'box sync' });
const drawStatus = () => {
  const line = (glyph, text) => text && h('p', {}, icon(glyph), text);
  status.replaceChildren(...(sync.other
    ? [h('p', {}, 'This browser has the library of another account. Combine it with this one?'), button('Combine', combine, { kind: 'small' })]
    : [line('heart', sync.library || 'Syncing your library…'), line('list', sync.playlists || 'Looking for your liked songs and playlists…'), line('upload', sync.changes), sync.ask && h('a', { class: 'pill small', href: '/auth/google' }, 'Sign in again'), button(sync.busy ? 'Syncing…' : 'Sync now', () => syncNow(true), { kind: 'small', disabled: sync.busy })].filter(Boolean)));
};
onSync(drawStatus);

const copyOver = async (chosen, say) => {
  const have = new Set(store.liked.map((s) => s.id));
  const likes = chosen.liked ? found.liked.filter((s) => !have.has(s.id)) : [];
  if (likes.length) store.put('liked', [...likes.map((s) => ({ ...s, at: Date.now() })), ...store.liked]);
  let songs = 0;
  for (const p of chosen.playlists) {
    say(`Copying “${p.title}”…`);
    songs += store.copyPlaylist(p, await readPlaylist(p.id), { again: true, whole: false });
  }
  const followed = chosen.artists.filter((a) => !store.isFollowed(a.id));
  if (followed.length) store.put('artists', [...followed.map(({ sure, ...a }) => ({ ...a, at: Date.now() })), ...store.artists]);
  return [likes.length && count(likes.length, 'liked song'), songs && count(songs, 'playlist song'), followed.length && count(followed.length, 'artist')].filter(Boolean);
};

const chooser = () => {
  const unliked = found.liked.filter((s) => store.copied.liked?.includes(s.id) && !store.isLiked(s.id));
  const chosen = { liked: false, playlists: new Set(), artists: new Set(found.artists.filter((a) => a.sure)) };
  const status = h('p', { role: 'status', class: 'note' });
  const tick = (label, text, checked, onchange, art) => h('label', { class: 'setting' }, h('span', { class: 'pair' }, art, h('span', { class: 'words' }, h('b', {}, label), text && h('span', {}, text))), h('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onchange(e.target.checked) }));
  const flip = (set, item) => (on) => { on ? set.add(item) : set.delete(item); };
  const box = (title, rows) => rows.length > 0 && h('section', { class: 'settings' }, h('div', { class: 'head' }, h('h2', {}, title)), h('div', { class: 'box' }, rows));
  if (!unliked.length && !found.artists.length && !found.playlists.some(removed)) return [];
  const go = button('Copy to Baaja', async () => {
    go.disabled = true;
    try {
      const added = await copyOver({ liked: chosen.liked, playlists: [...chosen.playlists], artists: [...chosen.artists] }, (text) => { status.textContent = text; });
      status.textContent = added.length ? `Added ${added.join(', ')}.` : 'Everything you picked is already here.';
      toast(status.textContent);
    } catch (error) {
      status.textContent = error.message;
      if (!signedIn()) { toast(error.message); refresh(); }
    }
    go.disabled = false;
  }, { kind: 'primary large', glyph: 'download' });
  return [
    box('Liked songs you removed here', unliked.length ? [tick('Add them back', count(unliked.length, 'song'), false, (on) => { chosen.liked = on; })] : []),
    box('Playlists you removed here', found.playlists.filter(removed).map((p) => tick(p.title, count(p.count, 'video'), false, flip(chosen.playlists, p)))),
    box('Channels you follow', found.artists.map((a) => tick(a.title, a.sure ? 'Artist' : 'Turn on if this is an artist', a.sure, flip(chosen.artists, a), picture(a)))),
    go, status,
  ];
};

export const accountPage = async () => {
  const title = h('h1', {}, 'Your Google account');
  const { google } = await api('config');
  if (!google) return [title, empty('Sign-in isn’t set up here yet', 'You can still bring in playlists from a link, and your history from a file.', h('a', { class: 'pill primary', href: '/import' }, 'Import'))];

  const result = new URLSearchParams(location.search).get('signin');
  let problem = WHY[result];
  if (result) history.replaceState(null, '', '/account');
  if (result === 'ok') {
    found = null;
    await arrive().then(() => { syncNow(true); }, (error) => { problem = !error.ended ? error.message : 'Your browser didn’t keep the sign-in. Allow cookies for this site and try again.'; });
  }

  const who = store.account;
  if (!signedIn()) {
    found = null;
    return [title,
      h('p', { class: 'lead' }, who && who.on === undefined ? 'Baaja was updated. Sign in once more to turn on sync. Everything here is still safe.' : who ? `Google ended the sign-in for ${who.name}. Sign in again to keep syncing. Everything here is still safe.` : 'Sign in once, and your YouTube likes and playlists come in by themselves. Your library stays the same on every device you sign in on, and in the Baaja phone app.'),
      h('a', { class: 'pill primary large', href: '/auth/google' }, icon('person'), who ? 'Sign in again' : 'Sign in with Google'),
      problem && h('p', { class: 'problem', role: 'status' }, problem),
      h('ul', { class: 'steps' }, h('li', {}, 'Songs you like and playlists you change here change on YouTube too, if you allow it. Baaja never deletes your playlists or posts anything there.'), h('li', {}, 'You sign in on Google’s own page, so Baaja never sees your password.'), h('li', {}, 'Your library is saved in Baaja’s own hidden folder in your Google Drive. Baaja can’t see your other files. ', h('a', { href: '/privacy' }, 'Privacy'))),
      HISTORY(), who && button('Forget this account', async () => { try { await signOut(); } catch (error) { return toast(error.message); } refresh(); }, { kind: 'small' })];
  }
  drawStatus();
  const more = h('div', {}, h('p', { class: 'quiet note' }, 'Looking at the artists you follow…'));
  const showMore = async () => {
    try {
      if (!found) {
        const [{ songs: liked }, artists, playlists] = await Promise.all([readLiked(), readArtists(), readPlaylists()]);
        found = { liked, artists, playlists };
      }
      more.replaceChildren(...chooser().flat().filter(Boolean));
    } catch (error) {
      if (!signedIn()) return refresh();
      more.replaceChildren(h('p', { class: 'problem' }, error.message));
    }
  };
  showMore();
  return [title,
    h('div', { class: 'head note' }, picture({ type: 'artist', title: who.name, thumb: who.thumb }, 'mini'), h('p', { class: 'lead' }, who.name), button('Sign out', async () => { try { await signOut(); } catch (error) { return toast(error.message); } found = null; toast('Signed out. Everything stays in this browser.'); refresh(); }, { kind: 'small' })),
    problem && h('p', { class: 'problem' }, problem), status, more, HISTORY()];
};

export const privacyPage = () => {
  const part = (heading, ...lines) => h('section', {}, h('h2', {}, heading), h('ul', { class: 'steps' }, lines.map((l) => h('li', {}, ...[l].flat()))));
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [h('h1', {}, 'Privacy'), h('p', { class: 'lead' }, 'Baaja has no ads or tracking. What you like, play and save is kept in your own browser, and in your own Google Drive if you sign in.'),
    part('Signing in with Google',
      'Signing in is optional. Baaja asks to view your YouTube account, and uses that only to show and copy your playlists, liked songs and followed channels.',
      'It also asks to manage your YouTube account. It uses that only when you like or unlike a song, or rename a playlist or change its songs, to do the same on YouTube. You can say no to this and still sign in.',
      'It also asks for its own hidden folder in your Google Drive. Your likes, playlists, history and settings are saved there, so your devices stay the same. The Baaja phone app uses the same folder when you connect it there. Baaja can’t see your other files.',
      'All of that goes straight between Google and your browser. Baaja’s server never receives it, and it isn’t shared or sold.',
      'To keep you signed in, your browser holds an encrypted cookie. Baaja’s server uses it only to ask Google for new access, and doesn’t store it. The phone app keeps the same kind of encrypted sign-in on your phone.',
      ['Sign out to end the access, or remove it any time in ', out('https://myaccount.google.com/connections', 'your Google account'), '.'],
      ['To delete the saved library, open ', out('https://drive.google.com/drive/settings', 'Google Drive’s settings'), ', choose Manage apps, and delete Baaja’s hidden app data. To delete the copy here, clear this site’s data in your browser.']),
    part('What leaves your browser',
      'Searches and page requests go through Baaja’s server to YouTube Music. The server counts requests per internet address for a minute to stop misuse.',
      ['Music plays in YouTube’s own player, under the ', out('https://www.youtube.com/t/terms', 'YouTube Terms of Service'), ' and ', out('https://policies.google.com/privacy', 'Google Privacy Policy'), '.'],
      'Lyrics are looked up at LRCLIB by song and artist name. Skipping non-music parts, if you turn it on, asks SponsorBlock.',
      '“What’s this song?” sends a sound fingerprint to Shazam, never the recording.',
      'In a Listen Together room, your chosen name and the songs are shared with the people in it. Rooms are deleted when they close.',
      'The site’s font comes from Google Fonts, and the company hosting the site may keep its own visitor logs.')];
};
