// The pieces every page is made of: covers, song rows, cards, menus and shelves.
import { similar } from './similar.js';
import { api, player } from './player.js';
import { store } from './store.js';
import { browsePath, go, refresh } from './nav.js';
import { askName, clock, h, icon, openDialog, openMenu, toast } from './ui.js';

export const isTrack = (item) => item.type === 'song' || item.type === 'episode';

// Song covers are shown small, so ask for a small picture.
const cover = (item) => (item.type === 'song' && item.thumb ? item.thumb.replace(/=w\d+-h\d+/, '=w226-h226') : item.thumb);

const COLORS = ['yellow', 'mint', 'pink', 'blue'];
// Artists without a photo get their first letter, like in the phone app.
const initial = (box, item) => {
  if (item.type !== 'artist' || !item.title) return;
  box.classList.add('letter-art', COLORS[item.title.length % 4]);
  box.textContent = [...item.title][0].toUpperCase();
};

export const picture = (item, extra = '') => {
  const box = h('span', { class: `art ${item.type === 'artist' ? 'round-art' : ''} ${extra}` });
  if (item.thumb) {
    const img = h('img', { src: extra === 'big' ? item.thumb : cover(item), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => { img.remove(); initial(box, item); });
    box.append(img);
  } else initial(box, item);
  return box;
};

export const names = (song) => (song.artists ?? []).map((a) => a.name).join(', ');

export const people = (song) => {
  const out = (song.artists ?? []).flatMap((a, i) => [i ? ', ' : null, a.id ? h('a', { href: browsePath(a.id) }, a.name) : a.name]).filter(Boolean);
  return out.length ? out : [song.subtitle ?? ''];
};

export const button = (label, action, { glyph, kind = '', ...props } = {}) =>
  h('button', { type: 'button', class: `pill ${kind}`, onclick: action, ...props }, glyph && icon(glyph), label);

export const likeButton = (song) => {
  const liked = store.isLiked(song.id);
  return h('button', {
    type: 'button', class: `plain like${liked ? ' on' : ''}`, data: { like: song.id }, 'aria-pressed': String(liked), 'aria-label': `Like ${song.title}`,
    onclick: () => like(song),
  }, icon('heart', liked));
};
export const like = (song) => toast(store.toggleLike(song) ? 'Added to liked songs' : 'Removed from liked songs', () => store.toggleLike(song));

export const newPlaylist = async (songs = []) => {
  const name = await askName('New playlist', 'Create');
  if (!name) return;
  const { id } = store.createPlaylist(name, songs);
  if (songs.length) toast(`Added to ${name}`);
  else go(`/playlist/${id}`);
};

export const pickPlaylist = (...songs) => {
  if (!store.playlists.length) return newPlaylist(songs);
  const close = openDialog('Add to playlist', h('div', { class: 'choices' },
    h('button', { type: 'button', onclick: () => { close(); newPlaylist(songs); } }, icon('plus'), 'New playlist'),
    store.playlists.map((p) => h('button', { type: 'button', onclick: () => {
      toast(store.addTo(p.id, ...songs) ? `Added to ${p.name}` : `Already in ${p.name}`);
      close();
    } }, icon('list'), p.name))));
};

export const radio = async (song) => {
  try {
    const items = await similar(song);
    player.play([song, ...store.allowed(items).filter((s) => s.id !== song.id)], 0, { shuffle: false, from: `${song.title} radio` });
  } catch (error) {
    toast(error.message);
  }
};

const copy = (text, message) => navigator.clipboard.writeText(text).then(() => toast(message), () => toast('Copying is blocked in this browser'));

export const share = (song) => {
  const here = `${location.origin}/song/${song.id}`;
  const close = openDialog('Share', h('p', { class: 'quiet' }, `${song.title}${names(song) && ` by ${names(song)}`}`), h('div', { class: 'choices' },
    ...[
      ['Copy Baaja link', () => copy(here, 'Link copied'), 'share'],
      ['Copy YouTube Music link', () => copy(`https://music.youtube.com/watch?v=${song.id}`, 'Link copied'), 'radio'],
      navigator.share && ['More ways to share', () => navigator.share({ title: song.title, text: names(song), url: here }).catch(() => {}), 'people'],
    ].filter(Boolean).map(([label, action, glyph]) => h('button', { type: 'button', onclick: () => { action(); close(); } }, icon(glyph), label))));
};

// Set by the Listen Together page while you are a guest in a room.
export const room = { suggest: null };

export const block = (artist) => {
  store.toggleBlocked({ id: artist.id, title: artist.name ?? artist.title, thumb: artist.thumb });
  toast(`${artist.name ?? artist.title} blocked. Undo in Settings`, () => { store.toggleBlocked(artist); refresh(); });
  refresh();
};
export const hide = (item) => {
  store.toggleHidden(item);
  toast(`Hidden. You’ll see less like this`, () => { store.toggleHidden(item); refresh(); });
  refresh();
};

export const songActions = (song, extra = []) => {
  const artist = song.artists?.find((a) => a.id);
  const isEpisode = song.type === 'episode';
  return [
    room.suggest && ['Suggest to host', () => room.suggest(song), 'people'],
    !room.suggest && ['Play next', () => { player.playNext(song); toast('Plays next'); }, 'next'],
    !room.suggest && ['Add to queue', () => { player.add(song); toast('Added to queue'); }, 'list'],
    ['Add to playlist', () => pickPlaylist(song), 'plus'],
    !isEpisode && ['Start radio', () => radio(song), 'radio'],
    isEpisode && [store.isEpisodeSaved(song.id) ? 'Remove from saved' : 'Save for later', () => toast(store.toggleEpisode(song) ? 'Saved for later' : 'Removed from saved'), 'clock'],
    [store.isPinned(song.id) ? 'Unpin from speed dial' : 'Pin to speed dial', () => toast(store.togglePin(song) ? 'Pinned to speed dial' : 'Unpinned'), 'pin'],
    artist && [isEpisode ? 'View podcast' : 'Go to artist', () => go(browsePath(artist.id)), isEpisode ? 'podcast' : 'person'],
    song.album?.id && ['Go to album', () => go(browsePath(song.album.id)), 'library'],
    !isEpisode && ['Behind the song', () => go(`/song/${song.id}`), 'info'],
    ['Share', () => share(song), 'share'],
    artist && !isEpisode && [`Block ${artist.name}`, () => block(artist), 'block'],
    ['Not interested', () => hide(song), 'hide'],
    ...extra,
  ].filter(Boolean);
};

export const menuButton = (label, entries) => {
  const owner = h('button', { type: 'button', class: 'plain', 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => openMenu(owner, entries()) }, icon('more'));
  return owner;
};

// Playing a row starts the whole list there, or pauses it when it is already on.
const playRow = (songs, at, from) => (player.song?.id === songs[at].id ? player.toggle() : player.play(songs, at, { from }));

export const songRow = (songs, at, { number, extra, from, onpick } = {}) => {
  const song = songs[at];
  return h('li', { class: 'row', data: { song: song.id }, ondblclick: (e) => { if (!e.target.closest('button,a,label')) playRow(songs, at, from); } },
    onpick
      ? h('label', { class: 'cover' }, h('input', { type: 'checkbox', 'aria-label': `Select ${song.title}`, onchange: (e) => onpick(song, e.target.checked) }), picture(song))
      : h('button', { type: 'button', class: 'cover', 'aria-label': `Play ${song.title}`, onclick: () => playRow(songs, at, from) },
        number ? h('span', { class: 'num' }, String(at + 1)) : picture(song), h('span', { class: 'go' }, icon('play'))),
    h('div', { class: 'words' },
      h('b', {}, song.title, song.explicit && h('abbr', { title: 'Explicit' }, 'E')),
      h('span', {}, people(song))),
    h('span', { class: 'album' }, song.album?.id ? h('a', { href: browsePath(song.album.id) }, song.album.name) : song.album?.name ?? ''),
    likeButton(song),
    h('span', { class: 'time' }, song.duration ? clock(song.duration) : ''),
    menuButton(`More for ${song.title}`, () => songActions(song, extra?.(song))));
};

export const songList = (songs, options = {}) =>
  h('ol', { class: `songs${options.compact ? ' compact' : ''}` }, songs.slice(0, options.limit).map((_, i) => songRow(songs, i, options)));

let kept = null;
/** A list with search, sorting and picking several songs at once. [remove] adds "Remove" for the picked ones. */
export const songTable = (all, { sorts = true, remove, removeLabel = 'Remove', ...options } = {}) => {
  // Redrawing the same page, after a like for example, keeps what was typed and sorted.
  const same = kept?.path === location.pathname && kept.holder.isConnected;
  let { query, order } = same ? kept : { query: '', order: 'added' };
  let shown = all;
  let picking = false;
  const picked = new Map();
  const holder = h('div');
  const remember = () => { kept = { path: location.pathname, holder, query, order }; };
  const bar = h('div', { class: 'picked', hidden: true });
  const compare = { title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => names(a).localeCompare(names(b)), length: (a, b) => (a.duration ?? 0) - (b.duration ?? 0) };

  const drawBar = () => {
    const songs = [...picked.values()];
    bar.hidden = !picking;
    const act = (label, glyph, action) => button(label, () => { action(songs); setPicking(false); }, { glyph, kind: 'small', disabled: !songs.length });
    bar.replaceChildren(h('b', {}, `${songs.length} selected`),
      button(shown.every((s) => picked.has(s.id)) ? 'Select none' : 'Select all', () => { const every = !shown.every((s) => picked.has(s.id)); picked.clear(); if (every) shown.forEach((s) => picked.set(s.id, s)); draw(); }, { kind: 'small' }),
      act('Play', 'play', (s) => player.play(s, 0, { shuffle: false })), act('Play next', 'next', (s) => { player.playNext(...s); toast('Plays next'); }), act('Queue', 'list', (s) => { player.add(...s); toast('Added to queue'); }),
      act('Playlist', 'plus', (s) => pickPlaylist(...s)), act('Like', 'heart', (s) => { s.filter((x) => !store.isLiked(x.id)).forEach((x) => store.toggleLike(x)); toast('Added to liked songs'); }),
      ...(remove ? [act(removeLabel, 'trash', remove)] : []), button('Done', () => setPicking(false), { kind: 'small' }));
  };
  const draw = () => {
    const wanted = query.toLowerCase();
    let songs = wanted ? all.filter((s) => `${s.title} ${names(s)} ${s.album?.name ?? ''}`.toLowerCase().includes(wanted)) : [...all];
    if (compare[order]) songs.sort(compare[order]);
    if (order === 'reverse') songs = songs.reverse();
    shown = songs;
    remember();
    holder.replaceChildren(songs.length ? songList(songs, { ...options, onpick: picking && ((song, on) => { on ? picked.set(song.id, song) : picked.delete(song.id); drawBar(); }) }) : h('p', { class: 'quiet' }, 'No songs match that.'));
    for (const [i, input] of [...holder.querySelectorAll('input[type="checkbox"]')].entries()) input.checked = picked.has(songs[i].id);
    drawBar();
    markCurrent();
  };
  const setPicking = (on) => { picking = on; picked.clear(); draw(); };
  const tools = h('div', { class: 'filterbar' },
    all.length > 8 && h('input', { type: 'search', placeholder: 'Find in this list', 'aria-label': 'Find in this list', value: query, oninput: (e) => { query = e.target.value; draw(); } }),
    sorts && all.length > 2 && h('select', { 'aria-label': 'Sort by', onchange: (e) => { order = e.target.value; draw(); } },
      [['added', 'Default order'], ['reverse', 'Reversed'], ['title', 'Title'], ['artist', 'Artist'], ['length', 'Length']].map(([value, label]) => h('option', { value, selected: value === order }, label))),
    button('Select', () => setPicking(!picking), { glyph: 'check', kind: 'small' }));
  draw();
  return h('div', {}, tools, bar, holder);
};

const cardMenu = (item) => menuButton(`More for ${item.title}`, () => [
  item.type !== 'artist' && ['Play', () => playPage(item), 'play'],
  [store.isPinned(item.id) ? 'Unpin from speed dial' : 'Pin to speed dial', () => toast(store.togglePin(item) ? 'Pinned to speed dial' : 'Unpinned'), 'pin'],
  item.type === 'artist'
    ? [store.isFollowed(item.id) ? 'Unfollow' : 'Follow', () => toast(store.toggleFollow(item) ? `Following ${item.title}` : `Unfollowed ${item.title}`), 'person']
    : [store.isSaved(item.id) ? 'Remove from library' : 'Save to library', () => toast(store.toggleSaved(item) ? 'Saved to library' : 'Removed from library'), 'library'],
  item.type === 'artist' && [`Block ${item.title}`, () => block(item), 'block'],
  ['Hide from Home', () => hide(item), 'hide'],
]);

/** Plays an album, playlist or podcast without opening it. */
export const playPage = async (item, shuffle = false) => {
  try {
    const songs = (await api('browse', { id: item.id })).sections.flatMap((s) => s.items).filter(isTrack);
    if (songs.length) player.play(songs, shuffle ? -1 : 0, { shuffle, from: item.title });
    else toast('Nothing to play there');
  } catch (error) {
    toast(error.message);
  }
};

export const card = (item) => h('div', { class: 'card' }, h('a', { href: browsePath(item.id) }, picture(item), h('b', {}, item.title), h('span', {}, item.subtitle ?? '')), h('button', { type: 'button', class: 'quick', 'aria-label': `Play ${item.title}`, onclick: () => playPage(item) }, icon('play')), cardMenu(item));

export const heading = (title, ...tools) => h('div', { class: 'head' }, h('h2', {}, title), ...tools);

const seeAll = (link) => link && h('a', { class: 'more', href: browsePath(link.id, link.params) }, 'See all');

export const section = ({ title, items = [], limit, link, text }) => {
  if (text) return h('section', {}, heading(title), h('details', { class: 'about' }, h('summary', {}, text.slice(0, 160), text.length > 160 && '…'), h('p', {}, text)));
  const shown = store.allowed(items);
  const songs = shown.filter(isTrack);
  const rest = shown.filter((i) => !isTrack(i));
  if (!shown.length) return null;
  return h('section', {},
    title && heading(title, songs.length > 1 && button('Play all', () => player.play(songs, 0, { shuffle: false, from: title }), { glyph: 'play', kind: 'small' }), seeAll(link)),
    songs.length > 0 && songList(songs, { compact: songs.length > 3 && Boolean(title), limit, from: title }),
    rest.length > 0 && h('div', { class: 'shelf' }, rest.map(card)));
};

export const chips = (options, chosen, onpick, label) =>
  h('div', { class: 'chips', role: 'group', 'aria-label': label }, options.map(([value, name]) =>
    h('button', { type: 'button', class: 'chip', 'aria-pressed': String(value === chosen), onclick: () => onpick(value) }, name)));

export const empty = (title, body, action) => h('div', { class: 'empty' }, h('h2', {}, title), h('p', {}, body), action);

export const playButtons = (songs, from) => [
  button('Play', () => player.play(songs(), 0, { shuffle: false, from }), { glyph: 'play', kind: 'primary' }),
  button('Shuffle', () => player.play(songs(), -1, { shuffle: true, from }), { glyph: 'shuffle' }),
];

export const hero = ({ title, subtitle, description, thumb, type }, ...tools) =>
  h('header', { class: 'hero' }, picture({ thumb, type }, 'big'),
    h('div', {}, h('h1', {}, title), subtitle && h('p', {}, subtitle),
      description && h('details', {}, h('summary', {}, 'About'), h('p', {}, description)),
      h('div', { class: 'tools' }, ...tools)));

export const markCurrent = () => {
  const id = player.song?.id;
  for (const row of document.querySelectorAll('[data-song]')) {
    const current = row.dataset.song === id;
    row.classList.toggle('current', current);
    row.querySelector('.go')?.replaceChildren(icon(current && player.playing ? 'pause' : 'play'));
  }
};
