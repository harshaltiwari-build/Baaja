// Your library, beside every page: search, sorting, views, folders and pins.
import { player } from './player.js';
import { store } from './store.js';
import { browsePath, go } from './nav.js';
import { DRAG, itemActions, menuButton, newPlaylist, picture, playlistArt, playPage } from './kit.js';
import { playlistActions } from './playlists.js';
import { askName, confirm, h, icon, openMenu, toast } from './ui.js';

const KINDS = { playlist: 'Playlist', album: 'Album', artist: 'Artist', podcast: 'Podcast' };
export const SORTS = [['recent', 'Recents'], ['added', 'Recently added'], ['name', 'Alphabetical'], ['creator', 'Creator']];
const VIEWS = [['thin', 'Thin list', 'rows'], ['list', 'List', 'list'], ['grid', 'Grid', 'grid']];
const ITEM = 'application/x-baaja-item';
const mine = document.getElementById('mine');
const songs = (n) => `${n} song${n === 1 ? '' : 's'}`;

let kind = null;
let query = '';
let finding = false;
const openFolders = new Set();
const list = h('ul');

export const newFolder = async () => {
  const name = await askName('New folder', 'Create', '', 'Folder name');
  if (name) { openFolders.add(store.createFolder(name).id); drawLibrary(); }
};

const things = () => [
  ...store.playlists.map((p) => ({ ...p, type: 'playlist', href: `/playlist/${p.id}`, title: p.name, text: `Playlist • ${songs(p.songs.length)}`, by: '', art: () => playlistArt(p), play: () => (p.songs.length ? player.play(p.songs, 0, { from: p.name }) : toast('This playlist is empty')), menu: () => playlistActions(p) })),
  ...[...store.saved, ...store.artists].map((i) => ({ ...i, href: browsePath(i.id), text: KINDS[i.type] ?? '', by: i.type === 'artist' ? i.title : i.subtitle ?? '', art: () => picture(i), play: () => playPage(i), menu: () => itemActions(i) })),
];

const order = {
  recent: (a, b) => (store.opened[b.id] ?? b.at ?? 0) - (store.opened[a.id] ?? a.at ?? 0),
  added: (a, b) => (b.at ?? 0) - (a.at ?? 0),
  name: (a, b) => a.title.localeCompare(b.title),
  creator: (a, b) => (a.by || '\uffff').localeCompare(b.by || '\uffff') || a.title.localeCompare(b.title),
};
const arrange = (items) => items.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || order[store.settings.libSort](a, b));

// Songs dropped on a playlist are added to it; a playlist or album dropped on a folder moves there.
const accept = (row, type, take) => {
  row.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes(type)) { e.preventDefault(); row.classList.add('over'); } });
  row.addEventListener('dragleave', () => row.classList.remove('over'));
  row.addEventListener('drop', (e) => { row.classList.remove('over'); if (e.dataTransfer.types.includes(type)) { e.preventDefault(); take(e.dataTransfer.getData(type)); } });
};

const line = (t, inside = false) => {
  const row = h('li', { class: `lib${inside ? ' inside' : ''}` },
    h('a', { href: t.href, title: t.title, draggable: String(Boolean(t.id)), ondragstart: (e) => e.dataTransfer.setData(ITEM, t.id) }, t.art(), h('span', { class: 'words' }, h('b', {}, t.title), h('span', {}, t.pinned && icon('pin'), t.text))),
    h('button', { type: 'button', class: 'lib-play', 'aria-label': `Play ${t.title}`, onclick: t.play }, icon('play')),
    t.menu && menuButton(`More for ${t.title}`, t.menu));
  if (t.type === 'playlist' && t.id) accept(row, DRAG, (text) => { const song = JSON.parse(text); toast(store.addTo(t.id, song) ? `Added to ${t.title}` : `Already in ${t.title}`); });
  if (t.liked) accept(row, DRAG, (text) => { const song = JSON.parse(text); if (!store.isLiked(song.id)) store.toggleLike(song); toast('Added to liked songs'); });
  return row;
};

const folderLine = (f, inside) => {
  const open = openFolders.has(f.id);
  const row = h('li', { class: 'lib' },
    h('button', { type: 'button', class: 'folder', 'aria-expanded': String(open), title: f.name, onclick: () => { open ? openFolders.delete(f.id) : openFolders.add(f.id); drawList(); } },
      h('span', { class: 'art tile blue' }, icon('folder')), h('span', { class: 'words' }, h('b', {}, f.name), h('span', {}, `Folder • ${inside.length} item${inside.length === 1 ? '' : 's'}`)), h('span', { class: 'turn' }, icon('open'))),
    menuButton(`More for ${f.name}`, () => [
      ['Rename', async () => { const name = await askName('Rename folder', 'Save', f.name, 'Folder name'); if (name) store.renameFolder(f.id, name); }, 'edit'],
      ['New playlist here', async () => { const before = new Set(store.playlists.map((p) => p.id)); await newPlaylist(); const made = store.playlists.find((p) => !before.has(p.id)); if (made) store.edit(made.id, { folder: f.id }); }, 'plus'],
      ['Delete folder', async () => { if (await confirm(`Delete the folder “${f.name}”?`, 'What’s inside stays in your library.', 'Delete folder')) store.deleteFolder(f.id); }, 'trash'],
    ]));
  accept(row, ITEM, (id) => { store.edit(id, { folder: f.id }); toast(`Moved to ${f.name}`); });
  return [row, ...(open ? inside.map((t) => line(t, true)) : [])];
};

/** What the library page on a phone lists: one kind of thing, or everything in a folder. */
export const kept = ({ kind: only, folder, query: q = '' }) => {
  const known = new Set(store.folders.map((f) => f.id));
  const wanted = q.trim().toLowerCase();
  return arrange(things().filter((t) => (folder ? t.folder === folder : t.type === only && (wanted || !known.has(t.folder))) && (!wanted || `${t.title} ${t.by}`.toLowerCase().includes(wanted))));
};
export const keptLine = line;

const drawList = () => {
  const q = query.trim().toLowerCase();
  const all = arrange(things().filter((t) => (!kind || t.type === kind) && (!q || `${t.title} ${t.by}`.toLowerCase().includes(q))));
  const folders = q || kind ? [] : store.folders;
  const known = new Set(folders.map((f) => f.id));
  const rows = [
    (!kind || kind === 'playlist') && 'liked songs'.includes(q) && [line({ liked: true, href: '/liked', title: 'Liked songs', text: `Playlist • ${songs(store.likedShown.length)}`, type: 'playlist', art: () => h('span', { class: 'art tile pink' }, icon('heart', true)), play: () => (store.likedShown.length ? player.play(store.likedShown, 0, { from: 'Liked songs' }) : toast('No liked songs yet')) })],
    folders.map((f) => folderLine(f, all.filter((t) => t.folder === f.id))).flat(),
    all.filter((t) => !known.has(t.folder)).slice(0, 300).map((t) => line(t)),
  ].flat().filter(Boolean);
  list.className = store.settings.libView;
  list.replaceChildren(...rows, ...(all.length || folders.length ? [] : [h('li', { class: 'quiet' }, q ? 'Nothing here with that name.' : kind === 'artist' ? 'Follow an artist to see them here.' : kind === 'album' ? 'Save an album to see it here.' : 'Press + to make your first playlist.')]));
  markPage();
};

export const markPage = () => {
  for (const a of document.querySelectorAll('.side a, .corner a, #home')) {
    if (a.getAttribute('href') === location.pathname) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
};

export const drawSide = () => document.body.classList.toggle('slim', store.settings.slimSide);
const arrangeBy = (change) => { store.set(change); drawLibrary(); mine.querySelector('.sorts').focus(); };

export const drawLibrary = () => {
  const { libSort, libView, slimSide } = store.settings;
  const top = list.scrollTop;
  const plain = (glyph, label, onclick, props = {}) => h('button', { type: 'button', class: 'plain', 'aria-label': label, title: label, onclick, ...props }, icon(glyph));
  const input = h('input', { type: 'search', placeholder: 'Search your library', 'aria-label': 'Search your library', value: query, hidden: !finding, oninput: (e) => { query = e.target.value; drawList(); }, onkeydown: (e) => { if (e.key === 'Escape') { finding = false; query = ''; drawLibrary(); } } });
  mine.replaceChildren(
    h('div', { class: 'head' }, h('a', { href: '/library', title: 'Your library' }, icon('library'), h('h2', {}, 'Your library')),
      plain('side', slimSide ? 'Expand your library' : 'Collapse your library', () => { store.set({ slimSide: !slimSide }); drawSide(); drawLibrary(); mine.querySelector('.fold').focus(); }, { class: 'plain fold', 'aria-pressed': String(slimSide) }),
      plain('clock', 'History', () => go('/history')),
      plain('plus', 'Create', (e) => openMenu(e.currentTarget, [['New playlist', () => newPlaylist(), 'list'], ['New folder', newFolder, 'folder'], ['Import a playlist', () => go('/import'), 'download']]), { 'aria-haspopup': 'menu' })),
    h('div', { class: 'chips', role: 'group', 'aria-label': 'Show' }, [['playlist', 'Playlists'], ['artist', 'Artists'], ['album', 'Albums'], ...(store.saved.some((s) => s.type === 'podcast') ? [['podcast', 'Podcasts']] : [])].map(([value, label]) =>
      h('button', { type: 'button', class: 'chip', 'aria-pressed': String(kind === value), onclick: (e) => {
        const at = [...e.currentTarget.parentElement.children].indexOf(e.currentTarget);
        kind = kind === value ? null : value;
        drawLibrary();
        mine.querySelectorAll('.chip')[at].focus();
      } }, label))),
    h('div', { class: 'find' }, plain('search', 'Search your library', () => { finding = !finding; query = ''; drawLibrary(); if (finding) mine.querySelector('.find input').focus(); }, { 'aria-pressed': String(finding) }), input,
      h('button', { type: 'button', class: 'sorts', 'aria-haspopup': 'menu', 'aria-label': 'Sort and view', onclick: (e) => openMenu(e.currentTarget, [
        ...SORTS.map(([value, label]) => [`Sort: ${label}`, () => arrangeBy({ libSort: value }), value === libSort ? 'check' : 'sort']),
        ...VIEWS.map(([value, label, glyph]) => [`View: ${label}`, () => arrangeBy({ libView: value }), value === libView ? 'check' : glyph]),
      ]) }, h('span', {}, SORTS.find(([v]) => v === libSort)?.[1]), icon(VIEWS.find(([v]) => v === libView)?.[2] ?? 'list'))),
    list);
  drawList();
  list.scrollTop = top;
};
