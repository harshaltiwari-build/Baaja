// Boots the site: addresses, navigation, search box, theme, keyboard.
import { api, player } from './player.js';
import { onStore, store } from './store.js';
import { accountPage, privacyPage } from './account.js';
import { startSync } from './sync.js';
import { antakshariPage } from './antakshari.js';
import { empty, like, markCurrent, newPlaylist, picture } from './kit.js';
import { historyPage, importPage, libraryPage, likedPage, playlistPage, recapPage, statsPage, topPage } from './library.js';
import { heardPage, listenPage } from './listen.js';
import { browsePath, go, onShow, refresh } from './nav.js';
import { drawLike, leaveFull, onSong, startNowPlaying, toggleFull } from './nowplaying.js';
import { browsePage, explorePage, homePage, moodsPage, searchPage, songPage, welcomePage } from './pages.js';
import { settingsPage } from './settings.js';
import { resumeRoom, togetherPage } from './together.js';
import { closeMenu, h, icon, toast } from './ui.js';

const $ = (id) => document.getElementById(id);
const main = $('main');
const RELEASES = 'https://github.com/harshaltiwari-build/Baaja/releases/latest';

const loading = () => h('div', { class: 'loading', role: 'status', 'aria-label': 'Loading' }, Array.from({ length: 8 }, () => h('i')));

// ---------- Install ----------

let installPrompt = null;
const installed = () => matchMedia('(display-mode: standalone)').matches;

const steps = (title, lines) => h('div', { class: 'box' }, h('h2', {}, title), h('ol', {}, lines.map((l) => h('li', {}, l))));

const installPage = () => {
  if (installed()) return [h('h1', {}, 'Baaja is installed'), h('p', { class: 'lead' }, 'You’re using the app now. Find it in Launchpad on a Mac, or the Start menu on Windows.')];
  return [
    h('h1', {}, 'Get the Baaja app'),
    h('p', { class: 'lead' }, 'It opens in its own window with its own icon, on Mac and Windows. Nothing to download.'),
    installPrompt && h('button', { type: 'button', class: 'pill primary large', onclick: async () => {
      const prompt = installPrompt;
      installPrompt = null;
      await prompt.prompt();
      show();
    } }, icon('install'), 'Install Baaja'),
    h('div', { class: 'boxes' },
      steps('Chrome (Mac or Windows)', ['Click the install icon at the right end of the address bar.', 'Click Install.']),
      steps('Edge (Windows)', ['Click the app icon at the right end of the address bar.', 'Click Install, then choose to pin it to the taskbar.']),
      steps('Safari (Mac)', ['Open the File menu.', 'Click Add to Dock, then Add.'])),
    h('div', { class: 'box phone' }, icon('phone'), h('p', {}, 'On an Android phone, use the ', h('a', { href: RELEASES, target: '_blank', rel: 'noopener' }, 'Baaja Android app'), ' instead.')),
  ];
};

// ---------- Routing ----------

const PAGES = {
  '': ['Home', homePage],
  explore: ['Explore', explorePage],
  moods: ['Moods and genres', moodsPage],
  search: ['Search', (_, query) => searchPage(query)],
  library: ['Library', (_, query) => libraryPage(query)],
  liked: ['Liked songs', likedPage],
  top: ['My Top 50', topPage],
  history: ['History', historyPage],
  stats: ['Statistics', (_, query) => statsPage(query)],
  recap: ['Recap', (_, query) => recapPage(query)],
  import: ['Import', importPage],
  antakshari: ['Antakshari', antakshariPage],
  together: ['Listen Together', (_, query) => togetherPage(query)],
  listen: ['What’s this song?', listenPage],
  recognized: ['Identified songs', heardPage],
  welcome: ['Your taste', welcomePage],
  settings: ['Settings', settingsPage],
  install: ['Install', installPage],
  account: ['Your Google account', accountPage],
  privacy: ['Privacy', privacyPage],
};
const WITH_ID = { browse: browsePage, song: songPage, playlist: playlistPage };

const decoded = (part) => { try { return decodeURIComponent(part); } catch { return part; } };

const route = () => {
  const { pathname, searchParams } = new URL(location.href);
  const [, page, id] = pathname.split('/');
  if (id && Object.hasOwn(WITH_ID, page)) return ['', () => WITH_ID[page](decoded(id), searchParams)];
  if (!id && Object.hasOwn(PAGES, page)) return [PAGES[page][0], () => PAGES[page][1](null, searchParams)];
  return ['Not found', () => [empty('Page not found', 'That address doesn’t lead anywhere.', h('a', { class: 'pill primary', href: '/' }, 'Go home'))]];
};

let visit = 0;
let pageTitle = 'Home';

const show = async ({ keepScroll = false } = {}) => {
  const mine = ++visit;
  const [title, render] = route();
  const top = main.scrollTop;
  closeMenu();
  drawNav();
  const slow = setTimeout(() => mine === visit && !keepScroll && main.replaceChildren(loading()), 120);
  let content;
  try {
    content = await render();
  } catch (error) {
    if (!(error instanceof TypeError) || navigator.onLine) console.error(error);
    content = [empty(navigator.onLine ? 'That didn’t load' : 'You’re offline', navigator.onLine ? error.message : 'Baaja needs the internet to find and play music.',
      h('button', { type: 'button', class: 'pill primary', onclick: () => show() }, 'Try again'))];
  }
  clearTimeout(slow);
  if (mine !== visit) return;
  main.replaceChildren(...content.flat().filter(Boolean));
  if (!main.querySelector('h1')) main.querySelector('h2')?.setAttribute('aria-level', '1');
  main.scrollTop = keepScroll ? top : 0;
  pageTitle = title || main.querySelector('h1, h2')?.textContent || 'Baaja';
  drawTitle();
  markCurrent();
  // The clicked link may be gone by now, so the keyboard continues from the new page.
  if (!keepScroll && mine > 1 && document.activeElement === document.body) main.focus({ preventScroll: true });
};
onShow(show);

document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="/"]:not([href^="/auth/"])');
  if (!link || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  leaveFull();
  go(link.getAttribute('href'));
});
addEventListener('popstate', () => { $('dialog').close(); show(); });

const drawTitle = () => {
  const song = player.song;
  document.title = song && player.playing ? `${song.title} • ${song.artists?.[0]?.name ?? 'Baaja'}` : `${pageTitle} • Baaja`;
};

const LINKS = [['/', 'Home', 'home', 'phone-only'], ['/explore', 'Explore', 'explore'], ['/together', 'Together', 'people'], ['/library', 'Library', 'library', 'phone-only'], ['/antakshari', 'Antakshari', 'game', 'minor'], ['/stats', 'Statistics', 'chart', 'minor']];
$('nav').replaceChildren(...LINKS.map(([href, label, glyph, kind]) => h('a', { href, title: label, class: kind }, icon(glyph), h('span', {}, label))));

const drawNav = () => {
  $('install').hidden = installed();
  for (const a of document.querySelectorAll('.side a, .corner a, #home')) {
    if (a.getAttribute('href') === location.pathname) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
};

// ---------- Your library, beside every page ----------

const KINDS = { playlist: 'Playlist', album: 'Album', artist: 'Artist', podcast: 'Podcast' };
let kind = null;

const drawLibrary = () => {
  const line = (href, art, title, text) => h('li', {}, h('a', { href, title }, art, h('span', { class: 'words' }, h('b', {}, title), h('span', {}, text))));
  const songs = (n) => `${n} song${n === 1 ? '' : 's'}`;
  const things = [
    ...store.playlists.map((p) => ({ type: 'playlist', at: p.at, href: `/playlist/${p.id}`, title: p.name, text: `Playlist • ${songs(p.songs.length)}`, art: p.songs[0]?.thumb ? picture(p.songs[0]) : h('span', { class: 'art tile mint' }, icon('list')) })),
    ...[...store.saved, ...store.artists].map((i) => ({ type: i.type, at: i.at, href: browsePath(i.id), title: i.title, text: KINDS[i.type] ?? '', art: picture(i) })),
  ].filter((t) => !kind || t.type === kind).sort((x, y) => (y.at ?? 0) - (x.at ?? 0)).slice(0, 200);
  $('mine').replaceChildren(
    h('div', { class: 'head' }, h('a', { href: '/library', title: 'Your library' }, icon('library'), h('h2', {}, 'Your library')),
      h('a', { class: 'plain', href: '/history', 'aria-label': 'History', title: 'History' }, icon('clock')),
      h('button', { type: 'button', class: 'plain', 'aria-label': 'New playlist', title: 'New playlist', onclick: () => newPlaylist() }, icon('plus'))),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, [['playlist', 'Playlists'], ['artist', 'Artists'], ['album', 'Albums']].map(([value, label]) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(kind === value), onclick: (e) => {
        const at = [...e.currentTarget.parentElement.children].indexOf(e.currentTarget);
        kind = kind === value ? null : value;
        drawLibrary();
        $('mine').querySelectorAll('.chip')[at].focus();
      } }, label))),
    h('ul', {}, (!kind || kind === 'playlist') && line('/liked', h('span', { class: 'art tile pink' }, icon('heart', true)), 'Liked songs', `Playlist • ${songs(store.liked.length)}`), things.map((t) => line(t.href, t.art, t.title, t.text)),
      !things.length && h('li', { class: 'quiet' }, kind === 'artist' ? 'Follow an artist to see them here.' : kind === 'album' ? 'Save an album to see it here.' : 'Press + to make your first playlist.')));
  drawNav();
};

// ---------- Search box ----------

const box = $('q');
const list = $('suggest');
let typing;
let asked = 0;
let picked = -1;

const hideSuggestions = () => {
  asked++;
  clearTimeout(typing);
  list.hidden = true;
  picked = -1;
  box.setAttribute('aria-expanded', 'false');
  box.removeAttribute('aria-activedescendant');
};

const runSearch = (q) => {
  if (!q.trim()) return;
  hideSuggestions();
  leaveFull();
  box.blur(); // so Space and the arrow keys control the music again
  go(`/search?${new URLSearchParams({ q: q.trim() })}`);
};

box.addEventListener('input', () => {
  clearTimeout(typing);
  const q = box.value.trim();
  if (!q) return hideSuggestions();
  const mine = ++asked;
  typing = setTimeout(async () => {
    const { suggestions = [] } = await api('suggest', { q }).catch(() => ({}));
    if (mine !== asked || document.activeElement !== box) return;
    picked = -1;
    list.replaceChildren(...suggestions.map((s, i) => h('li', { role: 'option', id: `s${i}`, 'aria-selected': 'false', onpointerdown: (e) => { e.preventDefault(); box.value = s; runSearch(s); } }, s)));
    list.hidden = !suggestions.length;
    box.setAttribute('aria-expanded', String(!list.hidden));
  }, 180);
});
box.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return hideSuggestions();
  if (list.hidden || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
  e.preventDefault();
  const all = [...list.children];
  picked = (picked + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length;
  all.forEach((li, i) => li.setAttribute('aria-selected', String(i === picked)));
  box.value = all[picked].textContent;
  box.setAttribute('aria-activedescendant', `s${picked}`);
});
box.addEventListener('blur', hideSuggestions);
$('search').addEventListener('submit', (e) => { e.preventDefault(); runSearch(box.value); });

$('mic').append(icon('mic'));
$('home').append(icon('home'));
$('gear').append(icon('tune'));
const drawAccount = () => {
  const who = store.account;
  $('account').replaceChildren(who ? picture({ type: 'artist', title: who.name, thumb: who.thumb }) : icon('person'));
  $('account').title = who ? who.name : 'Sign in with Google';
  $('account').setAttribute('aria-label', who ? `Google account: ${who.name}` : 'Sign in with Google');
};
api('config').then(({ google }) => { $('account').hidden = !google; }, () => {});
drawAccount();
$('install').append(icon('install'), 'Install app');

// ---------- Theme, keyboard, changes ----------

const dark = matchMedia('(prefers-color-scheme: dark)');
const drawTheme = () => {
  const { theme: chosen, black, wavy } = store.settings;
  const theme = chosen ?? (dark.matches ? 'dark' : 'light');
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.toggleAttribute('data-black', theme === 'dark' && black);
  root.toggleAttribute('data-wavy', wavy);
  $('theme').replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon'));
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = theme === 'dark' ? (black ? '#000000' : '#121016') : '#FFFFFF';
};
dark.addEventListener('change', drawTheme);
addEventListener('baaja-theme', drawTheme);
$('theme').addEventListener('click', () => { store.set({ theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark' }); drawTheme(); });

document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || !(e.target instanceof Element)) return;
  const typingHere = e.target.closest('input:not([type="checkbox"]), select, textarea, [role="menu"]');
  if (e.key === '/' && !typingHere) {
    e.preventDefault();
    leaveFull();
    box.focus();
    return box.select();
  }
  if (typingHere) return;
  const onControl = e.target.closest('button, a, summary, input');
  const step = store.settings.seekStep;
  const actions = {
    ' ': !onControl && (() => player.toggle()),
    ArrowRight: () => player.seek(player.position + step),
    ArrowLeft: () => player.seek(player.position - step),
    n: () => player.next(),
    p: () => player.previous(),
    m: () => player.toggleMute(),
    l: () => player.song && like(player.song),
    f: toggleFull,
    Escape: leaveFull,
  };
  const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!action) return;
  e.preventDefault();
  action();
});

const LISTS = /^\/(library|liked|playlist\/)/;
let warned = false;
onStore((what) => {
  if (what === 'liked') {
    for (const b of document.querySelectorAll('[data-like]')) {
      const liked = store.isLiked(b.dataset.like);
      b.classList.toggle('on', liked);
      b.setAttribute('aria-pressed', String(liked));
      b.replaceChildren(icon('heart', liked));
    }
    drawLike();
  }
  if (what === 'account') drawAccount();
  if (['liked', 'playlists', 'saved', 'artists'].includes(what)) drawLibrary();
  if (what === 'full' && !warned) {
    warned = true;
    toast('This browser’s storage is full. New changes won’t be kept.');
  }
  if (['liked', 'playlists', 'saved', 'artists', 'episodes'].includes(what) && LISTS.test(location.pathname)) refresh();
});

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e;
  if (location.pathname === '/install') show();
});
addEventListener('appinstalled', () => { installPrompt = null; toast('Baaja is installed'); drawNav(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

onSong(drawTitle);
drawTheme();
startSync();
startNowPlaying();
player.start();
drawLibrary();
show();
resumeRoom();
