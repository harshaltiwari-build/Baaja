// What's yours: library, playlists, history, statistics, recap, importing and backups.
import { api, player } from './player.js';
import { stats, store } from './store.js';
import { headline, recapCard } from './cards.js';
import { browsePath, go, refresh } from './nav.js';
import { button, card, chips, empty, heading, isTrack, menuButton, names, newPlaylist, picture, playlistArt, playButtons, songRow, songTable } from './kit.js';
import { readHistory } from './takeout.js';
import { kept, keptLine, SORTS } from './mine.js';
import { clock, confirm, h, icon, openMenu, phone, pickFile, toast } from './ui.js';

import { playlistActions } from './playlists.js';

const count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
const tile = (href, color, glyph, title, text) => h('a', { class: 'card', href }, h('span', { class: `art tile ${color}` }, icon(glyph, glyph === 'heart')), h('b', {}, title), h('span', {}, text));

const listCard = (p) => h('div', { class: 'card' }, h('a', { href: `/playlist/${p.id}` }, playlistArt(p), h('b', {}, p.name), h('span', {}, count(p.songs.length, 'song'))),
  p.songs.length > 0 && h('button', { type: 'button', class: 'quick', 'aria-label': `Play ${p.name}`, onclick: () => player.play(p.songs, 0, { from: p.name }) }, icon('play')), menuButton(`More for ${p.name}`, () => playlistActions(p)));

const SHOWS = [['', 'All'], ['playlists', 'Playlists'], ['albums', 'Albums'], ['artists', 'Artists'], ['podcasts', 'Podcasts']];

// The library as the phone app lays it out: tiles on top, then a list with its own tools.
let looking = null; // what is typed in the search there, null while it is closed
const KINDS = { playlists: 'playlist', albums: 'album', artists: 'artist', podcasts: 'podcast' };
const phoneLibrary = (show) => {
  const { libSort, libView, hidePodcasts } = store.settings;
  const big = (href, color, glyph, title, text) => h('a', { class: `big-tile ${color}`, href }, h('i', {}, icon(glyph, glyph === 'heart')), h('b', {}, title), h('span', {}, text));
  const small = (href, color, glyph, title, text) => h('a', { class: 'small-tile', href }, h('i', { class: color }, icon(glyph)), h('span', { class: 'words' }, h('b', {}, title), h('span', {}, text)));
  const tab = (label, glyph, action, props = {}) => h('button', { type: 'button', class: 'round', 'aria-label': label, onclick: action, ...props }, icon(glyph));
  const liked = store.likedShown;
  const kind = KINDS[show];
  const asGrid = (t) => (t.type === 'playlist' && store.playlist(t.id) ? listCard(store.playlist(t.id)) : card(t));
  const draw = (items) => (libView === 'grid' ? h('div', { class: 'shelf tiles' }, items.map(asGrid)) : h('ul', { class: 'phone-list' }, items.map((t) => keptLine(t))));
  const holder = h('div');
  const count = h('span', { class: 'quiet' });
  const fill = () => {
    const items = kept({ kind, query: looking ?? '' });
    count.textContent = `${items.length} ${items.length === 1 ? kind : show}`;
    holder.replaceChildren(items.length ? draw(items) : empty(looking ? 'Nothing here with that name' : 'Nothing saved here yet', looking ? 'Check the spelling, or try fewer words.' : kind === 'playlist' ? 'Tap + to make your first playlist.' : kind === 'artist' ? 'Follow an artist to see them here.' : 'Save something to see it here.'),
      ...(kind === 'playlist' && !looking ? store.folders.map((f) => { const inside = kept({ folder: f.id }); return h('section', {}, heading(f.name), inside.length ? draw(inside) : h('p', { class: 'quiet' }, 'This folder is empty.')); }) : []));
  };
  const songs = show === 'songs';
  if (!songs) fill();
  const chosen = SORTS.find(([v]) => v === libSort)?.[1];
  return [
    h('h1', {}, 'Library'),
    chips([['playlists', 'Playlists'], ['songs', 'Songs'], ['albums', 'Albums'], ['artists', 'Artists'], ...(hidePodcasts && !store.saved.some((s) => s.type === 'podcast') ? [] : [['podcasts', 'Podcasts']])], show, (s) => { looking = null; go(`/library?show=${s}`); }, 'Show'),
    show === 'playlists' && h('div', { class: 'lib-tiles' },
      big('/liked', 'pink', 'heart', 'Liked songs', liked.length ? `${liked.length} song${liked.length === 1 ? '' : 's'}` : 'Tap ♡ on any song'),
      big('/top', 'yellow', 'chart', 'My Top 50', 'Most played'),
      small('/history', 'mint', 'clock', 'History', 'What you played'), small('/stats', 'peach', 'chart', 'Statistics', 'Your listening'),
      small('/recap', 'lilac', 'music', 'Recap', 'Month and year'), small('/import', 'peach', 'list', 'Import playlist', 'YouTube and more'),
      small('/recognized', 'sky', 'mic', 'Identified', 'Songs you heard'), small('/settings', 'mint', 'gear', 'Settings', 'Sync and backup')),
    songs
      ? (liked.length ? songTable(liked, { from: 'Liked songs', dated: true, removeLabel: 'Unlike', remove: (picked) => picked.forEach((s) => store.toggleLike(s)) }) : empty('No liked songs yet', 'Tap the heart on any song and it’s kept here.'))
      : h('div', { class: 'lib-tools' },
        h('button', { type: 'button', class: 'pill', 'aria-haspopup': 'menu', 'aria-label': `Sorted by ${chosen}`, onclick: (e) => openMenu(e.currentTarget, SORTS.map(([value, label]) => [label, () => { store.set({ libSort: value }); refresh(); }, value === libSort ? 'check' : 'sort'])) }, chosen, icon('sort')),
        count,
        tab('Search your library', 'search', () => { looking = looking === null ? '' : null; refresh(); if (looking !== null) requestAnimationFrame(() => document.querySelector('.lib-find')?.focus()); }, { 'aria-pressed': String(looking !== null) }),
        tab(libView === 'grid' ? 'Show as a list' : 'Show as a grid', libView === 'grid' ? 'grid' : 'rows', () => { store.set({ libView: libView === 'grid' ? 'list' : 'grid' }); refresh(); }),
        kind === 'playlist' && tab('New playlist', 'plus', () => newPlaylist(), { class: 'round filled' })),
    !songs && looking !== null && h('input', { class: 'lib-find', type: 'search', placeholder: 'Search your library', 'aria-label': 'Search your library', value: looking, oninput: (e) => { looking = e.target.value; fill(); } }),
    !songs && holder,
    show === 'podcasts' && store.episodes.length > 0 && h('section', {}, heading('Episodes for later'), songTable(store.episodes, { from: 'Episodes for later', remove: (picked) => { picked.forEach((s) => store.toggleEpisode(s)); refresh(); } })),
  ];
};

export const libraryPage = (params) => {
  if (phone.matches) return phoneLibrary(params.get('show') || 'playlists');
  const show = params.get('show') ?? '';
  if (show === 'songs') return likedPage(); // only the phone's library has this part
  const folders = new Set(show ? [] : store.folders.map((f) => f.id));
  const loose = (item) => !folders.has(item.folder);
  const saved = (type) => store.saved.filter((s) => s.type === type && loose(s));
  const has = (part) => !show || show === part;
  const shelf = (title, items) => items.length > 0 && h('section', {}, heading(title), h('div', { class: 'shelf' }, items));
  const groups = [
    has('playlists') && h('section', {}, h('div', { class: 'shelf' },
      tile('/liked', 'pink', 'heart', 'Liked songs', count(store.likedShown.length, 'song')),
      tile('/top', 'yellow', 'chart', 'My Top 50', 'Songs you play most'),
      store.playlists.filter(loose).map(listCard),
      h('button', { type: 'button', class: 'card', onclick: () => newPlaylist() }, h('span', { class: 'art tile blue' }, icon('plus')), h('b', {}, 'New playlist'), h('span', {}, 'Saved in this browser')),
      tile('/import', 'mint', 'download', 'Import', 'Playlists and YouTube history'))),
    ...(show ? [] : store.folders.map((f) => shelf(f.name, [...store.playlists.filter((p) => p.folder === f.id).map(listCard), ...[...store.saved, ...store.artists].filter((i) => i.folder === f.id).map(card)]))),
    has('playlists') && shelf('Saved playlists', saved('playlist').map(card)),
    has('albums') && shelf('Albums', saved('album').map(card)),
    has('artists') && shelf('Artists', store.artists.filter(loose).map(card)),
    has('podcasts') && shelf('Your shows', saved('podcast').map(card)),
    has('podcasts') && store.episodes.length > 0 && h('section', {}, heading('Episodes for later'), songTable(store.episodes, { from: 'Episodes for later', remove: (songs) => { songs.forEach((s) => store.toggleEpisode(s)); refresh(); } })),
  ].filter(Boolean);
  return [
    h('h1', {}, 'Library'),
    chips(SHOWS, show, (s) => go(`/library${s && `?show=${s}`}`), 'Show'),
    h('div', { class: 'links' }, [['/history', 'History', 'clock'], ['/stats', 'Statistics', 'chart'], ['/recap', 'Recap', 'share'], ['/recognized', 'Identified songs', 'mic'], ['/settings', 'Settings', 'gear']].map(([href, label, glyph]) => h('a', { class: 'pill small', href }, icon(glyph), label))),
    ...(groups.length ? groups : [empty('Nothing saved here yet', 'Use Save or Follow on any album, artist or podcast and it shows up here.', h('a', { class: 'pill primary', href: '/explore' }, 'Explore'))]),
  ];
};

export const likedPage = () => {
  const songs = store.likedShown;
  const hidden = store.liked.length - songs.length;
  if (!store.liked.length) return [h('h1', {}, 'Liked songs'), empty('No liked songs yet', 'Tap the heart on any song and it’s kept here.')];
  return [h('h1', {}, 'Liked songs'), h('div', { class: 'tools' }, ...playButtons(() => songs, 'Liked songs')), hidden && h('p', { class: 'quiet' }, `${hidden} more ${hidden === 1 ? 'is' : 'are'} hidden by your filters in `, h('a', { href: '/settings' }, 'Settings'), '.'), songTable(songs, { from: 'Liked songs', dated: true, removeLabel: 'Unlike', remove: (picked) => picked.forEach((s) => store.toggleLike(s)) })];
};

export const topPage = () => {
  const songs = stats('all').songs.slice(0, 50).map((s) => s.item);
  if (!songs.length) return [h('h1', {}, 'My Top 50'), empty('Nothing here yet', 'Play some music and the songs you play most show up here.')];
  return [h('h1', {}, 'My Top 50'), h('div', { class: 'tools' }, ...playButtons(() => songs, 'My Top 50')), songTable(songs, { number: true, from: 'My Top 50' })];
};

// ---------- Importing ----------

const parseCsv = (text) => {
  const rows = [[]];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { value += '"'; i++; }
      else if (c === '"') quoted = false;
      else value += c;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') { rows.at(-1).push(value.trim()); value = ''; if (c === '\n') rows.push([]); }
    else if (c !== '\r') value += c;
  }
  rows.at(-1).push(value.trim());
  return rows.filter((r) => r.some(Boolean));
};

/** Songs listed in a CSV or M3U file. */
export const readList = (text) => {
  if (text.startsWith('#EXTM3U') || /^#EXTINF/m.test(text)) {
    return [...text.matchAll(/^#EXTINF:[^,\n]*,(.*)$/gm)].map(([, line]) => { const [artist, ...rest] = line.trim().split(' - '); return rest.length ? { title: rest.join(' - '), artist } : { title: artist, artist: '' }; });
  }
  const rows = parseCsv(text.replace(/^\ufeff/, ''));
  const head = rows[0]?.map((c) => c.toLowerCase()) ?? [];
  const find = (pattern) => head.findIndex((c) => pattern.test(c));
  const title = find(/title|track name|song|^name$/);
  const artist = find(/artist/);
  return (title < 0 ? rows : rows.slice(1)).map((r) => ({ title: r[Math.max(0, title)], artist: r[title < 0 ? 1 : artist] ?? '' })).filter((t) => t.title);
};

const youtubeList = (input) => {
  try {
    const url = new URL(input.includes('://') ? input : `https://${input}`);
    if (!/(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname)) return null;
    return url.searchParams.get('list')?.replace(/^VL/, '') ?? null;
  } catch {
    return null;
  }
};

const TAKEOUT = 'https://takeout.google.com/settings/takeout/custom/youtube';

const historyImport = () => {
  const result = h('div', { role: 'status' });
  const say = (...nodes) => result.replaceChildren(...nodes);
  const add = (plays) => {
    const added = store.addPlays(plays);
    toast(added ? `Added ${count(added, 'play')} to your history` : 'Those plays are already in your history');
    go('/history');
  };
  const choose = async () => {
    const file = await pickFile('.json,.html,.zip,application/json');
    if (!file) return;
    say(h('p', {}, 'Reading your history…'));
    try {
      const { music, videos } = readHistory(await file.text());
      if (!music.length && !videos.length) throw new Error('No watched videos were found in that file.');
      say(h('div', { class: 'box' }, h('h2', {}, `Found ${count(music.length, 'music play')}`),
        h('p', {}, `${videos.length ? `The file also has ${count(videos.length, 'other YouTube video')}. ` : ''}Baaja keeps your newest 6,000 plays.`),
        h('div', { class: 'tools' }, music.length > 0 && button('Add music', () => add(music), { kind: 'primary' }), videos.length > 0 && button(music.length ? 'Add everything' : 'Add all videos', () => add([...music, ...videos])))));
    } catch (error) {
      say(h('p', { class: 'problem' }, error.message));
    }
  };
  return h('section', { id: 'youtube-history' }, heading('Your YouTube history'),
    h('p', { class: 'lead' }, 'Google only gives your history to you, as a file. Baaja reads it in this browser and sends it nowhere.'),
    h('ol', { class: 'steps' },
      h('li', {}, 'Open ', h('a', { href: TAKEOUT, target: '_blank', rel: 'noopener' }, 'Google Takeout'), ' and sign in to your Google account.'),
      h('li', {}, 'Under “All YouTube data included”, keep only ', h('b', {}, 'history'), '.'),
      h('li', {}, 'Under “Multiple formats”, change History from HTML to ', h('b', {}, 'JSON'), '.'),
      h('li', {}, 'Export it, open the zip Google sends you, then choose ', h('b', {}, 'watch-history.json'), ' here.')),
    button('Choose watch-history.json', choose, { glyph: 'upload', kind: 'primary' }), result);
};

export const importPage = () => {
  const status = h('div', { role: 'status' });
  let stop = false;
  const say = (...nodes) => status.replaceChildren(...nodes);

  // Someone who moved on to another page meanwhile stays there.
  const finish = (id) => status.isConnected && go(`/playlist/${id}`);

  const match = async (name, tracks) => {
    stop = false;
    const bar = h('progress', { max: tracks.length, value: 0 });
    const label = h('p', {}, '');
    say(h('div', { class: 'box' }, h('h2', {}, name), label, bar, button('Stop here', () => { stop = true; }, { kind: 'small' })));
    const found = new Array(tracks.length);
    let next = 0;
    let done = 0;
    // Three at a time: quick, and still well under the server's limit.
    await Promise.all([0, 1, 2].map(async () => {
      while (next < tracks.length && !stop) {
        const i = next++;
        const q = `${tracks[i].title} ${tracks[i].artist}`.trim().slice(0, 120);
        for (let tries = 0; tries < 5 && !stop; tries++) {
          try {
            found[i] = (await api('search', { q, filter: 'songs' })).sections[0]?.items.find((s) => s.type === 'song');
            break;
          } catch {
            await new Promise((r) => { setTimeout(r, 15_000); });
          }
        }
        bar.value = ++done;
        label.textContent = `Finding songs: ${done} of ${tracks.length}`;
      }
    }));
    const seen = new Set();
    const songs = found.filter((s) => s && !seen.has(s.id) && seen.add(s.id));
    if (!songs.length) return say(h('p', {}, 'None of those songs were found on YouTube Music.'));
    const { id } = store.createPlaylist(name, songs);
    toast(`Imported ${songs.length} of ${count(tracks.length, 'song')}`);
    finish(id);
  };

  const fromLink = async (link) => {
    say(h('p', {}, 'Reading the playlist…'));
    try {
      const list = youtubeList(link);
      if (list) {
        const page = await api('browse', { id: `VL${list}` });
        const songs = page.sections[0]?.items.filter(isTrack) ?? [];
        let token = page.sections[0]?.more;
        while (token && songs.length < 2000) {
          const more = await api('more', { token });
          songs.push(...more.items.filter(isTrack));
          token = more.more;
        }
        if (!songs.length) throw new Error('No songs found there. The playlist may be private.');
        const { id } = store.createPlaylist(page.title || 'YouTube playlist', songs);
        toast(`Imported ${count(songs.length, 'song')}`);
        return finish(id);
      }
      const { title, tracks } = await api('import', { url: link });
      await match(title, tracks);
    } catch (error) {
      say(h('p', { class: 'problem' }, error.message));
    }
  };

  const input = h('input', { type: 'url', required: true, placeholder: 'Paste a playlist link', 'aria-label': 'Playlist link' });
  return [
    h('h1', {}, 'Import'),
    h('h2', { class: 'part' }, 'A playlist'),
    h('p', { class: 'lead' }, 'Works with public playlists from YouTube, YouTube Music, Spotify, Apple Music and Deezer. You get your own copy; changes there won’t follow.'),
    h('p', { class: 'note' }, 'Is your YouTube playlist private? On YouTube, set it to Unlisted, import it here, then make it private again.'),
    h('form', { class: 'filterbar', onsubmit: (e) => { e.preventDefault(); fromLink(input.value.trim()); } }, input, h('button', { type: 'submit', class: 'pill primary' }, 'Import')),
    h('p', { class: 'note' }, 'Or from a file on your device:'),
    button('Choose a CSV or M3U file', async () => {
      const file = await pickFile('.csv,.m3u,.m3u8,text/csv');
      if (!file) return;
      const tracks = readList(await file.text()).slice(0, 1000);
      if (tracks.length) match(file.name.replace(/\.[^.]+$/, ''), tracks);
      else say(h('p', { class: 'problem' }, 'No songs found in that file.'));
    }, { glyph: 'upload' }),
    status,
    historyImport(),
  ];
};

// ---------- History, statistics, recap ----------

const dayName = (at) => {
  const day = new Date(at).setHours(0, 0, 0, 0);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - day) / 864e5);
  return days === 0 ? 'Today' : days === 1 ? 'Yesterday' : new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
};

export const historyPage = () => {
  const plays = store.plays.slice(-400).reverse().filter(([id]) => store.songs[id]);
  if (!plays.length) return [h('h1', {}, 'History'), empty('No history yet', store.settings.history ? 'Songs you listen to for ten seconds or more show up here.' : 'History is paused in Settings.', h('a', { class: 'pill', href: '/import' }, 'Bring in YouTube history'))];
  const groups = new Map();
  for (const p of plays) groups.set(dayName(p[1]), [...(groups.get(dayName(p[1])) ?? []), p]);
  return [
    h('div', { class: 'head' }, h('h1', {}, 'History'), h('a', { class: 'pill small', href: '/import' }, icon('download'), 'YouTube history'), button('Clear history', async () => { if (await confirm('Clear your history?', 'Your statistics and recap start over. This can’t be undone.', 'Clear history')) { store.clearHistory(); refresh(); } }, { kind: 'small', glyph: 'trash' })),
    ...[...groups].map(([day, list]) => {
      const songs = list.map(([id]) => store.songs[id]);
      return h('section', {}, heading(day), h('ol', { class: 'songs' }, songs.map((_, i) => songRow(songs, i, { from: day, extra: () => [['Remove from history', () => { store.forget(list[i][1]); refresh(); }, 'trash']] }))));
    }),
  ];
};

const PERIODS = [['day', 'Past 24 hours'], ['week', 'Past week'], ['month', 'Past month'], ['year', 'Past year'], ['all', 'All time']];

export const statsPage = (params) => {
  const period = PERIODS.some(([p]) => p === params.get('period')) ? params.get('period') : 'month';
  const s = stats(period);
  const most = s.songs[0]?.plays || 1;
  return [
    h('h1', {}, 'Statistics'),
    chips(PERIODS, period, (p) => go(`/stats?period=${p}`), 'Period'),
    ...(s.plays ? [
      h('div', { class: 'facts' }, [s.seconds > 0 && [Math.round(s.seconds / 60).toLocaleString(), 'minutes'], [s.plays.toLocaleString(), 'plays'], [s.songs.length.toLocaleString(), 'songs'], [s.artists.length.toLocaleString(), 'artists']].filter(Boolean).map(([value, label]) => h('div', { class: 'fact' }, h('b', {}, value), h('span', {}, label)))),
      s.untimed > 0 && h('p', { class: 'quiet note' }, 'Plays from your YouTube history count as plays, but not as minutes: Google’s file doesn’t say how long you listened.'),
      h('section', {}, heading('Top songs', button('Save as playlist', () => { store.createPlaylist(`My top songs, ${PERIODS.find(([p]) => p === period)[1].toLowerCase()}`, s.songs.slice(0, 50).map((x) => x.item)); toast('Saved to your playlists'); }, { kind: 'small', glyph: 'plus' })),
        h('ol', { class: 'ranks' }, s.songs.slice(0, 15).map(({ item, plays, seconds }, i) => {
          const bar = h('i');
          bar.style.width = `${(plays / most) * 100}%`;
          return h('li', {}, h('button', { type: 'button', onclick: () => player.play(s.songs.map((x) => x.item), i, { from: 'Top songs' }) }, h('em', {}, String(i + 1)), picture(item), h('span', { class: 'words' }, h('b', {}, item.title), h('span', {}, names(item))), h('span', { class: 'quiet' }, `${count(plays, 'play')}${seconds ? ` • ${Math.max(1, Math.round(seconds / 60))} min` : ''}`)), bar);
        }))),
      h('section', {}, heading('Top artists'), h('div', { class: 'faces' }, s.artists.slice(0, 12).map(({ item, plays }) => {
        const inside = [picture({ ...item, type: 'artist', thumb: store.artists.find((a) => a.id === item.id)?.thumb }), item.title, h('small', {}, count(plays, 'play'))];
        return item.id ? h('a', { href: browsePath(item.id) }, ...inside) : h('span', {}, ...inside);
      }))),
    ] : [empty('Nothing here yet', 'Play some music and your numbers show up here.')]),
  ];
};

export const recapPage = (params) => {
  const period = ['week', 'month', 'year'].includes(params.get('period')) ? params.get('period') : 'month';
  const s = stats(period);
  const title = `Your ${period} on Baaja`;
  return [
    h('h1', {}, 'Recap'),
    chips([['week', 'Week'], ['month', 'Month'], ['year', 'Year']], period, (p) => go(`/recap?period=${p}`), 'Period'),
    h('div', { class: 'recap' }, h('h2', {}, title), ...(s.plays ? [
      h('div', { class: 'minutes' }, h('b', {}, headline(s)[0]), headline(s)[1]),
      h('ol', {}, h('b', {}, 'Top songs'), s.songs.slice(0, 5).map(({ item }, i) => h('li', {}, h('em', {}, String(i + 1)), picture(item), h('span', { class: 'words' }, h('b', {}, item.title), h('span', {}, names(item)))))),
      h('div', { class: 'stars' }, h('b', {}, 'Top artists'), s.artists.slice(0, 3).map(({ item }) => h('span', {}, item.title)))] : [h('p', {}, 'Play some music and your recap will show up here.')])),
    s.plays > 0 && button('Share recap', () => recapCard(title, s), { glyph: 'share', kind: 'primary large' }),
  ];
};
