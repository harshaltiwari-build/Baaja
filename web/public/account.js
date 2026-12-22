// The YouTube account page, and what Baaja does with people's data.
import { prepare, readAccount, readPlaylist, signedIn, signIn, signOut } from './google.js';
import { store } from './store.js';
import { refresh } from './nav.js';
import { button, empty, picture } from './kit.js';
import { h, icon, toast } from './ui.js';

const count = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? '' : 's'}`;
const HISTORY = () => h('p', { class: 'quiet note' }, 'Google doesn’t let any website read your watch history. ', h('a', { class: 'more', href: '/import' }, 'Bring it in from a file instead'), '.');

let found = null; // what the signed-in account has
const progress = h('p', { role: 'status', class: 'lead' }); // kept, so leaving the page and coming back still shows it

const inLibrary = (p) => store.playlists.some((mine) => mine.youtube === p.id);
const removed = (p) => store.copied[p.id] && !inLibrary(p);

/** Puts their playlists in the library as soon as they have signed in. */
const addPlaylists = async (account) => {
  const wanted = account.playlists.filter((p) => p.count && !removed(p)).reverse(); // new ones go on top, so the first comes last
  let songs = 0;
  let lists = 0;
  try {
    for (const [i, p] of wanted.entries()) {
      progress.textContent = `Adding “${p.title}” to your library (${i + 1} of ${wanted.length})…`;
      const isNew = !inLibrary(p);
      const list = await readPlaylist(p.id);
      if (found !== account) return;
      const added = store.copyPlaylist(p, list);
      songs += added;
      if (isNew && added) lists++;
    }
    progress.textContent = lists ? `Added ${count(lists, 'playlist')} to your library, with ${count(songs, 'song')}.`
      : songs ? `Added ${count(songs, 'new song')} to your playlists.`
        : wanted.length ? 'Your playlists are up to date.' : 'No playlists to add from this account.';
    if (songs) toast(progress.textContent);
  } catch (error) {
    if (found !== account) return;
    progress.textContent = `${error.message}${lists ? ` ${count(lists, 'playlist')} made it to your library.` : ''}`;
    toast(progress.textContent);
    if (!signedIn()) refresh();
  }
};

const copyOver = async (chosen, say) => {
  const have = new Set(store.liked.map((s) => s.id));
  const likes = chosen.liked ? found.liked.filter((s) => !have.has(s.id)) : [];
  if (likes.length) store.put('liked', [...likes.map((s) => ({ ...s, at: Date.now() })), ...store.liked]);
  let songs = 0;
  for (const p of chosen.playlists) {
    say(`Copying “${p.title}”…`);
    songs += store.copyPlaylist(p, await readPlaylist(p.id), true);
  }
  const followed = chosen.artists.filter((a) => !store.isFollowed(a.id));
  if (followed.length) store.put('artists', [...followed.map(({ sure, ...a }) => ({ ...a, at: Date.now() })), ...store.artists]);
  return [likes.length && count(likes.length, 'liked song'), songs && count(songs, 'playlist song'), followed.length && count(followed.length, 'artist')].filter(Boolean);
};

const chooser = () => {
  const chosen = { liked: found.liked.length > 0, playlists: new Set(), artists: new Set(found.artists.filter((a) => a.sure)) };
  const status = h('p', { role: 'status', class: 'note' });
  const tick = (label, text, checked, onchange, art) => h('label', { class: 'setting' }, h('span', { class: 'pair' }, art, h('span', { class: 'words' }, h('b', {}, label), text && h('span', {}, text))), h('input', { type: 'checkbox', role: 'switch', checked, onchange: (e) => onchange(e.target.checked) }));
  const flip = (set, item) => (on) => { on ? set.add(item) : set.delete(item); };
  const box = (title, rows) => rows.length > 0 && h('section', { class: 'settings' }, h('div', { class: 'head' }, h('h2', {}, title)), h('div', { class: 'box' }, rows));
  if (!found.liked.length && !found.artists.length && !found.playlists.some(removed)) return [];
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
    box('Liked songs', found.liked.length ? [tick('Liked songs', count(found.liked.length, 'song'), true, (on) => { chosen.liked = on; })] : []),
    box('Playlists you removed here', found.playlists.filter(removed).map((p) => tick(p.title, count(p.count, 'video'), false, flip(chosen.playlists, p)))),
    box('Channels you follow', found.artists.map((a) => tick(a.title, a.sure ? 'Artist' : 'Turn on if this is an artist', a.sure, flip(chosen.artists, a), picture(a)))),
    go, status,
  ];
};

export const accountPage = async () => {
  const title = h('h1', {}, 'Your YouTube account');
  const clientId = await prepare();
  if (!clientId) return [title, empty('Sign-in isn’t set up here yet', 'You can still bring in playlists from a link, and your history from a file.', h('a', { class: 'pill primary', href: '/import' }, 'Import'))];

  const who = store.account;
  if (!signedIn()) {
    found = null;
    const problem = h('div', { role: 'status' });
    const start = button(who ? 'Sign in again' : 'Sign in with Google', async () => {
      start.disabled = true;
      problem.replaceChildren();
      try {
        await signIn(clientId);
        refresh();
      } catch (error) {
        problem.replaceChildren(h('p', { class: 'problem' }, error.message));
        start.disabled = false;
      }
    }, { kind: 'primary large', glyph: 'person' });
    return [title,
      h('p', { class: 'lead' }, who ? `You were signed in as ${who.name}. Google’s permission lasts an hour, so sign in again to add anything new.` : 'Sign in and your playlists go straight to your library. You can copy your liked songs and artists too.'),
      start, problem,
      h('ul', { class: 'steps' }, h('li', {}, 'Baaja can only look. It can’t change, post or delete anything on YouTube.'), h('li', {}, 'You sign in on Google’s own page, so Baaja never sees your password.'), h('li', {}, 'Your songs are copied into this browser, not to a server. ', h('a', { href: '/privacy' }, 'Privacy'))),
      HISTORY(), who && button('Forget this account', () => { signOut(); refresh(); }, { kind: 'small' })];
  }
  if (!found) {
    found = await readAccount();
    progress.textContent = '';
    addPlaylists(found);
  }
  return [title,
    h('div', { class: 'head note' }, picture({ type: 'artist', title: who.name, thumb: who.thumb }, 'mini'), h('p', { class: 'lead' }, who.name), button('Sign out', () => { signOut(); found = null; toast('Signed out. What you copied stays in Baaja.'); refresh(); }, { kind: 'small' })),
    progress, ...chooser(), HISTORY()];
};

export const privacyPage = () => {
  const part = (heading, ...lines) => h('section', {}, h('h2', {}, heading), h('ul', { class: 'steps' }, lines.map((l) => h('li', {}, ...[l].flat()))));
  const out = (href, text) => h('a', { href, target: '_blank', rel: 'noopener' }, text);
  return [h('h1', {}, 'Privacy'), h('p', { class: 'lead' }, 'Baaja has no accounts, ads or tracking. What you like, play and save is kept in your own browser.'),
    part('Signing in with Google',
      'Signing in is optional. Baaja asks to view your YouTube account, and uses that only to show and copy your liked songs, playlists and followed channels.',
      'That goes straight from Google to your browser. Baaja’s server never receives it, and it isn’t shared or sold.',
      ['The permission lasts up to an hour and is never saved. Sign out to end it sooner, or remove it any time in ', out('https://myaccount.google.com/connections', 'your Google account'), '.'],
      'To delete what was copied, remove the songs and playlists in Baaja, or clear this site’s data in your browser.'),
    part('What leaves your browser',
      'Searches and page requests go through Baaja’s server to YouTube Music. The server counts requests per internet address for a minute to stop misuse.',
      ['Music plays in YouTube’s own player, under the ', out('https://www.youtube.com/t/terms', 'YouTube Terms of Service'), ' and ', out('https://policies.google.com/privacy', 'Google Privacy Policy'), '.'],
      'Lyrics are looked up at LRCLIB by song and artist name. Skipping non-music parts, if you turn it on, asks SponsorBlock.',
      '“What’s this song?” sends a sound fingerprint to Shazam, never the recording.',
      'In a Listen Together room, your chosen name and the songs are shared with the people in it. Rooms are deleted when they close.',
      'The site’s font comes from Google Fonts, and the company hosting the site may keep its own visitor logs.')];
};
