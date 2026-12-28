// Your playlists: their page, details, adding songs, sharing and exporting.
import { api, player } from './player.js';
import { store } from './store.js';
import { go } from './nav.js';
import { button, copy, empty, heading, hero, isTrack, menuButton, names, people, picture, placeActions, playButtons, playlistArt, songTable } from './kit.js';
import { packPlaylist, SHARE_MOST, unpackPlaylist } from './share.js';
import { similar } from './similar.js';
import { clock, confirm, h, icon, openDialog, pickFile, saveFile, toast } from './ui.js';

const count = (n) => `${n} song${n === 1 ? '' : 's'}`;
const lengthOf = (songs) => {
  const total = songs.reduce((sum, s) => sum + (s.duration ?? 0), 0);
  return total ? ` • ${total >= 3600 ? `${Math.floor(total / 3600)} hr ${Math.round((total % 3600) / 60)} min` : clock(total)}` : '';
};

// ---------- Files and links ----------

const fileName = (name) => name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'playlist';
// Spreadsheets run text that starts like a formula, so those get a quote mark in front.
const cell = (value) => `"${String(value ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;

const exportCsv = ({ name, songs }) => saveFile(`${fileName(name)}.csv`, [['Title', 'Artist', 'Album', 'URL'], ...songs.map((s) => [s.title, names(s), s.album?.name, `https://music.youtube.com/watch?v=${s.id}`])].map((row) => row.map(cell).join(',')).join('\n'), 'text/csv');
const exportM3u = ({ name, songs }) => saveFile(`${fileName(name)}.m3u`, ['#EXTM3U', ...songs.flatMap((s) => [`#EXTINF:${s.duration ?? -1},${names(s)} - ${s.title}`.replace(/[\r\n]+/g, ' '), `https://music.youtube.com/watch?v=${s.id}`])].join('\n'), 'audio/x-mpegurl');

const shareLink = async (p) => {
  const link = `${location.origin}/shared#${await packPlaylist(p)}`;
  const close = openDialog('Share playlist',
    h('p', { class: 'quiet' }, `Anyone with the link sees the ${count(Math.min(SHARE_MOST, p.songs.length))} in “${p.name}” as they are now, and can save their own copy.${p.songs.length > SHARE_MOST ? ` A link holds the first ${SHARE_MOST} songs.` : ''}`),
    h('div', { class: 'choices' }, [
      ['Copy link', () => copy(link, 'Link copied'), 'share'],
      navigator.share && ['More ways to share', () => navigator.share({ title: p.name, url: link }).catch(() => {}), 'people'],
    ].filter(Boolean).map(([label, action, glyph]) => h('button', { type: 'button', onclick: () => { action(); close(); } }, icon(glyph), label))));
};

/** Someone's playlist, opened from a link. */
export const sharedPage = async () => {
  let list;
  try {
    list = await unpackPlaylist(location.hash.slice(1));
  } catch {
    return [empty('This link doesn’t work', 'Part of it may be missing. Ask for the playlist link again.', h('a', { class: 'pill primary', href: '/' }, 'Go home'))];
  }
  const { name, about, songs } = list;
  return [
    hero({ title: name, subtitle: `Shared playlist • ${count(songs.length)}${lengthOf(songs)}`, description: about, art: playlistArt(list, 'big') }, ...playButtons(() => songs, name),
      button('Save to my playlists', () => { const { id } = store.createPlaylist(name, songs); store.edit(id, { about }); toast('Saved to your playlists'); go(`/playlist/${id}`); }, { glyph: 'plus' })),
    songTable(songs, { from: name }),
  ];
};

// ---------- Details ----------

// Kept small, because it is stored in the browser and synced with the playlist.
const shrink = async (file) => {
  const image = await createImageBitmap(file);
  const side = Math.min(image.width, image.height);
  const canvas = h('canvas', { width: 240, height: 240 });
  canvas.getContext('2d').drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 240, 240);
  return canvas.toDataURL('image/jpeg', .75);
};

export const editDetails = (id) => {
  const p = store.playlist(id);
  let { cover } = p;
  const name = h('input', { type: 'text', maxlength: 80, required: true, value: p.name, placeholder: 'Playlist name', 'aria-label': 'Playlist name', autocomplete: 'off' });
  const about = h('textarea', { maxlength: 300, rows: 3, placeholder: 'Add a description', 'aria-label': 'Description' });
  about.value = p.about ?? '';
  const art = h('div', { class: 'cover-pick' });
  const draw = () => art.replaceChildren(playlistArt({ ...p, cover }), h('div', { class: 'tools' },
    button('Choose photo', async () => {
      const file = await pickFile('image/*');
      if (!file) return;
      try { cover = await shrink(file); draw(); } catch { toast('That picture can’t be opened'); }
    }, { glyph: 'photo', kind: 'small' }),
    cover && button('Remove photo', () => { cover = undefined; draw(); }, { kind: 'small' })));
  draw();
  const close = openDialog('Edit details', h('form', { onsubmit: (e) => {
    e.preventDefault();
    store.edit(id, { name: name.value.trim() || p.name, about: about.value.trim() || undefined, cover });
    close();
  } }, art, name, about, h('button', { type: 'submit', class: 'pill primary' }, 'Save')));
};

export const playlistActions = (p) => {
  const { id, name, songs } = p;
  return [
    songs.length > 0 && ['Play', () => player.play(songs, 0, { from: name }), 'play'],
    songs.length > 0 && ['Add to queue', () => { player.add(...songs); toast('Added to queue'); }, 'list'],
    ...placeActions(p),
    ['Edit details', () => editDetails(id), 'edit'],
    songs.length > 0 && ['Share', () => shareLink(p), 'share'],
    [p.quiet ? 'Use for suggestions again' : 'Leave out of suggestions', () => { store.edit(id, { quiet: p.quiet ? undefined : true }); toast(p.quiet ? 'Back in your suggestions' : 'This playlist won’t steer what Baaja suggests'); }, 'spark'],
    songs.length > 0 && ['Export as CSV', () => exportCsv(p), 'download'],
    songs.length > 0 && ['Export as M3U', () => exportM3u(p), 'download'],
    ['Delete playlist', async () => {
      if (!await confirm(`Delete “${name}”?`, 'This can’t be undone. Songs you liked stay in your liked songs.', 'Delete playlist')) return;
      store.deletePlaylist(id);
      if (location.pathname === `/playlist/${id}`) go('/library');
    }, 'trash'],
  ];
};

// ---------- Adding songs ----------

const addable = (id, song) => {
  const add = button('Add', () => {
    store.addTo(id, song);
    toast(`Added to ${store.playlist(id)?.name}`);
    add.replaceChildren(icon('check'), 'Added');
    add.disabled = true;
  }, { kind: 'small', 'aria-label': `Add ${song.title}` });
  return h('li', { class: 'addable' },
    h('button', { type: 'button', class: 'cover', 'aria-label': `Play ${song.title}`, onclick: () => player.play([song], 0, { from: song.title }) }, picture(song), h('span', { class: 'go' }, icon('play'))),
    h('div', { class: 'words' }, h('b', {}, song.title), h('span', {}, people(song))), add);
};

const adderFor = (id) => {
  const found = h('ul', { class: 'addables' });
  const ideas = h('div');
  let typing;
  let asked = 0;
  const input = h('input', { type: 'search', maxlength: 120, placeholder: 'Search for songs to add', 'aria-label': 'Search for songs to add', oninput: () => {
    clearTimeout(typing);
    const q = input.value.trim();
    const mine = ++asked;
    if (!q) return found.replaceChildren();
    typing = setTimeout(async () => {
      const items = await api('search', { q, filter: 'songs' }).then((r) => r.sections.flatMap((s) => s.items).filter(isTrack), () => null);
      if (mine !== asked) return;
      const have = new Set(store.playlist(id)?.songs.map((s) => s.id));
      const fresh = items?.filter((s) => !have.has(s.id)).slice(0, 8);
      found.replaceChildren(...(fresh?.length ? fresh.map((s) => addable(id, s)) : [h('li', { class: 'quiet' }, items ? 'No new songs found.' : 'Search isn’t answering right now. Try again.')]));
    }, 350);
  } });

  const suggest = async (again) => {
    const songs = store.playlist(id)?.songs.filter((s) => s.type === 'song') ?? [];
    if (!songs.length) return;
    if (again) again.disabled = true;
    const have = new Set(songs.map((s) => s.id));
    const like = await similar(songs[Math.floor(Math.random() * songs.length)]).catch(() => []);
    const fresh = store.allowed(like).filter((s) => !have.has(s.id)).sort(() => Math.random() - .5).slice(0, 6);
    if (again) again.disabled = false;
    if (!fresh.length) return again && toast('Nothing new to suggest right now');
    ideas.replaceChildren(heading('Songs that fit', button('Show others', (e) => suggest(e.currentTarget), { kind: 'small' })), h('ul', { class: 'addables' }, fresh.map((s) => addable(id, s))));
  };
  suggest();
  return { id, suggest, ideas, node: h('section', { class: 'adder' }, heading('Add songs'), h('div', { class: 'filterbar' }, input), found, ideas) };
};
// The same box stays while songs are added from it, although the page around it is drawn again.
let adder = null;

export const playlistPage = (id) => {
  const playlist = store.playlist(id);
  if (!playlist) return [empty('Playlist not found', 'It may have been deleted, or made in another browser.', h('a', { class: 'pill primary', href: '/library' }, 'Open your library'))];
  const { name, songs, about } = playlist;
  const without = (ids) => store.editPlaylist(id, (p) => ({ songs: p.songs.filter((s) => !ids.includes(s.id)) }));
  const move = (song, by) => store.editPlaylist(id, (p) => {
    const next = p.songs.filter((s) => s.id !== song.id);
    next.splice(Math.max(0, p.songs.findIndex((s) => s.id === song.id) + by), 0, song);
    return { songs: next };
  });
  if (adder?.id !== id) adder = adderFor(id);
  else if (!adder.ideas.childElementCount) adder.suggest();
  return [
    h('header', { class: 'hero' }, h('button', { type: 'button', class: 'edit-art', 'aria-label': 'Edit details', title: 'Edit details', onclick: () => editDetails(id) }, playlistArt(playlist, 'big')),
      h('div', {}, h('h1', {}, name), about && h('p', { class: 'about-list' }, about), h('p', {}, `Playlist • ${count(songs.length)}${lengthOf(songs)}`),
        h('div', { class: 'tools' }, ...(songs.length ? playButtons(() => songs, name) : []), songs.length > 0 && button('Share', () => shareLink(playlist), { glyph: 'share' }),
          menuButton('More for this playlist', () => playlistActions(store.playlist(id)))))),
    songs.length
      ? songTable(songs, { from: name, dated: songs.some((s) => s.at), remove: (picked) => without(picked.map((s) => s.id)), extra: (song) => [
        ['Move up', () => move(song, -1), 'upload'], ['Move down', () => move(song, 1), 'download'], ['Remove from playlist', () => without([song.id]), 'trash']] })
      : h('p', { class: 'lead' }, 'This playlist is empty. Find the first songs below.'),
    adder.node,
  ];
};
