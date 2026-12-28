// Small helpers for building the page. Text always goes in as text, never as HTML.
import { APP, APP_ON } from './phoneicons.js';

/** At this width the site looks like the phone app, see phone.css. */
export const phone = matchMedia('(max-width: 680px)');

export const h = (tag, props = {}, ...children) => {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'data') Object.assign(el.dataset, value);
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
};

const PATHS = {
  home: 'M3 11 12 3l9 8v10h-6v-6H9v6H3z',
  library: 'M4 4v16M9 4v16M14 5l5 15',
  heart: 'M12 20S3.5 15 3.5 8.8A4.8 4.8 0 0 1 12 6a4.8 4.8 0 0 1 8.5 2.8C20.5 15 12 20 12 20z',
  user: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5c0-4 3.4-6 7.5-6s7.5 2 7.5 6',
  person: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4.5 20.5c0-4 3.4-6 7.5-6s7.5 2 7.5 6',
  install: 'M12 3v11m0 0 4.5-4.5M12 14 7.5 9.5M4 16v4h16v-4',
  phone: 'M7 2.5h10v19H7zM11 18.5h2',
  play: 'M7 4.5v15l12-7.5z',
  pause: 'M7 5v14M17 5v14',
  next: 'M5 5v14l10-7zM19 5v14',
  previous: 'M19 5v14L9 12zM5 5v14',
  shuffle: 'M3 7h4l10 10h4m0 0-3-3m3 3-3 3M3 17h4l3-3m4-4 3-3h4m0 0-3-3m3 3-3 3',
  repeat: 'M4 12V7h15m0 0-3-3m3 3-3 3M20 12v5H5m0 0 3-3m-3 3 3 3',
  repeat1: 'M4 12V7h15m0 0-3-3m3 3-3 3M20 12v5H5m0 0 3-3m-3 3 3 3',
  forward: 'M4 12h15m0 0-6-6m6 6-6 6',
  volume: 'M4 9v6h4l5 4V5L8 9zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11',
  muted: 'M4 9v6h4l5 4V5L8 9zM17 9.5l5 5m0-5-5 5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M19 5l-1.4 1.4M6.4 17.6 5 19',
  list: 'M4 6h12M4 12h12M4 18h7m7-7v7m0 0a2 2 0 1 1-2-2',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20.5 20.5l-5.3-5.3',
  explore: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.5 8.5l-2 5-5 2 2-5z',
  people: 'M9 5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM2.5 19.5c0-3.4 2.9-5 6.5-5s6.5 1.6 6.5 5M16 5.3a3.5 3.5 0 0 1 0 6.4M18.5 15c1.9.8 3 2.200 3 4.500',
  chart: 'M5 20v-7M12 20V4M19 20v-10',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2',
  gear: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3',
  dice: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM8.500 8.500h.01M15.500 8.500h.01M12 12h.01M8.500 15.500h.01M15.500 15.500h.01',
  game: 'M4 5h16v11H11l-5 4v-4H4zM8.500 10.500h.01M12 10.500h.01M15.500 10.500h.01',
  share: 'M13 5l7 6-7 6v-4c-5 0-7.500 1.500-9.500 5 .5-6 3.500-9 9.500-9.500z',
  lyrics: 'M4 6h16M7 10h10M4 14h16M8 18h8',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5.500M12 7.500h.01',
  music: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zm10-2a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  video: 'M5 6h9a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2zm11 5 5-3v8l-5-3',
  expand: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  shrink: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  radio: 'M12 11a1.500 1.500 0 1 0 0 3 1.500 1.500 0 0 0 0-3zM8 16.500a6 6 0 0 1 0-8M16 8.500a6 6 0 0 1 0 8M5 19.500a10 10 0 0 1 0-14M19 5.500a10 10 0 0 1 0 14',
  pin: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8',
  block: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.700 5.700l12.600 12.600',
  hide: 'M3 12s3.500-6 9-6 9 6 9 6-3.500 6-9 6-9-6-9-6zM4 4l16 16',
  check: 'M4.500 12.500l5 5 10-11',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  download: 'M12 4v11m0 0 4-4m-4 4-4-4M5 20h14',
  upload: 'M12 15V4m0 0L8 8m4-4 4 4M5 20h14',
  podcast: 'M12 9a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM10.500 17h3l-.700 4h-1.600zM7 15.500a6.500 6.500 0 1 1 10 0M4.500 18a10 10 0 1 1 15 0',
  bell: 'M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10 21h4',
  back: 'M15 5l-7 7 7 7',
  folder: 'M3 6h6l2 2.500h10V19H3z',
  open: 'M7 9.500l5 5 5-5',
  rows: 'M4 6h16M4 10h16M4 14h16M4 18h16',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  side: 'M4 5h16v14H4zM9.500 5v14',
  spark: 'M11 4l1.900 5.100L18 11l-5.100 1.900L11 18l-1.900-5.100L4 11l5.100-1.900zM19 16v5M16.500 18.500h5',
  mini: 'M3 5h18v14H3zM12 12h6v4h-6z',
  keys: 'M3 7h18v10H3zM7 10.500h.01M10.500 10.500h.01M14 10.500h.01M17 10.500h.01M8 14h8',
  photo: 'M4 5h16v14H4zM8.500 9.500h.01M4 16l5-4 4 3 3-2 4 3',
  out: 'M10 4H4v16h6M15 8l4 4-4 4M9 12h10',
  sort: 'M7 5v14m0 0-3-3m3 3 3-3M13 6h7M13 11h5M13 16h3',
  tune: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 4.500v5M8 14.500v5',
};

const SOLID = new Set(['play', 'next', 'previous']);
const DOTS = new Set(['more', 'dice', 'game', 'grip']);

export const icon = (name, filled = false) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', `icon icon-${name}${filled || SOLID.has(name) ? ' solid' : ''}${DOTS.has(name) ? ' dots' : ''}`);
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  const shape = (filled && APP_ON[name]) || APP[name];
  if (shape) {
    const app = path.cloneNode();
    app.setAttribute('class', 'app');
    app.setAttribute('d', shape.replace('@', ''));
    if (shape[0] === '@') app.setAttribute('transform', 'scale(.025)');
    svg.append(app);
  }
  return svg;
};

// ---------- Movement ----------

const SPRING = 'cubic-bezier(.34, 1.56, .64, 1)';
const EASE = 'cubic-bezier(.4, 0, .2, 1)';

/** Plays a short movement, unless movement is switched off in Settings or on the computer. */
export const animate = (el, frames, duration, easing = EASE) => (document.documentElement.hasAttribute('data-still') ? null : el?.animate(frames, { duration, easing }));
export const pop = (el, from = 0.5, turn = 0) => animate(el, [{ scale: from, rotate: `${turn}deg` }, { scale: 1, rotate: '0deg' }], 280, SPRING);

/** Changes the icon in a button only when it's another one, so a press on it is never lost. */
export const setIcon = (button, name) => {
  const { firstElementChild: old } = button;
  if (old?.classList.contains(`icon-${name}`)) return;
  button.replaceChildren(icon(name));
  if (old) pop(button.firstElementChild, 0.4, -40);
};

/** Redraws a list and lets what stayed slide to its new place. */
export const glide = (list, items, key, draw) => {
  const before = new Map([...list.querySelectorAll(items)].map((el) => [key(el), el.getBoundingClientRect().top]));
  draw();
  if (!before.size) return;
  for (const el of list.querySelectorAll(items)) {
    const { top } = el.getBoundingClientRect();
    if (top > innerHeight || top < -100) continue;
    const was = before.get(key(el));
    if (was === undefined) animate(el, [{ opacity: 0, scale: 0.96 }, { opacity: 1, scale: 1 }], 240);
    else if (Math.abs(was - top) > 1) animate(el, [{ translate: `0 ${Math.max(-400, Math.min(400, was - top))}px` }, { translate: '0 0' }], 280);
  }
};

export const clock = (total) => {
  const s = Math.max(0, Math.floor(total || 0));
  const minutes = Math.floor(s / 60);
  const tail = String(s % 60).padStart(2, '0');
  return minutes >= 60 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}` : `${minutes}:${tail}`;
};

/** Whether an event started inside [selector], even if a handler has replaced that part since. */
export const startedIn = (e, selector) => e.composedPath().some((el) => el instanceof Element && el.matches(selector));

let toastTimer;
/** A short message; [undo] adds a button that takes the action back. */
export const toast = (message, undo, label = 'Undo', stay = false) => {
  const el = document.getElementById('toast');
  el.replaceChildren(message, undo ? h('button', { type: 'button', onclick: () => { undo(); el.classList.remove('show'); } }, label) : '');
  el.classList.add('show');
  clearTimeout(toastTimer);
  if (!stay) toastTimer = setTimeout(() => el.classList.remove('show'), 3500);
};

const menu = document.getElementById('menu');
let menuOwner = null;
let point = null; // where the mouse was, when a menu opens by right-clicking

export const closeMenu = (refocus = false) => {
  if (menu.hidden) return;
  menu.hidden = true;
  menuOwner?.setAttribute('aria-expanded', 'false');
  if (refocus) menuOwner?.focus();
};

export const openMenu = (owner, entries) => {
  const again = !menu.hidden && menuOwner === owner;
  closeMenu(again);
  if (again) return;
  menuOwner = owner;
  owner.setAttribute('aria-expanded', 'true');
  menu.replaceChildren(
    ...entries.filter(Boolean).map(([label, action, glyph]) =>
      h('button', { type: 'button', role: 'menuitem', onclick: () => { closeMenu(true); action(); } }, icon(glyph), label)),
  );
  menu.hidden = false;
  const at = point ? { right: point.x + menu.offsetWidth, top: point.y, bottom: point.y - 6 } : owner.getBoundingClientRect();
  menu.style.left = `${Math.max(8, Math.min(at.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8))}px`;
  const below = at.bottom + 6;
  const above = below + menu.offsetHeight > innerHeight - 8;
  menu.style.top = `${above ? Math.max(8, at.top - menu.offsetHeight - 6) : below}px`;
  menu.style.transformOrigin = `${point ? 'left' : 'right'} ${above ? 'bottom' : 'top'}`;
  if (phone.matches) animate(menu, [{ translate: '0 100%' }, { translate: '0 0' }], 260);
  else animate(menu, [{ opacity: 0, scale: 0.9 }, { opacity: 1, scale: 1 }], 200, SPRING);
  menu.firstElementChild?.focus();
};

// Right-clicking a song, card or library item opens its ••• menu there. With Shift held it's the browser's own menu.
document.addEventListener('contextmenu', (e) => {
  if (menu.contains(e.target)) return e.preventDefault();
  if (e.shiftKey || !(e.target instanceof Element)) return;
  const owner = e.target.closest('.row, .card, .lib')?.querySelector('[aria-haspopup="menu"]');
  if (!owner) return;
  e.preventDefault();
  closeMenu();
  point = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : null;
  owner.click();
  point = null;
});
// iPhones send no such event for a long press, so it is timed here.
if (CSS.supports('-webkit-touch-callout', 'none')) {
  let timer;
  let held = false;
  document.addEventListener('touchstart', ({ target }) => {
    held = false;
    timer = setTimeout(() => { held = true; target.closest?.('.row, .card, .lib')?.querySelector('[aria-haspopup="menu"]')?.click(); }, 500);
  }, { passive: true });
  for (const end of ['touchmove', 'touchend', 'touchcancel']) document.addEventListener(end, () => clearTimeout(timer), { passive: true });
  document.addEventListener('click', (e) => { if (held && e.isTrusted) { e.preventDefault(); e.stopPropagation(); } held = false; }, true);
}
document.addEventListener('pointerdown', (e) => {
  if (!menu.contains(e.target) && !menuOwner?.contains(e.target)) closeMenu();
});
menu.addEventListener('keydown', (e) => {
  const all = [...menu.children];
  const at = all.indexOf(document.activeElement);
  if (e.key === 'Escape') closeMenu(true);
  else if (e.key === 'ArrowDown') all[(at + 1) % all.length].focus();
  else if (e.key === 'ArrowUp') all[(at - 1 + all.length) % all.length].focus();
  else if (e.key === 'Tab') closeMenu();
  else return;
  e.stopPropagation();
  if (e.key !== 'Tab') e.preventDefault();
});
addEventListener('resize', () => closeMenu());

const dialog = document.getElementById('dialog');
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

// A close event arrives late, so one from the dialog shown before this one is ignored.
export const whenClosed = (done) => {
  const check = () => {
    if (dialog.open) return;
    dialog.removeEventListener('close', check);
    done();
  };
  dialog.addEventListener('close', check);
};

export const openDialog = (title, ...content) => {
  dialog.setAttribute('aria-label', title);
  dialog.replaceChildren(
    h('div', { class: 'sheet' },
      h('header', {}, h('h2', {}, title), h('button', { type: 'button', class: 'plain', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('close'))),
      ...content),
  );
  if (!dialog.open) dialog.showModal();
  return () => dialog.close();
};

/** A yes/no question in the app's own dialog. */
export const confirm = (title, body, action) =>
  new Promise((resolve) => {
    const close = openDialog(title, h('p', { class: 'quiet' }, body), h('div', { class: 'tools' }, h('button', { type: 'button', class: 'pill danger', onclick: () => { resolve(true); close(); } }, action), h('button', { type: 'button', class: 'pill', onclick: () => close() }, 'Cancel')));
    whenClosed(() => resolve(false));
  });

/** Saves text or an image as a file on the person's computer. */
export const saveFile = (name, content, type) => {
  const link = h('a', { href: URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
};

export const pickFile = (accept) =>
  new Promise((resolve) => {
    const input = h('input', { type: 'file', accept });
    input.addEventListener('change', () => resolve(input.files[0] ?? null));
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });

/** Asks for a name; resolves to null when cancelled. */
export const askName = (title, action, value = '', label = 'Playlist name') =>
  new Promise((resolve) => {
    const input = h('input', { type: 'text', name: 'name', maxlength: 80, required: true, value, 'aria-label': label, placeholder: label, autocomplete: 'off' });
    const close = openDialog(title, h('form', { onsubmit: (e) => {
      e.preventDefault();
      resolve(input.value.trim() || null);
      close();
    } }, input, h('button', { type: 'submit', class: 'pill primary' }, action)));
    input.select();
    whenClosed(() => resolve(null));
  });
