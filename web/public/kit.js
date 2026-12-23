// The pieces every page is made of: covers, song rows, cards, menus and shelves.
import { similar } from './similar.js';
import { api, player } from './player.js';
import { store } from './store.js';
import { browsePath, go, refresh } from './nav.js';
import { animate, askName, clock, glide, h, icon, openDialog, openMenu, phone, pop, startedIn, toast } from './ui.js';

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
    const asked = Date.now();
    img.addEventListener('load', () => { if (Date.now() - asked > 80) animate(img, [{ opacity: 0 }, { opacity: 1 }], 220); }, { once: true });
    img.addEventListener('error', () => { img.remove(); initial(box, item); });
    box.append(img);
  } else initial(box, item);
  return box;
};

/** A playlist's own picture, or its first four covers. */
export const playlistArt = (p, extra = '') => {
  if (p.cover) return picture({ thumb: p.cover }, extra);
  const thumbs = [...new Map(p.songs.slice(0, 40).filter((s) => s.thumb).map((s) => [s.album?.id ?? s.thumb, s])).values()];
  if (thumbs.length >= 4) return h('span', { class: `art mosaic ${extra}` }, thumbs.slice(0, 4).map((s) => h('img', { src: cover(s), alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })));
  return thumbs.length ? picture(thumbs[0], extra) : h('span', { class: `art tile mint ${extra}` }, icon('list'));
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
export const like = (song) => {
  const liked = store.toggleLike(song);
  for (const b of document.querySelectorAll(`[data-like="${song.id}"], #big .likes[data-of="${song.id}"]`)) {
    pop(b.firstElementChild, liked ? 0.3 : 0.7);
    if (liked) animate(b, [{ outline: '3px solid var(--heart)', outlineOffset: '-6px' }, { outline: '3px solid transparent', outlineOffset: '9px' }], 450);
  }
  toast(liked ? 'Added to liked songs' : 'Removed from liked songs', () => store.toggleLike(song));
};

export const newPlaylist = async (songs = []) => {
  const name = await askName('New playlist', 'Create');
  if (!name) return;
  const { id } = store.createPlaylist(name, songs);
  if (songs.length) toast(`Added to ${name}`);
  else go(`/playlist/${id}`);
};

export const pickPlaylist = (...songs) => {
  if (!store.playlists.length) return newPlaylist(songs);
  const close = openDialog('Add to playlist', store.playlists.length > 7 && h('input', { type: 'search', placeholder: 'Find a playlist', 'aria-label': 'Find a playlist', oninput: (e) => {
    const q = e.target.value.trim().toLowerCase();
    for (const b of document.querySelectorAll('#dialog [data-name]')) b.hidden = !b.dataset.name.includes(q);
  } }), h('div', { class: 'choices' },
    h('button', { type: 'button', onclick: () => { close(); newPlaylist(songs); } }, icon('plus'), 'New playlist'),
    store.playlists.map((p) => h('button', { data: { name: p.name.toLowerCase() }, type: 'button', onclick: () => {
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

export const copy = (text, message) => navigator.clipboard.writeText(text).then(() => toast(message), () => toast('Copying is blocked in this browser'));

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

const pickArtist = (artists) => {
  const close = openDialog('Go to artist', h('div', { class: 'choices' }, artists.map((a) => h('button', { type: 'button', onclick: () => { close(); go(browsePath(a.id)); } }, icon('person'), a.name))));
};

export const songActions = (song, extra = []) => {
  const artists = song.artists?.filter((a) => a.id) ?? [];
  const artist = artists[0];
  const isEpisode = song.type === 'episode';
  return [
    room.suggest && ['Suggest to host', () => room.suggest(song), 'people'],
    !room.suggest && ['Play next', () => { player.playNext(song); toast('Plays next'); }, 'next'],
    !room.suggest && ['Add to queue', () => { player.add(song); toast('Added to queue'); }, 'list'],
    ['Add to playlist', () => pickPlaylist(song), 'plus'],
    !isEpisode && [store.isLiked(song.id) ? 'Remove from liked songs' : 'Add to liked songs', () => like(song), 'heart'],
    !isEpisode && ['Start radio', () => radio(song), 'radio'],
    isEpisode && [store.isEpisodeSaved(song.id) ? 'Remove from saved' : 'Save for later', () => toast(store.toggleEpisode(song) ? 'Saved for later' : 'Removed from saved'), 'clock'],
    [store.isPinned(song.id) ? 'Unpin from speed dial' : 'Pin to speed dial', () => toast(store.togglePin(song) ? 'Pinned to speed dial' : 'Unpinned'), 'pin'],
    artist && [isEpisode ? 'View podcast' : 'Go to artist', () => (artists.length > 1 && !isEpisode ? pickArtist(artists) : go(browsePath(artist.id))), isEpisode ? 'podcast' : 'person'],
    song.album?.id && ['Go to album', () => go(browsePath(song.album.id)), 'library'],
    !isEpisode && ['Behind the song', () => go(`/song/${song.id}`), 'info'],
    ['Share', () => share(song), 'share'],
    artist && !isEpisode && [`Block ${artist.name}`, () => block(artist), 'block'],
    !isEpisode && [store.isAside(song.id) ? 'Use for suggestions again' : 'Leave out of suggestions', () => toast(store.toggleAside(song) ? 'This song won’t steer what Baaja suggests' : 'Back in your suggestions', () => store.toggleAside(song)), 'spark'],
    ['Not interested', () => hide(song), 'hide'],
    ...extra,
  ].filter(Boolean);
};

export const menuButton = (label, entries) => {
  const owner = h('button', { type: 'button', class: 'plain', 'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: () => openMenu(owner, entries()) }, icon('more'));
  return owner;
};

/** The kind of a dragged song. */
export const DRAG = 'application/x-baaja-song';

// Playing a row starts the whole list there, or pauses it when it is already on.
const playRow = (songs, at, from) => (player.song?.id === songs[at].id ? player.toggle() : player.play(songs, at, { from }));

export const songRow = (songs, at, { number, extra, from, onpick } = {}) => {
  const song = songs[at];
  // On a phone the whole row is the button.
  const tap = (e) => {
    if (!phone.matches || startedIn(e, 'button, label, input')) return;
    e.preventDefault();
    if (onpick) e.currentTarget.querySelector('input').click();
    else playRow(songs, at, from);
  };
  return h('li', { class: 'row', data: { song: song.id }, onclick: tap, draggable: 'true', ondragstart: (e) => { e.dataTransfer.setData(DRAG, JSON.stringify(song)); e.dataTransfer.effectAllowed = 'copy'; }, ondblclick: (e) => { if (!e.target.closest('button,a,label')) playRow(songs, at, from); } },
    onpick
      ? h('label', { class: 'cover' }, h('input', { type: 'checkbox', 'aria-label': `Select ${song.title}`, onchange: (e) => onpick(song, e.target.checked) }), picture(song))
      : h('button', { type: 'button', class: 'cover', 'aria-label': `Play ${song.title}`, onclick: () => playRow(songs, at, from) },
        number ? h('span', { class: 'num' }, String(at + 1)) : picture(song), h('span', { class: 'go' }, icon('play'))),
    h('div', { class: 'words' },
      h('b', {}, song.title, song.explicit && h('abbr', { title: 'Explicit' }, 'E')),
      h('span', {}, people(song), song.duration ? h('i', { class: 'len' }, ` • ${clock(song.duration)}`) : '')),
    h('span', { class: 'album' }, song.album?.id ? h('a', { href: browsePath(song.album.id) }, song.album.name) : song.album?.name ?? ''),
    h('span', { class: 'added' }, song.at ? new Date(song.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : ''),
    likeButton(song),
    h('span', { class: 'time' }, song.duration ? clock(song.duration) : ''),
    menuButton(`More for ${song.title}`, () => songActions(song, extra?.(song))));
};

export const songList = (songs, options = {}) =>
  h('ol', { class: `songs${options.compact ? ' compact' : ''}` }, songs.slice(0, options.limit).map((_, i) => songRow(songs, i, options)));

/** Switches every list of songs between rows with covers and thin rows. */
const rowsButton = () => {
  const el = h('button', { type: 'button', class: 'plain', 'aria-label': 'Thin rows', title: 'Thin rows', 'aria-pressed': String(store.settings.slimRows), onclick: () => { store.set({ slimRows: !store.settings.slimRows }); el.setAttribute('aria-pressed', String(store.settings.slimRows)); drawRows(); } }, icon('rows'));
  return el;
};
export const drawRows = () => document.body.classList.toggle('slim-rows', store.settings.slimRows);

let kept = null;
/** A list with search, sorting and picking several songs at once. [remove] adds "Remove" for the picked ones. */
export const songTable = (all, { sorts = true, dated = false, remove, removeLabel = 'Remove', ...options } = {}) => {
  // Redrawing the same page, after a like for example, keeps what was typed and sorted.
  const same = kept?.path === location.pathname && kept.holder.isConnected;
  let { query, order, down } = same ? kept : { query: '', order: 'added', down: false };
  let shown = all;
  let picking = false;
  const picked = new Map();
  const holder = h('div', { class: dated ? 'dated' : '' });
  const remember = () => { kept = { path: location.pathname, holder, query, order, down }; };
  const bar = h('div', { class: 'picked', hidden: true });
  const compare = { title: (a, b) => a.title.localeCompare(b.title), artist: (a, b) => names(a).localeCompare(names(b)), length: (a, b) => (a.duration ?? 0) - (b.duration ?? 0),
    album: (a, b) => (a.album?.name ?? '\uffff').localeCompare(b.album?.name ?? '\uffff'), newest: (a, b) => (b.at ?? 0) - (a.at ?? 0) };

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
    if (order === 'reverse' || down) songs = songs.reverse();
    shown = songs;
    remember();
    holder.replaceChildren(sorts && all.length > 2 ? columns() : '', songs.length ? songList(songs, { ...options, onpick: picking && ((song, on) => { on ? picked.set(song.id, song) : picked.delete(song.id); drawBar(); }) }) : h('p', { class: 'quiet' }, 'No songs match that.'));
    for (const [i, input] of [...holder.querySelectorAll('input[type="checkbox"]')].entries()) input.checked = picked.has(songs[i].id);
    drawBar();
    markCurrent();
  };
  const sortBy = (value) => { down = order === value && !down; order = value; glide(holder, '.songs .row', (el) => el.dataset.song, draw); const pick = tools.querySelector('select'); if (pick) pick.value = value; holder.querySelector(`[data-by="${value}"]`)?.focus(); };
  const columns = () => h('div', { class: 'row columns' }, h('span'), ...[['title', 'Title', ''], ['album', 'Album', 'album'], ['newest', 'Added', 'added'], null, ['length', 'Length', 'time']].map((c) => (c
    ? h('button', { type: 'button', class: c[2], data: { by: c[0] }, 'aria-label': `Sort by ${c[1].toLowerCase()}`, onclick: () => sortBy(c[0]) }, c[0] === 'length' ? icon('clock') : c[1], order === c[0] && h('i', { class: down ? 'up' : '' }, icon('open')))
    : h('span'))));
  const setPicking = (on) => { picking = on; picked.clear(); draw(); };
  const tools = h('div', { class: 'filterbar' });
  tools.append(...[
    all.length > 8 && h('input', { type: 'search', placeholder: 'Find in this list', 'aria-label': 'Find in this list', value: query, oninput: (e) => { query = e.target.value; draw(); } }),
    sorts && all.length > 2 && h('select', { 'aria-label': 'Sort by', onchange: (e) => { order = e.target.value; down = false; glide(holder, '.songs .row', (el) => el.dataset.song, draw); } },
      [['added', 'Default order'], ['reverse', 'Reversed'], ['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['length', 'Length'], ...(dated ? [['newest', 'Recently added']] : [])].map(([value, label]) => h('option', { value, selected: value === order }, label))),
    button('Select', () => setPicking(!picking), { glyph: 'check', kind: 'small' }), rowsButton()].filter(Boolean));
  draw();
  return h('div', { class: 'table' }, tools, bar, holder);
};

/** Pin and folder, for things in the library. */
export const placeActions = (item) => [
  [item.pinned ? 'Unpin from the top' : 'Pin to the top of your library', () => { store.edit(item.id, { pinned: item.pinned ? undefined : true }); toast(item.pinned ? 'Unpinned' : 'Pinned to the top of your library'); }, 'pin'],
  ['Move to folder', () => pickFolder(item), 'folder'],
];

const pickFolder = (item) => {
  const move = (folder) => { store.edit(item.id, { folder: folder?.id }); toast(folder ? `Moved to ${folder.name}` : 'Moved out of the folder'); close(); };
  const close = openDialog('Move to folder', h('div', { class: 'choices' },
    h('button', { type: 'button', onclick: async () => { close(); const name = await askName('New folder', 'Create', '', 'Folder name'); if (name) move(store.createFolder(name)); } }, icon('plus'), 'New folder'),
    item.folder && h('button', { type: 'button', onclick: () => move(null) }, icon('out'), 'Out of its folder'),
    store.folders.filter((f) => f.id !== item.folder).map((f) => h('button', { type: 'button', onclick: () => move(f) }, icon('folder'), f.name))));
};

export const itemActions = (item) => [
  item.type !== 'artist' && ['Play', () => playPage(item), 'play'],
  item.type !== 'artist' && ['Add to queue', async () => { const songs = await pageSongs(item); if (songs?.length) { player.add(...songs); toast('Added to queue'); } }, 'list'],
  ...(store.isSaved(item.id) || store.isFollowed(item.id) ? placeActions([...store.saved, ...store.artists].find((i) => i.id === item.id)) : []),
  [store.isPinned(item.id) ? 'Unpin from speed dial' : 'Pin to speed dial', () => toast(store.togglePin(item) ? 'Pinned to speed dial' : 'Unpinned'), 'pin'],
  item.type === 'artist'
    ? [store.isFollowed(item.id) ? 'Unfollow' : 'Follow', () => toast(store.toggleFollow(item) ? `Following ${item.title}` : `Unfollowed ${item.title}`), 'person']
    : [store.isSaved(item.id) ? 'Remove from library' : 'Save to library', () => toast(store.toggleSaved(item) ? 'Saved to library' : 'Removed from library'), 'library'],
  ['Copy link', () => copy(`${location.origin}${browsePath(item.id)}`, 'Link copied'), 'share'],
  item.type === 'artist' && [`Block ${item.title}`, () => block(item), 'block'],
  ['Hide from Home', () => hide(item), 'hide'],
];
const cardMenu = (item) => menuButton(`More for ${item.title}`, () => itemActions(item));

const pageSongs = async (item) => {
  try {
    const songs = (await api('browse', { id: item.id })).sections.flatMap((s) => s.items).filter(isTrack);
    if (!songs.length) toast('Nothing to play there');
    return songs;
  } catch (error) {
    toast(error.message);
  }
};

/** Plays an album, playlist or podcast without opening it. */
export const playPage = async (item, shuffle = false) => {
  const all = await pageSongs(item);
  // An artist's page also lists videos and covers, so the filters apply there.
  const kept = item.type === 'artist' ? store.allowed(all ?? []) : [];
  const songs = kept.length ? kept : all;
  if (songs?.length) player.play(songs, shuffle ? -1 : 0, { shuffle, from: item.title });
};

export const card = (item) => h('div', { class: 'card' }, h('a', { href: browsePath(item.id) }, picture(item), h('b', {}, item.title), h('span', {}, item.subtitle ?? '')), h('button', { type: 'button', class: 'quick', 'aria-label': `Play ${item.title}`, onclick: () => playPage(item) }, icon('play')), cardMenu(item));

export const heading = (title, ...tools) => h('div', { class: 'head' }, h('h2', {}, title), ...tools);

const seeAll = (link) => link && h('a', { class: 'more', href: browsePath(link.id, link.params) }, h('span', {}, 'See all'), icon('forward'));

/** A titled group of songs and cards. [own] shows things from the person's library whatever the filters hide. */
export const section = ({ title, items = [], limit, link, text, own = false }) => {
  if (text) return h('section', {}, heading(title), h('details', { class: 'about' }, h('summary', {}, text.slice(0, 160), text.length > 160 && '…'), h('p', {}, text)));
  const shown = own ? items : store.allowed(items);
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

export const hero = ({ title, subtitle, description, thumb, type, art }, ...tools) =>
  h('header', { class: 'hero' }, art ?? picture({ thumb, type }, 'big'),
    h('div', {}, h('h1', {}, title), subtitle && h('p', {}, subtitle),
      description && h('details', {}, h('summary', {}, 'About'), h('p', {}, description)),
      h('div', { class: 'tools' }, ...tools)));

export const markCurrent = () => {
  const id = player.song?.id;
  for (const row of document.querySelectorAll('[data-song]')) {
    const current = row.dataset.song === id;
    row.classList.toggle('current', current);
    const go = row.querySelector('.go');
    const on = current && player.playing;
    if (!go || (go.dataset.on === String(on))) continue;
    go.dataset.on = on;
    go.replaceChildren(icon(on ? 'pause' : 'play'), on ? h('span', { class: 'bars' }, h('i'), h('i'), h('i')) : '');
  }
};
