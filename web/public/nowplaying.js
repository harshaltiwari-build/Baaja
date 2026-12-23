// What's playing: the cover and cards about the song at the side, and the controls in the bar below.
import { api, player } from './player.js';
import { onStore, store } from './store.js';
import { lyricCard } from './cards.js';
import { browsePath } from './nav.js';
import { getLyrics, lineAt } from './lyrics.js';
import { isVideo } from './versions.js';
import { needsRomanizing, romanize } from './romanize.js';
import { onSleepChange, sleepDialog, sleeping } from './timers.js';
import { button, like, likeButton, markCurrent, menuButton, newPlaylist, people, picture, pickPlaylist, share, songActions } from './kit.js';
import { canMini, toggleMini } from './mini.js';
import { animate, clock, glide, h, icon, openDialog, openMenu, phone, pop, setIcon, startedIn, toast } from './ui.js';

const $ = (id) => document.getElementById(id);
const now = $('now');
const panel = $('panel');
const screen = document.querySelector('.screen');
let open = null; // 'queue', 'lyrics' or null
let onTitle = () => {};
export const onSong = (listener) => { onTitle = listener; };

// ---------- Song ----------

const round = (name, label, action, props = {}) => h('button', { type: 'button', class: 'plain', 'aria-label': label, title: label, onclick: action, ...props }, icon(name));

let shown;
const drawSong = () => {
  const song = player.song;
  // YouTube fills whatever is left with black, so the box takes the shape of what plays: square covers, wide videos.
  now.classList.toggle('square', Boolean(song) && !isVideo(song));
  now.classList.toggle('none', !song);
  drawTop();
  const words = () => h('div', { class: 'words' }, h('b', { title: song.title }, song.type === 'episode' ? song.title : h('a', { href: `/song/${song.id}` }, song.title)), h('span', {}, people(song)));
  $('who').replaceChildren(...(song ? [picture(song), words(), likeButton(song), round('plus', 'Add to playlist', () => pickPlaylist(song), { class: 'plain to-list' })] : []));
  $('big').replaceChildren(...(song ? [words(), h('div', { class: 'acts' }, round('share', 'Share', () => share(song)), likePill(song))] : []));
  if (song && song.id !== shown) for (const el of [$('who').firstChild, ...document.querySelectorAll('#who .words, #big .words')]) animate(el, [{ opacity: 0, translate: '14px 0' }, { opacity: 1, translate: '0 0' }], 300);
  shown = song?.id;
  drawNext();
  drawForm();
  drawCredits();
  loadArtist();
  drawIdle();
  markCurrent();
  drawTime();
  loadLyrics();
};

// The line above the cover. With lyrics or the queue open on a phone, it names those instead.
const drawTop = () => {
  const { song, from } = player;
  const source = song ? from || song.album?.name || 'Baaja' : 'Now playing';
  const panelUp = phone.matches ? open : null;
  $('from').textContent = !song ? source : panelUp === 'lyrics' ? song.title : panelUp === 'queue' ? 'Up next' : source;
  $('mode').textContent = panelUp === 'lyrics' ? song?.artists?.map((a) => a.name).join(', ') ?? '' : panelUp === 'queue' ? source : 'Playing from';
  $('note').replaceChildren(...(panelUp === 'lyrics' && words?.synced ? [h('b', { class: 'tag' }, icon('check'), 'Synced')] : panelUp === 'queue' ? [h('b', {}, `${player.queue.length} song${player.queue.length === 1 ? '' : 's'}`), h('small', {}, clock(player.queue.reduce((sum, s) => sum + (s.duration || 0), 0)))] : []));
  if (song) $('behind').href = `/song/${song.id}`;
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
  const video = isVideo(song);
  if (!$('form').children.length) $('form').append(...[['music', 'Music'], ['video', 'Video']].map(([form, label]) => h('button', { type: 'button', onclick: () => pickForm(form), 'aria-label': label }, icon(form), h('span', {}, label))));
  [...$('form').children].forEach((b, i) => b.setAttribute('aria-pressed', String(video === Boolean(i))));
  $('form-pill').replaceChildren(round(video ? 'music' : 'video', video ? 'Play as music' : 'Play the music video', () => pickForm(video ? 'music' : 'video')));
};

const likePill = (song) => {
  const liked = store.isLiked(song.id);
  const label = liked ? 'Remove from liked songs' : 'Like';
  return h('button', { type: 'button', class: `plain likes${liked ? ' on' : ''}`, data: { of: song.id }, 'aria-pressed': String(liked), 'aria-label': label, title: label, onclick: () => like(song) }, icon('heart', liked));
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

// While nothing plays, Baaja shows the cover itself and puts YouTube's player away: paused, that keeps its title and logo
// on the picture. A paused video stays, and so does the player while its own controls are in use.
// On a phone the picture stands at the top of the page and scrolls with it. It can't move into the page, since that would
// restart YouTube's player, so the page leaves room and the picture follows.
const page = $('main');
const ROOM = 238;
const follow = () => { if (phone.matches) now.style.setProperty('--y', `${page.getBoundingClientRect().top - page.scrollTop}px`); };
const makeRoom = (on) => {
  const was = document.body.classList.contains('with-pic');
  if (was === on) return;
  const at = page.scrollTop;
  document.body.classList.toggle('with-pic', on);
  // Further down the page, what is being read stays where it is.
  if (phone.matches && at > (on ? 100 : 0)) page.scrollTop = at + (on ? ROOM : -ROOM);
  follow();
};
page.addEventListener('scroll', follow, { passive: true });
new ResizeObserver(follow).observe(page);
page.addEventListener('click', (e) => {
  const box = screen.getBoundingClientRect();
  if (phone.matches && e.target === page && document.body.classList.contains('with-pic') && e.clientX > box.left && e.clientX < box.right && e.clientY < box.bottom) screen.click();
});

const drawIdle = () => {
  const song = player.song;
  const resting = Boolean(song) && player.started && !player.playing && !player.loading && !isVideo(song) && !screen.classList.contains('hands-on');
  const own = !song || !player.started || resting;
  screen.classList.toggle('resting', resting);
  $('idle').hidden = !own;
  makeRoom(!own);
  if (!song) $('idle').replaceChildren('Pick a song and it plays here');
  else if (own && $('idle').firstElementChild?.dataset.of !== (song.using?.thumb ?? song.thumb)) $('idle').replaceChildren(bigCover(song));
};

const nudge = (e, x) => animate(e.currentTarget.firstElementChild, [{ translate: '0 0' }, { translate: `${x}px 0` }, { translate: '0 0' }], 260);
const keys = {
  previous: round('previous', 'Previous song', (e) => { nudge(e, -6); player.previous(); }),
  shuffle: round('shuffle', '', (e) => { pop(e.currentTarget.firstElementChild, 0.7); player.cycleShuffle(); }),
  play: round('play', 'Play', () => player.toggle(), { class: 'big-play' }),
  repeat: round('repeat', '', (e) => { pop(e.currentTarget.firstElementChild, 0.8, -180); player.cycleRepeat(); }),
  next: round('next', 'Next song', (e) => { nudge(e, 6); player.next(); }),
};
$('keys').append(...Object.values(keys));
const setKey = (b, name, label, on) => {
  setIcon(b, name);
  b.title = label;
  b.setAttribute('aria-label', label);
  if (on !== undefined) b.setAttribute('aria-pressed', String(on));
};
let slow;
const drawKeys = () => {
  drawIdle();
  // An ad plays in the picture, which may be scrolled away on a phone.
  clearTimeout(slow);
  if (player.loading && phone.matches) slow = setTimeout(() => { if (player.loading && !up() && screen.getBoundingClientRect().bottom < page.getBoundingClientRect().top) toast('Still loading. If YouTube is showing an ad, it’s at the top of the page'); }, 6000);
  const on = player.playing || player.loading;
  const { shuffle, play, repeat } = keys;
  setKey(shuffle, player.smart ? 'spark' : 'shuffle', player.smart ? 'Shuffling with similar songs' : player.shuffle ? 'Shuffle is on. Press again to mix in similar songs' : 'Shuffle is off', player.shuffle);
  setKey(play, on ? 'pause' : 'play', on ? 'Pause' : 'Play');
  play.classList.toggle('busy', player.loading);
  play.disabled = !player.song;
  setKey(repeat, player.repeat === 'one' ? 'repeat1' : 'repeat', { off: 'Repeat is off', all: 'Repeating all', one: 'Repeating this song' }[player.repeat], player.repeat !== 'off');
  repeat.classList.toggle('one', player.repeat === 'one');
  document.body.classList.toggle('playing', player.playing);
};

const rates = () => openMenu($('extra').firstElementChild, [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => [`${r}×`, () => player.setRate(r), r === store.settings.rate ? 'check' : 'tune']));

const drawPills = () => {
  const left = sleeping();
  for (const [name, label, glyph] of [['lyrics', 'Lyrics', 'lyrics'], ['queue', 'Queue', 'list']]) {
    const spot = $(`${name}-pill`);
    if (!spot.firstChild) spot.append(round(glyph, label, () => togglePanel(name)));
    if (!spot.querySelector('.name')) spot.firstChild.append(h('span', { class: 'name' }, label));
    spot.firstChild.setAttribute('aria-pressed', String(open === name));
  }
  $('sleep').replaceChildren(left || left === 0 ? (left === 'song' ? '1 song' : clock(left)) : icon('moon'));
  $('sleep').classList.toggle('on', Boolean(left));
};

const seek = $('seek');
let dragging = false;
const fill = (input) => {
  const share = `${((input.value - input.min) / (input.max - input.min || 1)) * 100}%`;
  input.style.setProperty('--fill', share);
  input.parentElement.style.setProperty('--fill', share);
  if (input === seek) $('bar').style.setProperty('--fill', share);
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
// Let go where it started, there is no "change", only this.
for (const end of ['pointerup', 'pointercancel', 'blur']) seek.addEventListener(end, () => setTimeout(() => { dragging = false; }));

const volume = $('volume');
const drawVolume = () => {
  const { level } = store.settings;
  volume.value = player.muted ? 0 : level;
  volume.title = player.muted ? 'Muted' : level === 100 ? 'As loud as your device' : `${level}% of your device’s volume`;
  volume.setAttribute('aria-valuetext', volume.title);
  fill(volume);
  setIcon($('mute'), player.muted || !level ? 'muted' : 'volume');
  $('mute').title = player.muted ? 'Unmute' : 'Mute';
  $('mute').setAttribute('aria-label', $('mute').title);
};
// iPhones and iPads only let their own buttons change how loud a page is.
const probe = new Audio();
probe.volume = 0.5;
volume.hidden = probe.volume !== 0.5;
volume.addEventListener('input', () => player.setVolume(Number(volume.value)));
$('mute').addEventListener('click', () => player.toggleMute());

// ---------- Cards about the song ----------

const wide = matchMedia('(min-width: 1001px)');
const artists = new Map(); // what was already looked up
let about = null;

const drawArtist = () => {
  const card = $('artist');
  card.hidden = !about || open !== null;
  if (card.hidden) return;
  const { id, title, subtitle, thumb, description } = about;
  const on = store.isFollowed(id);
  card.replaceChildren(
    h('a', { class: 'portrait', href: browsePath(id), 'aria-label': title }, h('img', { src: thumb.replace(/=w\d+-h\d+/, '=w640-h640'), alt: '', referrerpolicy: 'no-referrer' })),
    h('div', { class: 'about' },
      h('div', { class: 'words' }, h('b', {}, h('a', { href: browsePath(id) }, title)), h('span', {}, subtitle || 'Artist')),
      button(on ? 'Following' : 'Follow', () => store.toggleFollow({ type: 'artist', id, title, subtitle, thumb }), { kind: 'small', 'aria-pressed': String(on) }),
      description && h('p', {}, description)));
};

const loadArtist = async () => {
  const { song } = player;
  const id = song?.type === 'episode' ? null : song?.artists?.find((a) => a.id?.startsWith('UC'))?.id;
  if (about?.id !== id) about = null;
  drawArtist();
  if (!id || about || !wide.matches) return;
  if (!artists.has(id)) artists.set(id, api('browse', { id }).catch(() => { artists.delete(id); return null; }));
  const found = await artists.get(id);
  if (player.song !== song || !found?.title || !found.thumb) return;
  about = { ...found, id };
  drawArtist();
};

const drawCredits = () => {
  const { song } = player;
  const who = song?.type === 'episode' ? [] : song?.artists ?? [];
  $('credits').hidden = open !== null || (who.length < 2 && !song?.album?.name);
  if ($('credits').hidden) return;
  const line = (name, id, role) => h('li', { class: 'words' }, h('b', {}, id ? h('a', { href: browsePath(id) }, name) : name), h('span', {}, role));
  $('credits').replaceChildren(h('h2', {}, 'On this song'), h('ul', {}, who.map((a) => line(a.name, a.id, 'Artist')), song.album?.name ? line(song.album.name, song.album.id, 'Album') : ''));
};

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

// Fingers can't use the browser's own dragging, so the handle follows them itself.
const dragByTouch = (grip, row, key, from) => {
  let start = null;
  let to = from;
  grip.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse') return;
    start = e.clientY;
    grip.setPointerCapture(e.pointerId);
    row.classList.add('held');
  });
  grip.addEventListener('pointermove', (e) => {
    if (start === null) return;
    const by = e.clientY - start;
    row.style.translate = `0 ${by}px`;
    to = Math.max(0, Math.min(player.queue.length - player.index - 2, from + Math.round(by / (row.offsetHeight + 8))));
  });
  for (const end of ['pointerup', 'pointercancel']) {
    grip.addEventListener(end, () => {
      if (start === null) return;
      start = null;
      row.classList.remove('held');
      row.style.translate = '';
      if (end === 'pointerup' && to !== from) player.move(key, to);
    });
  }
};

const drawQueue = () => {
  const ahead = player.queue.slice(player.index + 1, player.index + 101);
  const rows = ahead.map((song, i) => {
    const grip = h('span', { class: 'grip' }, icon('grip'));
    const row = h('li', { draggable: 'true', data: { key: song.key } },
      grip,
      h('button', { type: 'button', class: 'pick', 'aria-label': `Play ${song.title}. Alt and arrow keys move it.`, onclick: () => player.jump(player.index + 1 + i), onkeydown: (e) => {
        if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
        e.preventDefault();
        const to = i + (e.key === 'ArrowUp' ? -1 : 1);
        player.move(song.key, to);
        panel.querySelectorAll('.pick')[Math.max(0, to)]?.focus();
      } }, picture(song), h('span', { class: 'words' }, h('b', {}, song.title), h('span', {}, song.mixed && icon('spark'), song.artists?.map((a) => a.name).join(', ') ?? ''))),
      h('button', { type: 'button', class: 'plain', 'aria-label': `Remove ${song.title} from queue`, onclick: () => player.remove(song.key) }, icon('close')),
      menuButton(`More for ${song.title}`, () => songActions(song, [['Remove from queue', () => player.remove(song.key), 'trash']])));
    dragByTouch(grip, row, song.key, i);
    row.addEventListener('dragstart', (e) => { e.dataTransfer.setData('text/plain', String(song.key)); e.dataTransfer.effectAllowed = 'move'; });
    row.addEventListener('dragover', (e) => { e.preventDefault(); row.classList.add('over'); });
    row.addEventListener('dragleave', () => row.classList.remove('over'));
    row.addEventListener('drop', (e) => { e.preventDefault(); player.move(Number(e.dataTransfer.getData('text/plain')), i); });
    return row;
  });
  const current = player.song && h('li', { class: 'on' }, h('button', { type: 'button', class: 'pick', 'aria-label': player.playing ? 'Pause' : 'Play', onclick: () => player.toggle() }, picture(player.song), h('span', { class: 'words' }, h('b', {}, player.song.title), h('span', {}, player.song.artists?.map((a) => a.name).join(', ') ?? ''))), menuButton('More for this song', () => songActions(player.song)));
  drawTop();
  glide(panel, '.queue li[data-key]', (el) => el.dataset.key, () => panel.replaceChildren(
    h('div', { class: 'head' }, h('h2', {}, 'Up next'), ahead.length > 0 && button('Save', saveQueue, { glyph: 'plus', kind: 'small' }), ahead.length > 0 && button('Clear', () => player.clearAhead(), { kind: 'small' })),
    current && h('ul', { class: 'queue phone-only' }, current),
    ahead.length ? h('ol', { class: 'queue' }, rows) : h('p', { class: 'quiet' }, player.song ? 'Similar songs will follow this one.' : 'Songs you play or queue show up here.')));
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
  const line = words.lines[Math.max(0, at)]?.words || '♪';
  const same = peek.querySelector('b')?.textContent === line;
  peek.replaceChildren(h('small', {}, 'Lyrics'), h('b', {}, line), h('span', {}, words.lines[Math.max(0, at) + 1]?.words ?? ''));
  if (!same) for (const el of [...peek.children].slice(1)) animate(el, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }], 260);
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

const lyricsMenu = () => [
  ['Share lyrics', pickLines, 'share'],
  words.synced && ['Show lines earlier', () => shiftLyrics(0.5), 'back'],
  words.synced && ['Show lines later', () => shiftLyrics(-0.5), 'next'],
  [store.settings.romanize ? 'Hide English letters' : 'Show English letters', () => { store.set({ romanize: !store.settings.romanize }); drawLyrics(); }, 'edit'],
  ['Bigger text', () => { store.set({ lyricSize: Math.min(180, store.settings.lyricSize + 15) }); drawLyrics(); }, 'plus'],
  ['Smaller text', () => { store.set({ lyricSize: Math.max(70, store.settings.lyricSize - 15) }); drawLyrics(); }, 'tune'],
];

const drawLyrics = () => {
  drawTop();
  $('source').textContent = words ? `Source: ${words.source}` : 'No lyrics';
  $('source').disabled = $('card').disabled = !words;
  if (!words) return panel.replaceChildren(h('p', { class: 'quiet' }, missing));
  nodes = words.lines.map((line) => {
    const latin = spoken(line.words);
    const inside = [line.words || '♪', latin && h('small', {}, latin)];
    return words.synced && store.settings.lyricTap
      ? h('button', { type: 'button', class: 'verse', onclick: () => player.seek(line.at - (store.offsets[words.song.id] ?? 0)) }, ...inside)
      : h('p', { class: 'verse' }, ...inside);
  });
  const tools = menuButton('Lyrics options', lyricsMenu);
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
  if (store.settings.lyricFollow) panel.scrollTo({ top: node.offsetTop - panel.clientHeight / 2.6, behavior: document.documentElement.hasAttribute('data-still') ? 'auto' : 'smooth' });
};

// ---------- Layout ----------

const showPanel = (name) => {
  open = name;
  document.body.classList.toggle('open', Boolean(name));
  now.dataset.panel = document.body.dataset.panel = name ?? '';
  panel.hidden = !name;
  drawTop();
  drawPills();
  drawPeek();
  drawArtist();
  drawCredits();
  drawNext();
  if (name === 'queue') { drawQueue(); panel.scrollTop = 0; }
  if (name === 'lyrics') drawLyrics();
  if (name) for (const el of panel.children) animate(el, [{ opacity: 0, translate: '0 18px' }, { opacity: 1, translate: '0 0' }], 300);
};

const setFull = (on) => {
  document.body.classList.toggle('full', on);
  setIcon($('grow'), on ? 'shrink' : 'expand');
  $('grow').title = on ? 'Make the player smaller' : 'Open the full player';
  $('grow').setAttribute('aria-label', $('grow').title);
  if (on && !open) showPanel(words ? 'lyrics' : 'queue');
  if (!on) showPanel(null);
};
// Before moving to a page: on narrow windows lyrics and queue cover it, so they close too.
export const leaveFull = () => {
  if (up()) closePlayer();
  else if (document.body.classList.contains('full')) setFull(false);
  else if (open && matchMedia('(max-width: 1000px)').matches) showPanel(null);
};
export const togglePanel = (name) => {
  if (!phone.matches) return showPanel(open === name ? null : name);
  openPlayer();
  if (!up()) return;
  if (open === name) return history.back();
  const first = !open;
  showPanel(name);
  if (first) mark();
};
export const toggleFull = () => {
  if (!phone.matches) setFull(!document.body.classList.contains('full'));
  else if (up()) history.go(open ? -2 : -1);
  else openPlayer();
};

// ---------- On a phone ----------
// The small player opens into one that fills the screen, and lyrics or the queue open over that. Each is a step in the
// history, so the phone's Back closes them one by one.

const parts = [now, $('bar')];
const up = () => document.body.classList.contains('player-up');
const mark = () => history.pushState({ n: (history.state?.n ?? 0) + 1, sheet: open ? 2 : 1 }, '');
const behind = document.querySelectorAll('.top, .side, main');

const openPlayer = () => {
  if (!phone.matches || !player.song || up()) return;
  document.body.classList.add('player-up');
  for (const el of behind) el.inert = true;
  for (const el of parts) { el.style.translate = ''; animate(el, [{ translate: '0 100vh' }, { translate: '0 0' }], 340); }
  mark();
};

let closing = false;
const closePlayer = async (from = 0) => {
  if (closing) return;
  closing = true;
  const moves = parts.map((el) => animate(el, [{ translate: `0 ${from}px` }, { translate: '0 100vh' }], 240)).filter(Boolean);
  await Promise.allSettled(moves.map((m) => m.finished));
  closing = false;
  for (const el of parts) el.style.translate = '';
  document.body.classList.remove('player-up');
  for (const el of behind) el.inert = false;
  showPanel(null);
  animate($('bar'), [{ opacity: 0, translate: '0 20px' }, { opacity: 1, translate: '0 0' }], 220);
};

/** After Back: closes what is open over the page, and says whether there was anything. */
export const sheetBack = () => {
  const want = history.state?.sheet ?? 0;
  if (up() && !closing) {
    if (want < 1) closePlayer();
    else if (want < 2 && open) showPanel(null);
    return true;
  }
  // A step left behind by a player that was closed another way.
  if (want) history.back();
  return want > 0;
};

// Follows a finger across [el]. [done] gets how far it went, and answers whether that meant something.
const onSwipe = (el, done, moving = () => {}) => {
  let from = null;
  let used = false;
  el.addEventListener('pointerdown', (e) => {
    used = false;
    if (phone.matches && e.isPrimary && !e.target.closest('input, #panel')) from = { x: e.clientX, y: e.clientY, at: Date.now() };
  });
  el.addEventListener('pointermove', (e) => { if (from) moving(e.clientX - from.x, e.clientY - from.y); });
  el.addEventListener('pointerup', (e) => {
    if (!from) return;
    const [x, y] = [e.clientX - from.x, e.clientY - from.y];
    const fast = Date.now() - from.at < 300 ? 2 : 1;
    from = null;
    used = done(x, y, fast) || Math.hypot(x, y) > 12;
  });
  el.addEventListener('pointercancel', () => { from = null; done(0, 0, 1); });
  el.addEventListener('click', (e) => { if (used) { e.preventDefault(); e.stopPropagation(); } used = false; }, true);
};
const sideways = (x, y, fast) => {
  if (Math.abs(x) * fast < 90 || Math.abs(x) < Math.abs(y) * 1.5 || player.guest) return false;
  if (x < 0) player.next(); else player.previous();
  return true;
};

const startPhone = () => {
  const bar = $('bar');
  bar.addEventListener('click', (e) => {
    if (!phone.matches || up() || startedIn(e, 'button, input')) return;
    e.preventDefault();
    openPlayer();
  });
  onSwipe(bar, (x, y, fast) => {
    if (up()) return false;
    if (y * fast < -60 && Math.abs(y) > Math.abs(x)) { openPlayer(); return true; }
    return sideways(x, y, fast);
  });
  onSwipe(now, (x, y, fast) => {
    if (!up()) return false;
    if (!open && sideways(x, y, fast)) { for (const el of parts) el.style.translate = ''; return true; }
    if (y * fast > 160 && y > Math.abs(x)) { history.go(open ? -2 : -1); return true; }
    for (const el of parts) { if (el.style.translate) animate(el, [{ translate: el.style.translate }, { translate: '0 0' }], 200); el.style.translate = ''; }
    return false;
  }, (x, y) => { if (up() && !closing && y > 8 && y > Math.abs(x)) for (const el of parts) el.style.translate = `0 ${y}px`; });
  for (const id of ['shut', 'fold']) $(id).addEventListener('click', () => history.back());
  $('shut').append(icon('open'));
  $('fold').append(icon('open'));
  $('behind').append(icon('info'));
  $('source').addEventListener('click', () => openMenu($('source'), lyricsMenu()));
  $('card').append(icon('share'), 'Share card');
  $('card').addEventListener('click', pickLines);
  $('menu-pill').append(moreButton());
  phone.addEventListener('change', () => {
    document.body.classList.remove('player-up', 'full');
    for (const el of behind) el.inert = false;
    showPanel(null);
  });
  if (history.state?.sheet) history.replaceState({ n: history.state.n }, '');
};

const moreButton = () => menuButton('More for this song', () => [
  ...(player.song ? songActions(player.song) : []),
  [`Speed ${store.settings.rate}×`, () => setTimeout(rates), 'tune'],
]);

// YouTube draws its title, logo and buttons over the picture whenever the mouse moves on it. So a click pauses or plays
// here, and YouTube only gets the mouse while the song isn't moving, which is when "Skip ad" may be waiting, or in the
// player of someone who chose to pick the quality.
const handOver = (on = true) => { screen.classList.toggle('hands-on', on); drawIdle(); };
const calmScreen = () => {
  let position = 0;
  let movedAt = 0;
  let loading = false;
  const choosing = () => store.settings.quality === 'choose' && (!phone.matches || up());
  player.addEventListener('time', () => {
    if (player.position === position) return;
    position = player.position;
    movedAt = Date.now();
    if (player.playing && screen.classList.contains('hands-on') && !choosing()) handOver(false);
  });
  player.addEventListener('state', () => { if (player.loading && !loading) movedAt = Date.now(); loading = player.loading; });
  screen.addEventListener('click', () => {
    if (!player.song || screen.classList.contains('hands-on')) return;
    const stuck = (player.loading || player.playing) && Date.now() - movedAt > 3000;
    if (player.started && (stuck || choosing())) handOver();
    else player.toggle();
  });
  screen.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') handOver(false); });
  document.addEventListener('pointerdown', (e) => { if (!screen.contains(e.target)) handOver(false); });
};

export const startNowPlaying = () => {
  calmScreen();
  $('small').append(icon('mini'));
  $('small').hidden = !canMini;
  $('small').addEventListener('click', toggleMini);
  $('grow').addEventListener('click', toggleFull);
  $('peek').addEventListener('click', () => togglePanel('lyrics'));
  $('sleep').addEventListener('click', sleepDialog);
  $('extra').append(moreButton());
  startPhone();
  onSleepChange(drawPills);
  wide.addEventListener('change', loadArtist);
  onStore((what) => { if (what === 'artists' || what === 'full') drawArtist(); });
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
