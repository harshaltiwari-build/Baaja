// A small window with the controls that stays on top of everything. The YouTube player itself has to stay on the page.
import { player } from './player.js';
import { store } from './store.js';
import { like, names, picture } from './kit.js';
import { clock, h, icon, toast } from './ui.js';

export const canMini = 'documentPictureInPicture' in globalThis;
let small = null;

export const toggleMini = async () => {
  if (small) return small.close();
  if (!canMini) return toast('The mini player needs Chrome or Edge on a computer');
  if (!player.song) return toast('Play a song first');
  try {
    small = await documentPictureInPicture.requestWindow({ width: 340, height: 230 });
  } catch {
    return toast('The mini player couldn’t open');
  }
  const { document: page } = small;
  page.title = 'Baaja';
  page.documentElement.lang = 'en';
  const style = page.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('/app.css', location.origin).href;
  page.head.append(style);
  page.body.className = 'mini-player';

  const song = h('div', { class: 'mini-song' });
  const keys = h('div', { class: 'keys' });
  const at = h('span');
  const total = h('span');
  const seek = h('input', { type: 'range', min: 0, max: 100, value: 0, 'aria-label': 'Position in song', onchange: () => player.seek(Number(seek.value)) });
  page.body.append(song, keys, h('div', { class: 'line' }, at, seek, total));

  const round = (glyph, label, action, props) => h('button', { type: 'button', class: 'plain', 'aria-label': label, title: label, onclick: action, ...props }, icon(glyph));
  const drawSong = () => {
    const s = player.song;
    song.replaceChildren(...(s ? [picture(s), h('div', { class: 'words' }, h('b', {}, s.title), h('span', {}, names(s)))] : ['Nothing is playing']));
  };
  const drawKeys = () => {
    const liked = player.song && store.isLiked(player.song.id);
    const heart = h('button', { type: 'button', class: `plain like${liked ? ' on' : ''}`, 'aria-label': 'Like', title: 'Like', 'aria-pressed': String(Boolean(liked)), onclick: () => { like(player.song); drawKeys(); } }, icon('heart', liked));
    const on = player.playing || player.loading;
    keys.replaceChildren(heart, round('previous', 'Previous song', () => player.previous()), round(on ? 'pause' : 'play', on ? 'Pause' : 'Play', () => player.toggle(), { class: 'big-play' }), round('next', 'Next song', () => player.next()));
  };
  const drawTime = () => {
    seek.max = Math.floor(player.duration) || 100;
    if (!seek.matches(':active')) seek.value = player.position;
    seek.style.setProperty('--fill', `${(seek.value / seek.max) * 100}%`);
    at.textContent = clock(player.position);
    total.textContent = clock(player.duration);
  };
  const theme = () => { for (const { name, value } of document.documentElement.attributes) if (name.startsWith('data-') && name !== 'data-wavy') page.documentElement.setAttribute(name, value); };
  const watch = [['song', () => { drawSong(); drawKeys(); drawTime(); }], ['state', drawKeys], ['time', drawTime]];
  for (const [name, draw] of watch) player.addEventListener(name, draw);
  small.addEventListener('pagehide', () => { small = null; for (const [name, draw] of watch) player.removeEventListener(name, draw); });
  theme(); drawSong(); drawKeys(); drawTime();
};
