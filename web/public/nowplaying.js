// The player, laid out like the phone app's: cover, title, progress, big play button, then lyrics or queue.
import { player } from './player.js';
import { store } from './store.js';
import { lyricCard } from './cards.js';
import { go } from './nav.js';
import { getLyrics, lineAt } from './lyrics.js';
import { isVideo } from './versions.js';
import { needsRomanizing, romanize } from './romanize.js';
import { onSleepChange, sleepDialog, sleeping } from './timers.js';
import { button, like, likeButton, markCurrent, menuButton, newPlaylist, people, picture, pickPlaylist, share, songActions } from './kit.js';
import { canMini, toggleMini } from './mini.js';
import { clock, h, icon, openDialog, openMenu, toast } from './ui.js';

const $ = (id) => document.getElementById(id);
const now = $('now');
const panel = $('panel');
const screen = document.querySelector('.screen');
let open = null; // 'queue', 'lyrics' or null
let onTitle = () => {};
export const onSong = (listener) => { onTitle = listener; };

// ---------- Song ----------

const round = (name, label, action, props = {}) => h('button', { type: 'button', class: 'plain', 'aria-label': label, title: label, onclick: action, ...props }, icon(name));

// Many songs are only on YouTube as a video. Someone who chose music still gets the cover for those.
const asVideo = (song) => isVideo(song) && !(store.settings.cleanArt && store.settings.form === 'music' && song.type !== 'episode');

const drawSong = () => {
  const song = player.song;
  // YouTube fills whatever is left with black, so the box takes the shape of what plays: square covers, wide videos.
  now.classList.toggle('square', Boolean(song) && !asVideo(song));
  now.classList.toggle('none', !song);
  now.classList.toggle('clean', Boolean(song) && !asVideo(song) && store.settings.cleanArt);
  $('from').textContent = song ? player.from || song.album?.name || 'Baaja' : 'Now playing';
  const words = () => h('div', { class: 'words' }, h('b', { title: song.title }, song.type === 'episode' ? song.title : h('a', { href: `/song/${song.id}` }, song.title)), h('span', {}, people(song)));
  $('who').replaceChildren(...(song ? [picture(song), words(), likeButton(song), round('plus', 'Add to playlist', () => pickPlaylist(song))] : []));
  $('big').replaceChildren(...(song ? [words(), h('div', { class: 'acts' }, likePill(song), button('Share', () => share(song), { glyph: 'share', kind: 'small' }))] : []));
  drawNext();
  drawForm();
  $('info').hidden = !song || song.type === 'episode';
  drawIdle();
  markCurrent();
  drawTime();
  loadLyrics();
};

// Music or video, like in YouTube Music.
const pickForm = async (form) => {
  $('form').classList.add('busy');
  await player.setForm(form);
  $('form').classList.remove('busy');
};
const drawForm = () => {
  const { song } = player;
  const none = !song || song.type === 'episode' || player.guest;
  $('form').hidden = $('form-pill').hidden = none;
  if (none) return;
  const video = asVideo(song);
  const focused = [...$('form').children].indexOf(document.activeElement);
  $('form').replaceChildren(...[['music', 'Music', !video], ['video', 'Video', video]].map(([form, label, on]) => h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => pickForm(form) }, label)));
  if (focused >= 0) $('form').children[focused].focus();
  $('form-pill').replaceChildren(round(video ? 'music' : 'video', video ? 'Play as music' : 'Play the music video', () => pickForm(video ? 'music' : 'video')));
};

const likePill = (song) => {
  const liked = store.isLiked(song.id);
  return h('button', { type: 'button', class: `pill small likes${liked ? ' on' : ''}`, 'aria-pressed': String(liked), onclick: () => like(song) }, icon('heart', liked), liked ? 'Liked' : 'Like');
};

// The cover of what plays. YouTube's small thumbnails have a sharper one, though not for every song.
const bigCover = (song) => {
  const src = song.using?.thumb ?? song.thumb;
  const img = h('img', { src: src?.replace('/mqdefault.', '/hq720.'), alt: '', referrerpolicy: 'no-referrer', data: { of: src } });
  const small = () => { if (img.src !== src) img.src = src; };
  img.addEventListener('error', small, { once: true });
  img.addEventListener('load', () => { if (img.naturalWidth <= 120) small(); }, { once: true });
  return img;
};

const showCover = (place, song) => { if (place.firstElementChild?.dataset.of !== (song.using?.thumb ?? song.thumb)) place.replaceChildren(bigCover(song)); };

// While nothing plays, Baaja shows the cover itself and puts YouTube's player away: paused, that keeps its title and logo
// on the picture. A paused video stays, and so does the player while its own controls are in use.
const drawIdle = () => {
  const song = player.song;
  const resting = Boolean(song) && player.started && !player.playing && !player.loading && !asVideo(song) && !screen.classList.contains('hands-on');
  const own = !song || !player.started || resting;
  screen.classList.toggle('resting', resting);
  $('idle').hidden = !own;
  const clean = now.classList.contains('clean');
  if (clean) showCover($('art'), song);
  if (!song) $('idle').replaceChildren('Pick a song and it plays here');
  else if (own) {
    showCover($('idle'), song);
    if (!$('idle').children[1]) $('idle').append(icon('play')); // stands in for the cover next to the clean one
  }
};

const drawKeys = () => {
  drawIdle();
  const keys = $('keys');
  const focused = [...keys.children].indexOf(document.activeElement);
  keys.replaceChildren(
    round('previous', 'Previous song', () => player.previous()),
    round(player.smart ? 'spark' : 'shuffle', player.smart ? 'Shuffling with similar songs' : player.shuffle ? 'Shuffle is on. Press again to mix in similar songs' : 'Shuffle is off', () => player.cycleShuffle(), { 'aria-pressed': String(player.shuffle) }),
    round(player.playing || player.loading ? 'pause' : 'play', player.playing || player.loading ? 'Pause' : 'Play', () => player.toggle(), { class: `big-play${player.loading ? ' busy' : ''}`, disabled: !player.song }),
    round('repeat', { off: 'Repeat is off', all: 'Repeating all', one: 'Repeating this song' }[player.repeat], () => player.cycleRepeat(), { 'aria-pressed': String(player.repeat !== 'off'), class: `plain${player.repeat === 'one' ? ' one' : ''}` }),
    round('next', 'Next song', () => player.next()),
  );
  if (focused >= 0) keys.children[focused].focus();
  document.body.classList.toggle('playing', player.playing);
};

const rates = () => openMenu($('extra').firstElementChild, [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => [`${r}×`, () => player.setRate(r), r === store.settings.rate ? 'check' : 'tune']));

const drawPills = () => {
  const left = sleeping();
  const pill = (name, label, glyph) => round(glyph, label, () => togglePanel(name), { 'aria-pressed': String(open === name) });
  $('lyrics-pill').replaceChildren(pill('lyrics', 'Lyrics', 'lyrics'));
  $('queue-pill').replaceChildren(pill('queue', 'Queue', 'list'));
  $('sleep').replaceChildren(left || left === 0 ? (left === 'song' ? '1 song' : clock(left)) : icon('moon'));
  $('sleep').classList.toggle('on', Boolean(left));
};

const seek = $('seek');
let dragging = false;
const fill = (input) => {
  const share = `${((input.value - input.min) / (input.max - input.min || 1)) * 100}%`;
  input.style.setProperty('--fill', share);
  input.parentElement.style.setProperty('--fill', share);
};

const drawTime = () => {
  const total = Math.floor(player.duration);
  seek.disabled = !player.song || !total;
  $('len').textContent = clock(total);
  if (dragging) return;
  seek.max = total || 100;
  seek.value = player.position;
  seek.setAttribute('aria-valuetext', `${clock(player.position)} of ${clock(total)}`);
  $('at').textContent = clock(player.position);
  fill(seek);
};
seek.addEventListener('input', () => { dragging = true; $('at').textContent = clock(seek.value); fill(seek); });
seek.addEventListener('change', () => { dragging = false; player.seek(Number(seek.value)); });

const volume = $('volume');
const drawVolume = () => {
  const { level } = store.settings;
  volume.value = player.muted ? 0 : level;
  volume.title = player.muted ? 'Muted' : level === 100 ? 'As loud as your device' : `${level}% of your device’s volume`;
  volume.setAttribute('aria-valuetext', volume.title);
  fill(volume);
  $('mute').replaceChildren(icon(player.muted || !level ? 'muted' : 'volume'));
  $('mute').title = player.muted ? 'Unmute' : 'Mute';
  $('mute').setAttribute('aria-label', $('mute').title);
};
// iPhones and iPads only let their own buttons change how loud a page is.
const probe = new Audio();
probe.volume = 0.5;
volume.hidden = probe.volume !== 0.5;
volume.addEventListener('input', () => player.setVolume(Number(volume.value)));
$('mute').addEventListener('click', () => player.toggleMute());

// ---------- Queue ----------

// The song after this one, under the cover.
const drawNext = () => {
  const song = player.queue[player.index + 1];
  $('upnext').hidden = !song || open !== null;
  if (!song) return;
  $('upnext').replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'Next in queue'), h('button', { type: 'button', class: 'more', onclick: () => showPanel('queue') }, 'Open queue')),
    h('button', { type: 'button', class: 'pick', 'aria-label': `Play ${song.title}`, onclick: () => player.next() }, picture(song), h('span', { class: 'words' }, h('b', {}, song.title), h('span', {}, song.artists?.map((a) => a.name).join(', ') ?? ''))));
};

const saveQueue = () => newPlaylist(player.queue);

const drawQueue = () => {
  const ahead = player.queue.slice(player.index + 1, player.index + 101);
  const rows = ahead.map((song, i) => {
    const row = h('li', { draggable: 'true', data: { key: song.key } },
      h('span', { class: 'grip' }, icon('grip')),
      h('button', { type: 'button', class: 'pick', 'aria-label': `Play ${song.title}. Alt and arrow keys move it.`, onclick: () => player.jump(player.index + 1 + i), onkeydown: (e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const to = i + (e.key === 'ArrowUp' ? -1 : 1);
        player.move(song.key, to);
        panel.querySelectorAll('.pick')[Math.max(0, to)]?.focus();
      } }, picture(song), h('span', { class: 'words' }, h('b', {}, song.title), h('span', {}, song.mixed && icon('spark'), song.artists?.map((a) => a.name).join(', ') ?? ''))),
      h('button', { type: 'button', class: 'plain', 'aria-label': `Remove ${song.title} from queue`, onclick: () => player.remove(song.key) }, icon('close')));
    row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(song.key)); e.dataTransfer.effectAllowed = 'move'; });
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('over'); });
    row.addEventListener('dragleave', () => row.classList.remove('over'));
    row.addEventListener('drop', (e) => { e.preventDefault(); player.move(Number(e.dataTransfer.getData('text/plain')), i); });
    return row;
  });
  panel.replaceChildren(
    h('div', { class: 'head' }, h('h2', {}, 'Up next'), ahead.length > 0 && button('Save', saveQueue, { glyph: 'plus', kind: 'small' }), ahead.length > 0 && button('Clear', () => player.clearAhead(), { kind: 'small' })),
    ahead.length ? h('ol', { class: 'queue' }, rows) : h('p', { class: 'quiet' }, player.song ? 'Similar songs will follow this one.' : 'Songs you play or queue show up here.'));
};

// ---------- Lyrics ----------

let words = null; // { song, lines, synced, source } once found
let missing = '';
let nodes = [];
let at = -1;

const sungAt = () => lineAt(words.lines, player.position + (store.offsets[words.song.id] ?? 0));
const spoken = (line) => (store.settings.romanize && needsRomanizing(line) ? romanize(line) : null);

const loadLyrics = async () => {
  const song = player.song;
  words = null;
  at = -1;
  missing = song ? 'Finding lyrics…' : 'Play a song to see its lyrics.';
  drawPeek();
  if (open === 'lyrics') drawLyrics();
  if (!song) return;
  let found = null;
  let problem = 'No lyrics found for this song.';
  try {
    found = await getLyrics(song, player.duration);
  } catch {
    problem = 'Lyrics are not available right now.';
  }
  if (player.song !== song) return;
  words = found && { ...found, song };
  missing = problem;
  drawPeek();
  if (open === 'lyrics') drawLyrics();
};

// Two lines under the cover, like the phone app.
const drawPeek = () => {
  const peek = $('peek');
  peek.hidden = !words?.synced || open !== null;
  if (peek.hidden) return;
  const line = words.lines[Math.max(0, at)]?.words;
  peek.replaceChildren(h('small', {}, 'Lyrics'), h('b', {}, line || '♪'), h('span', {}, words.lines[Math.max(0, at) + 1]?.words ?? ''));
};

const shiftLyrics = (by) => {
  const next = Math.round(((store.offsets[words.song.id] ?? 0) + by) * 10) / 10;
  store.put('offsets', { ...store.offsets, [words.song.id]: next });
  toast(next ? `Lyrics ${Math.abs(next)} s ${next > 0 ? 'earlier' : 'later'}` : 'Lyrics back in place');
};

const pickLines = () => {
  const chosen = new Set();
  const lines = words.lines.map((l) => l.words).filter(Boolean);
  const { song } = words;
  const close = openDialog('Share lyrics', h('p', { class: 'quiet' }, 'Pick up to 5 lines.'),
    h('div', { class: 'choices lines' }, lines.map((line, i) => h('button', { type: 'button', 'aria-pressed': 'false', onclick: (e) => {
      if (chosen.has(i)) chosen.delete(i);
      else if (chosen.size < 5) chosen.add(i);
      else return;
      e.currentTarget.setAttribute('aria-pressed', String(chosen.has(i)));
    } }, line))),
    h('div', { class: 'tools' },
      button('Make picture', () => { if (!chosen.size) return; close(); lyricCard(song, [...chosen].sort((a, b) => a - b).map((i) => lines[i])); }, { kind: 'primary' }),
      button('Copy text', () => { if (!chosen.size) return; navigator.clipboard.writeText([...chosen].sort((a, b) => a - b).map((i) => lines[i]).join('\n')).then(() => toast('Lyrics copied'), () => toast('Copying is blocked in this browser')); close(); })));
};

const drawLyrics = () => {
  if (!words) return panel.replaceChildren(h('p', { class: 'quiet' }, missing));
  nodes = words.lines.map((line) => {
    const latin = spoken(line.words);
    const inside = [line.words || '♪', latin && h('small', {}, latin)];
    return words.synced && store.settings.lyricTap
      ? h('button', { type: 'button', class: 'verse', onclick: () => player.seek(line.at - (store.offsets[words.song.id] ?? 0)) }, ...inside)
      : h('p', { class: 'verse' }, ...inside);
  });
  const tools = menuButton('Lyrics options', () => [
    ['Share lyrics', pickLines, 'share'],
    words.synced && ['Show lines earlier', () => shiftLyrics(0.5), 'back'],
    words.synced && ['Show lines later', () => shiftLyrics(-0.5), 'next'],
    [store.settings.romanize ? 'Hide English letters' : 'Show English letters', () => { store.set({ romanize: !store.settings.romanize }); drawLyrics(); }, 'edit'],
    ['Bigger text', () => { store.set({ lyricSize: Math.min(180, store.settings.lyricSize + 15) }); drawLyrics(); }, 'plus'],
    ['Smaller text', () => { store.set({ lyricSize: Math.max(70, store.settings.lyricSize - 15) }); drawLyrics(); }, 'tune'],
  ]);
  const list = h('div', { class: `lyrics${words.synced ? ' synced' : ''}` }, nodes);
  list.style.setProperty('--size', store.settings.lyricSize / 100);
  panel.replaceChildren(h('div', { class: 'head' }, h('h2', {}, 'Lyrics'), h('span', { class: 'tag' }, words.synced ? 'Synced' : 'Not synced'), h('span', { class: 'quiet' }, words.source), tools), list);
  panel.scrollTop = 0;
  at = -1;
  followLyrics();
};

const followLyrics = () => {
  if (!words?.synced) return;
  const next = sungAt();
  if (next === at) return;
  nodes[at]?.classList.remove('on');
  at = next;
  drawPeek();
  const node = nodes[at];
  if (open !== 'lyrics' || !node) return;
  node.classList.add('on');
  if (store.settings.lyricFollow) panel.scrollTo({ top: node.offsetTop - panel.clientHeight / 2.6, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
};

// ---------- Layout ----------

const showPanel = (name) => {
  open = name;
  document.body.classList.toggle('open', Boolean(name));
  now.dataset.panel = name ?? '';
  panel.hidden = !name;
  drawPills();
  drawPeek();
  drawNext();
  if (name === 'queue') { drawQueue(); panel.scrollTop = 0; }
  if (name === 'lyrics') drawLyrics();
};

const setFull = (on) => {
  document.body.classList.toggle('full', on);
  $('grow').replaceChildren(icon(on ? 'shrink' : 'expand'));
  $('grow').title = on ? 'Make the player smaller' : 'Open the full player';
  $('grow').setAttribute('aria-label', $('grow').title);
  if (on && !open) showPanel(words ? 'lyrics' : 'queue');
  if (!on) showPanel(null);
};
// Before moving to a page: on narrow windows lyrics and queue cover it, so they close too.
export const leaveFull = () => {
  if (document.body.classList.contains('full')) setFull(false);
  else if (open && matchMedia('(max-width: 1000px)').matches) showPanel(null);
};
export const togglePanel = (name) => showPanel(open === name ? null : name);
export const toggleFull = () => setFull(!document.body.classList.contains('full'));

// YouTube draws its title, logo and buttons over the picture whenever the mouse moves on it. So a click pauses or plays
// here, and YouTube only gets the mouse when the song isn't moving, which is when "Skip ad" may be waiting, or from the menu.
const handOver = (on = true) => { screen.classList.toggle('hands-on', on); drawIdle(); };
const calmScreen = () => {
  let position = 0;
  let movedAt = 0;
  player.addEventListener('time', () => { if (player.position !== position) { position = player.position; movedAt = Date.now(); } });
  screen.addEventListener('click', () => {
    if (!player.song || screen.classList.contains('hands-on')) return;
    const stuck = player.loading || (player.playing && Date.now() - movedAt > 2500);
    if (player.started && (stuck || store.settings.quality === 'choose')) handOver();
    else player.toggle();
  });
  screen.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') handOver(false); });
  document.addEventListener('pointerdown', (e) => { if (!screen.contains(e.target)) handOver(false); });
};

export const startNowPlaying = () => {
  calmScreen();
  $('art').addEventListener('click', () => player.toggle());
  addEventListener('baaja-art', drawSong);
  $('info').append(icon('info'));
  $('info').addEventListener('click', () => { leaveFull(); go(`/song/${player.song.id}`); });
  $('small').append(icon('mini'));
  $('small').hidden = !canMini;
  $('small').addEventListener('click', toggleMini);
  $('grow').addEventListener('click', toggleFull);
  $('peek').addEventListener('click', () => showPanel('lyrics'));
  $('sleep').addEventListener('click', sleepDialog);
  $('extra').append(menuButton('More for this song', () => [
    ...(player.song ? songActions(player.song) : []),
    [`Speed ${store.settings.rate}×`, () => setTimeout(rates), 'tune'],
    player.started && ['Use YouTube’s controls', () => { handOver(); toast('Move the mouse onto YouTube’s picture'); }, 'video'],
  ]));
  onSleepChange(drawPills);
  player.addEventListener('song', drawSong);
  player.addEventListener('state', () => { drawKeys(); if (player.guest !== $('form').hidden) drawForm(); markCurrent(); onTitle(); });
  player.addEventListener('time', () => { drawTime(); followLyrics(); });
  player.addEventListener('volume', drawVolume);
  player.addEventListener('queue', () => { drawNext(); if (open === 'queue') drawQueue(); });
  player.addEventListener('slept', drawPills);
  player.addEventListener('say', (e) => toast(e.detail));
  setFull(false);
  drawKeys();
  drawSong();
  drawVolume();
};

export const drawLike = () => { if (player.song) $('big').querySelector('.likes')?.replaceWith(likePill(player.song)); };
