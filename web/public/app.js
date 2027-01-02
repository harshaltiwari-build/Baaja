// Boots the site: addresses, navigation, search box, theme, keyboard.
import { api, player } from './player.js';
import { onStore, store } from './store.js';
import { accountPage, privacyPage } from './account.js';
import { startSync } from './sync.js';
import { antakshariPage } from './antakshari.js';
import { canAsk, iconPath, iconPicker, install, installed } from './install.js';
import { drawRows, empty, like, markCurrent, picture } from './kit.js';
import { historyPage, importPage, libraryPage, likedPage, recapPage, statsPage, topPage } from './library.js';
import { heardPage, listenPage } from './listen.js';
import { drawLibrary, drawSide, markPage } from './mine.js';
import { toggleMini } from './mini.js';
import { go, onShow, refresh } from './nav.js';
import { drawLike, leaveFull, onSong, sheetBack, startNowPlaying, toggleFull, togglePanel } from './nowplaying.js';
import { browsePage, explorePage, homePage, moodsPage, newPage, podcastsPage, releasesPage, searchPage, songPage, welcomePage } from './pages.js';
import { playlistPage, sharedPage } from './playlists.js';
import { settingsPage } from './settings.js';
import { resumeRoom, togetherPage } from './together.js';
import { signedIn, signOut } from './google.js';
import { showShortcuts } from './shortcuts.js';
import { closeMenu, h, icon, openMenu, phone, setIcon, toast } from './ui.js';

const $ = (id) => document.getElementById(id);
const main = $('main');
const RELEASES = 'https://github.com/harshaltiwari-build/Baaja/releases/latest';

const loading = () => h('div', { class: 'loading', role: 'status', 'aria-label': 'Loading' }, h('p', { hidden: true }, 'Waking Baaja up. The first open after a break can take a minute.'), Array.from({ length: 8 }, () => h('i')));
const SLOW = 4000; // when a wait needs explaining

// ---------- Install ----------

const HOW = {
  chrome: ['Chrome', ['Open the ⋮ menu at the top right.', 'Click Cast, save and share, then Install page as app.', 'Click Install.']],
  edge: ['Edge', ['Open the ⋯ menu at the top right.', 'Click More tools, then Apps, then Install this site as an app.', 'Click Install.']],
  safari: ['Safari on Mac', ['Open the File menu.', 'Click Add to Dock, then Add.']],
  iphone: ['iPhone and iPad', ['Tap the Share button.', 'Tap Add to Home Screen, then Add.']],
  android: ['Android', ['Open the ⋮ menu at the top right.', 'Tap Add to Home screen, then Install.']],
};
const browser = () => {
  const { userAgent: ua, maxTouchPoints: touch } = navigator;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  if (/Edg\//.test(ua)) return 'edge';
  return /Chrome\//.test(ua) ? 'chrome' : /Safari\//.test(ua) ? 'safari' : null;
};
const steps = ([title, lines]) => h('div', { class: 'box' }, h('h3', {}, title), h('ol', {}, lines.map((l) => h('li', {}, l))));

const installPage = () => {
  const mine = browser();
  const done = installed();
  const others = Object.keys(HOW).filter((key) => key !== mine).map((key) => steps(HOW[key]));
  const point = (glyph, title, text) => h('li', {}, icon(glyph), h('span', {}, h('b', {}, title), text));
  return [
    h('section', { class: 'get' },
      h('img', { src: iconPath(), alt: '', width: 148, height: 148, data: { appIcon: '' } }),
      h('div', {},
        h('h1', {}, done ? 'Baaja is installed' : 'Get the Baaja app'),
        h('p', { class: 'lead' }, done ? `You’re using the app now. ${phone.matches ? 'Its icon is with your other apps.' : 'Find it in Launchpad on a Mac, or the Start menu on Windows.'}` : 'Your music in its own window, with its own icon.'),
        !done && canAsk() && h('button', { type: 'button', class: 'pill primary large', onclick: install }, icon('install'), 'Install Baaja'))),
    h('ul', { class: 'points' },
      point('spark', 'Opens right away', 'It starts from your device, even when the internet is slow.'),
      point('download', 'Nothing to download', 'It’s ready in seconds and updates itself.'),
      point('heart', 'Keeps your music', 'Your likes and playlists are the same as here.')),
    h('section', {}, h('h2', {}, 'Pick your icon'), iconPicker()),
    !done && mine && h('section', {}, h('h2', {}, canAsk() ? 'Or do it from the menu' : 'How to install'), h('div', { class: 'boxes' }, steps(HOW[mine]))),
    !done && h('details', { class: 'more-ways', open: !mine }, h('summary', {}, mine ? 'Other browsers and devices' : 'Choose your browser'), h('div', { class: 'boxes' }, others)),
    mine === 'iphone' && h('div', { class: 'box phone' }, icon('phone'), h('p', {}, 'iPhones and iPads pause the music when you leave Baaja or lock the screen. If you’re back within ten minutes, it carries on. If it doesn’t, tap play.')),
    mine !== 'iphone' && h('div', { class: 'box phone' }, icon('phone'), h('p', {}, 'On an Android phone, the ', h('a', { href: RELEASES, target: '_blank', rel: 'noopener' }, 'Baaja Android app'), ' can also download songs.')),
  ];
};

// ---------- Routing ----------

const PAGES = {
  '': ['Home', homePage],
  explore: ['Explore', explorePage],
  moods: ['Moods and genres', moodsPage],
  podcasts: ['Podcasts', podcastsPage],
  new: ['New for you', newPage],
  releases: ['New releases', releasesPage],
  shared: ['', sharedPage],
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
let back = false;
let entered;
// A new page slides in from the side it lies on, and the first things in its lists follow one after another.
const enter = () => {
  clearTimeout(entered);
  main.classList.remove('enter');
  main.style.setProperty('--from', back ? '-22px' : '22px');
  back = false;
  void main.offsetWidth; // starts it again
  main.classList.add('enter');
  entered = setTimeout(() => main.classList.remove('enter'), 800);
};
let pageTitle = 'Home';

// What the top bar holds at phone width: the logo, a title, the search box, or a way back.
const BARS = { '/': 'home', '/explore': 'explore', '/search': 'search', '/library': 'tab', '/together': 'tab' };
const drawBar = (title) => {
  const { pathname, searchParams } = new URL(location.href);
  document.body.dataset.bar = pathname === '/search' && !searchParams.get('q') ? 'explore' : BARS[pathname] ?? 'inner';
  document.body.classList.remove('finding');
  $('title').textContent = pathname === '/together' ? 'Together' : title;
};
const drawPast = () => document.body.classList.toggle('past', main.scrollTop > (main.querySelector('.hero h1')?.offsetTop ?? -1) + 20);
main.addEventListener('scroll', drawPast, { passive: true });

const show = async ({ keepScroll = false, moved = false } = {}) => {
  const mine = ++visit;
  const [title, render] = route();
  if (moved) leaveFull();
  if (!keepScroll) drawBar(title);
  const top = main.scrollTop;
  closeMenu();
  drawNav();
  const opened = location.pathname.match(/^\/(?:playlist|browse)\/(.+)$/)?.[1];
  if (opened && !keepScroll && [...store.playlists, ...store.saved, ...store.artists].some((i) => i.id === decoded(opened))) store.opening(decoded(opened));
  const slow = setTimeout(() => mine === visit && !keepScroll && main.replaceChildren(loading()), 120);
  const note = setTimeout(() => { const words = mine === visit && main.querySelector('.loading p'); if (words) words.hidden = false; }, SLOW);
  let content;
  try {
    content = await render();
  } catch (error) {
    if (!(error instanceof TypeError) || navigator.onLine) console.error(error);
    content = [empty(navigator.onLine ? 'That didn’t load' : 'You’re offline', navigator.onLine ? error.message : 'Baaja needs the internet to find and play music.',
      h('button', { type: 'button', class: 'pill primary', onclick: () => show() }, 'Try again'))];
  }
  clearTimeout(slow);
  clearTimeout(note);
  if (mine !== visit) return;
  main.replaceChildren(...content.flat().filter(Boolean));
  const heading = main.querySelector('h1');
  if (!keepScroll && !title && heading) $('title').textContent = heading.textContent;
  // At phone width the title is in the bar above, so it isn't said twice.
  heading?.classList.toggle('in-bar', heading.textContent === $('title').textContent && !heading.closest('.hero'));
  $('find').hidden = !main.querySelector('.table .filterbar input');
  if (!main.querySelector('h1')) main.querySelector('h2')?.setAttribute('aria-level', '1');
  main.scrollTop = keepScroll ? top : 0;
  drawPast();
  if (!keepScroll) enter();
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
addEventListener('popstate', () => { closeMenu(); if (sheetBack()) return; back = true; $('dialog').close(); show(); });
$('back').addEventListener('click', () => (history.state?.n ? history.back() : go('/')));
$('find').addEventListener('click', () => { if (document.body.classList.toggle('finding')) main.querySelector('.table .filterbar input')?.focus(); });

const drawTitle = () => {
  const song = player.song;
  document.title = song && player.playing ? `${song.title} • ${song.artists?.[0]?.name ?? 'Baaja'}` : `${pageTitle} • Baaja`;
};

const LINKS = [['/', 'Home', 'home', 'phone-only'], ['/explore', 'Explore', 'explore', '', 'Search'], ['/together', 'Together', 'people'], ['/library', 'Library', 'library', 'phone-only'], ['/antakshari', 'Antakshari', 'game', 'minor'], ['/stats', 'Statistics', 'chart', 'minor']];
$('nav').replaceChildren(...LINKS.map(([href, label, glyph, kind, short]) => {
  const on = icon(glyph, true);
  on.classList.add('on');
  return h('a', { href, title: label, class: kind }, icon(glyph), on, h('span', {}, short ? [h('i', { class: 'desk' }, label), h('i', { class: 'phone-only' }, short)] : label));
}));

const drawNav = () => {
  $('install').hidden = installed();
  markPage();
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

const offer = (words, glyph) => {
  picked = -1;
  list.replaceChildren(...words.map((s, i) => h('li', { role: 'option', id: `s${i}`, 'aria-selected': 'false', onpointerdown: (e) => { e.preventDefault(); box.value = s; runSearch(s); } }, icon(glyph), h('span', {}, s))));
  list.hidden = !words.length;
  box.setAttribute('aria-expanded', String(!list.hidden));
};
// What was searched before, while the box is still empty.
const showRecent = () => offer(store.searches.slice(0, 7), 'clock');
box.addEventListener('focus', () => { if (!box.value.trim()) showRecent(); });

box.addEventListener('input', () => {
  clearTimeout(typing);
  const q = box.value.trim();
  if (!q) { hideSuggestions(); return showRecent(); }
  const mine = ++asked;
  typing = setTimeout(async () => {
    const { suggestions = [] } = await api('suggest', { q }).catch(() => ({}));
    if (mine !== asked || document.activeElement !== box) return;
    offer(suggestions, 'search');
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
$('gear').append(icon('tune'), icon('gear'));
$('back').append(icon('back'));
$('find').append(icon('search'));
$('search').prepend(icon('search'));
$('bell').append(icon('bell'));
const drawAccount = () => {
  const who = store.account;
  $('account').replaceChildren(who ? picture({ type: 'artist', title: who.name, thumb: who.thumb }) : icon('person'));
  $('account').title = who ? who.name : 'You';
  $('account').setAttribute('aria-label', who ? `Menu for ${who.name}` : 'Your menu');
};
let google = false;
api('config').then((config) => { google = config.google; }, () => {});
$('account').addEventListener('click', () => openMenu($('account'), [
  google && [store.account ? 'Google account' : 'Sign in with Google', () => go('/account'), 'person'],
  ['Recently played', () => go('/history'), 'clock'],
  ['Statistics', () => go('/stats'), 'chart'],
  ['Your taste', () => go('/welcome'), 'heart'],
  !phone.matches && ['Keyboard shortcuts', showShortcuts, 'keys'],
  phone.matches && !installed() && ['Install app', install, 'install'],
  ['Settings', () => go('/settings'), 'gear'],
  signedIn() && ['Sign out', async () => { try { await signOut(); } catch (error) { return toast(error.message); } toast('Signed out. Everything stays in this browser.'); refresh(); }, 'out'],
]));
drawAccount();
const drawHint = () => { box.placeholder = phone.matches ? 'Songs, artists, podcasts' : 'What do you want to play?'; };
drawHint();
phone.addEventListener('change', () => { drawHint(); refresh(); });
$('install').append(icon('install'), 'Install app');
$('install').addEventListener('click', (e) => { if (canAsk()) { e.preventDefault(); install(); } });

// ---------- Theme, keyboard, changes ----------

const dark = matchMedia('(prefers-color-scheme: dark)');
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const drawTheme = () => {
  const { theme: chosen, black, wavy } = store.settings;
  const theme = chosen ?? (dark.matches ? 'dark' : 'light');
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.toggleAttribute('data-black', theme === 'dark' && black);
  root.toggleAttribute('data-wavy', wavy);
  root.toggleAttribute('data-still', !store.settings.motion || calm.matches);
  setIcon($('theme'), theme === 'dark' ? 'sun' : 'moon');
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.content = theme === 'dark' ? (black ? '#000000' : '#121016') : '#FFFFFF';
};
dark.addEventListener('change', drawTheme);
calm.addEventListener('change', drawTheme);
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
  if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    return player.setVolume(store.settings.level + (e.key === 'ArrowUp' ? 10 : -10));
  }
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
    s: () => player.cycleShuffle(),
    r: () => player.cycleRepeat(),
    q: () => togglePanel('queue'),
    t: () => togglePanel('lyrics'),
    i: toggleMini,
    '?': showShortcuts,
    Escape: leaveFull,
  };
  const action = actions[e.key.length === 1 ? e.key.toLowerCase() : e.key];
  if (!action) return;
  e.preventDefault();
  action();
});

const LISTS = /^\/(library|liked|playlist\/)/;
let warned = false;
let likes = store.likedShown.length;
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
  if (['liked', 'playlists', 'saved', 'artists', 'folders', 'opened'].includes(what)) drawLibrary();
  if (what === 'settings') { drawRows(); drawSide(); }
  if (what === 'full' && !warned) {
    warned = true;
    toast('This browser’s storage is full. New changes won’t be kept.');
  }
  if (['liked', 'playlists', 'saved', 'artists', 'episodes', 'folders'].includes(what) && LISTS.test(location.pathname)) refresh();
  // The filters, and what the phone app says about a song, decide which liked songs show.
  if (['facts', 'settings'].includes(what) && likes !== store.likedShown.length) {
    drawLibrary();
    if (LISTS.test(location.pathname)) refresh();
  }
  likes = store.likedShown.length;
});

addEventListener('appinstalled', () => { toast('Baaja is installed'); drawNav(); refresh(); });

// The app opens from the copy on this device. A newer one is fetched in the background and used from the next open, as
// soon as the app is out of sight with nothing playing, or when the listener says so.
const CHECK_EVERY = 1_800_000;
const keepUpdated = async () => {
  const saved = await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' });
  const use = (worker) => worker?.postMessage('use');
  const watch = (worker) => worker?.addEventListener('statechange', () => { if (worker.state === 'installed' && navigator.serviceWorker.controller) use(worker); });
  use(saved.waiting);
  watch(saved.installing);
  saved.addEventListener('updatefound', () => watch(saved.installing));

  let newer = false;
  let checked = Date.now();
  const hadOne = Boolean(navigator.serviceWorker.controller);
  const swap = () => {
    if (!newer) return;
    if (!document.hidden) toast('A new version of Baaja is ready', () => location.reload(), 'Update', true);
    else if (!player.playing && !player.loading && !player.away) location.reload();
  };
  navigator.serviceWorker.addEventListener('controllerchange', () => { newer = hadOne; swap(); });
  // A window beside another app is never hidden, so time and focus count as well.
  const look = () => {
    swap();
    if (document.hidden || Date.now() - checked < CHECK_EVERY) return;
    checked = Date.now();
    saved.update().catch(() => {});
  };
  document.addEventListener('visibilitychange', look);
  addEventListener('focus', look);
  setInterval(look, CHECK_EVERY);
};
if ('serviceWorker' in navigator) keepUpdated().catch(() => {});

onSong(drawTitle);
drawTheme();
startSync();
startNowPlaying();
player.start();
drawRows();
drawSide();
drawLibrary();
show();
resumeRoom();
