// Home, explore, search and everything that comes from YouTube Music.
import { related } from './similar.js';
import { api, player } from './player.js';
import { newReleases } from './releases.js';
import { store } from './store.js';
import { mixed, pickSurprise, playedLately } from './variety.js';
import { iconPath, install, installed } from './install.js';
import { browsePath, go, refresh } from './nav.js';
import { button, card, chips, empty, hero, heading, isTrack, markCurrent, menuButton, picture, playButtons, playPage, radio, section, share, songActions, songRow } from './kit.js';
import { clock, h, icon, phone, toast } from './ui.js';

export const LANGUAGES = ['Hindi', 'Punjabi', 'Tamil', 'Telugu', 'Marathi', 'Gujarati', 'Bengali', 'Kannada', 'Bhojpuri', 'Malayalam', 'Urdu', 'English'];
const FILTERS = [['', 'All'], ['songs', 'Songs'], ['videos', 'Videos'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists'], ['podcasts', 'Podcasts'], ['episodes', 'Episodes']];
/** Home sections people can switch off in Settings. */
export const HOME_PARTS = [['moods', 'Moods'], ['dial', 'Speed dial'], ['fresh', 'New releases'], ['again', 'Listen again'], ['artists', 'Your artists'], ['because', 'Because you listened to'], ['mix', 'Artist mixes'], ['language', 'Songs in your language'], ['shelves', 'YouTube Music shelves']];

const quiet = (job) => job.catch(() => null);
const any = (list) => list[Math.floor(Math.random() * list.length)];

// Later parts of a page appear when they are ready instead of holding everything up.
const later = (job) => {
  const spot = h('div');
  quiet(job()).then((nodes) => { spot.replaceWith(...[nodes ?? []].flat().filter(Boolean)); markCurrent(); });
  return spot;
};

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

const surprised = new Set();
let offered = [];
const surprise = () => {
  const songs = (list) => store.allowed(list).filter(isTrack);
  const own = store.tasted([...store.likedShown, ...store.playlists.flatMap((p) => p.songs), ...store.recent]);
  const song = pickSurprise(songs(own), songs(offered), new Set([...surprised, ...playedLately(store.plays)]));
  if (!song) return toast('Nothing to pick from yet');
  surprised.add(song.id);
  radio(song);
};

const dialTile = (item) => (item.type === 'song'
  ? h('button', { type: 'button', class: 'dial', 'aria-label': `Play ${item.title}`, onclick: () => radio(item) }, picture(item), h('span', {}, item.title))
  : h('a', { class: 'dial', href: browsePath(item.id) }, picture(item), h('span', {}, item.title)));

const speedDial = (extras) => {
  const seen = new Set();
  const tiles = [...store.pins, ...mixed([...store.saved, ...store.recent.slice(0, 20)]), ...mixed(extras)].filter((i) => i.type !== 'episode' && i.thumb && !seen.has(i.id) && seen.add(i.id)).slice(0, 11);
  return h('section', {}, heading('Speed dial'), h('div', { class: 'dials' }, tiles.map(dialTile),
    h('button', { type: 'button', class: 'dial surprise', onclick: surprise }, icon('dice'), h('b', {}, 'Surprise me'))));
};

const moodChips = async () => {
  const { groups } = await api('moods');
  return h('div', { class: 'chips' }, groups[0].moods.slice(0, 9).map((m) => h('a', { class: 'pill small', href: moodPath(m) }, m.title)), h('a', { class: 'more', href: '/moods' }, 'See all'));
};
const moodPath = ({ params }) => browsePath('FEmusic_moods_and_genres_category', params);

const because = async () => {
  const song = any(store.tasted(store.recent.filter((s) => s.type === 'song')).slice(0, 30));
  if (!song) return null;
  return (await related(song)).slice(0, 2).map((s, i) => section({ ...s, title: i ? `More for fans of ${song.title}` : `Because you listened to ${song.title}`, limit: 12 }));
};

const RELEASES = '/releases';
const releaseCard = (item, at, all) => {
  const badge = item.isNew && h('em', {}, 'New');
  if (item.type !== 'song') { const el = card(item); if (badge) el.append(badge); return el; }
  const songs = all.filter((i) => i.type === 'song');
  return h('div', { class: 'card', data: { song: item.id } },
    h('button', { type: 'button', class: 'songface', 'aria-label': `Play ${item.title}`, onclick: () => (player.song?.id === item.id ? player.toggle() : player.play(songs, songs.indexOf(item), { from: 'New releases' })) },
      picture(item), h('b', {}, item.title), h('span', {}, item.artists.map((a) => a.name).join(', ')), h('i', { class: 'go quick' }, icon('play'))),
    badge, menuButton(`More for ${item.title}`, () => songActions(item)));
};
// The row keeps its place while it loads, so nothing below it jumps.
const freshRow = () => {
  const row = h('section', {}, heading('New releases', h('a', { class: 'more', href: RELEASES }, h('span', {}, 'See all'), icon('forward'))), h('div', { class: 'shelf empty-shelf' }, Array.from({ length: 8 }, () => h('div', { class: 'card' }, h('span', { class: 'art' }), h('b', {}, '\u00a0'), h('span', {}, '\u00a0')))));
  quiet(newReleases()).then((found) => {
    if (!found?.length) return row.remove();
    row.lastElementChild.replaceWith(h('div', { class: 'shelf' }, found.slice(0, phone.matches ? 12 : 8).map(releaseCard)));
    markCurrent();
  });
  return row;
};

export const releasesPage = async () => {
  const found = await newReleases();
  const songs = found.filter((i) => i.type === 'song');
  if (!found.length) return [h('h1', {}, 'New releases'), empty('New music isn’t loading', 'YouTube Music isn’t answering right now. Try again in a minute.')];
  return [h('h1', {}, 'New releases'), h('p', { class: 'lead' }, store.account?.on ? 'New music that goes with what you play and like.' : 'New music in your languages.'),
    h('div', { class: 'links' }, songs.length > 0 && button('Play all', () => player.play(songs, 0, { shuffle: false, from: 'New releases' }), { glyph: 'play', kind: 'primary' }), h('a', { class: 'pill', href: '/welcome' }, 'Change languages'), h('a', { class: 'pill', href: browsePath('FEmusic_new_releases_albums') }, 'All albums and singles')),
    h('section', {}, h('div', { class: 'shelf tiles' }, found.map(releaseCard)))];
};

const artistMixes = () => h('section', {}, heading('Artist mixes'), h('div', { class: 'shelf' }, store.artists.slice(0, 8).map((a) =>
  h('button', { type: 'button', class: 'card', onclick: () => playPage(a, true) }, h('span', { class: 'mixed' }, picture({ thumb: a.thumb }), h('i', {}, icon('radio'))), h('b', {}, `${a.title} Mix`), h('span', {}, 'Songs like theirs')))));

const KINDS = [['/', 'Music'], ['/podcasts', 'Podcasts'], ['/new', 'New for you']];
const kindChips = (path) => chips(KINDS.filter(([to]) => to !== '/podcasts' || to === path || !store.settings.hidePodcasts).map(([to, name]) => [to, to === '/' && phone.matches ? 'For you' : name]), path, go, 'Kind');

const TOPICS = ['', 'stories', 'comedy', 'news', 'business', 'health', 'history'];
export const podcastsPage = async () => {
  if (store.settings.hidePodcasts) return [h('h1', {}, 'Podcasts'), kindChips('/podcasts'), empty('Podcasts are hidden', 'You can show them again in Settings, under Filters and blocks.', h('a', { class: 'pill primary', href: '/settings' }, 'Open settings'))];
  const { language } = store.settings;
  const seen = new Set(store.saved.map((s) => s.id));
  const found = await Promise.all(TOPICS.map((t) => quiet(api('search', { q: `${language} ${t} podcast`.replace('  ', ' '), filter: 'podcasts' }))));
  const shelves = found.map((r, i) => ({ title: TOPICS[i] ? TOPICS[i][0].toUpperCase() + TOPICS[i].slice(1) : `Popular in ${language}`, items: (r?.sections.flatMap((s) => s.items) ?? []).filter((p) => p.type === 'podcast' && !seen.has(p.id) && seen.add(p.id)).slice(0, 8) })).map(section).filter(Boolean);
  return [h('h1', {}, 'Podcasts'), kindChips('/podcasts'),
    section({ title: 'Your shows', items: store.saved.filter((s) => s.type === 'podcast') }),
    store.episodes.length > 0 && section({ title: 'Episodes for later', items: store.episodes.slice(0, 6) }),
    ...(shelves.length ? shelves : [empty('Podcasts aren’t loading', 'YouTube Music isn’t answering right now. Try again in a minute.')])];
};

/** The latest from artists the person follows. */
export const newPage = async () => {
  const top = [h('h1', {}, 'New for you'), kindChips('/new')];
  const all = h('a', { class: 'pill', href: browsePath('FEmusic_new_releases_albums') }, 'All new releases');
  if (!store.artists.length) return [...top, empty('Follow artists to fill this page', 'Their newest albums and singles show up here.', h('a', { class: 'pill primary', href: '/welcome' }, 'Pick artists'))];
  // Early in the year, last year's releases still count as new.
  const now = new Date();
  const since = now.getFullYear() - (now.getMonth() < 3 ? 1 : 0);
  const pages = await Promise.all(store.artists.slice(0, 15).map((a) => quiet(api('browse', { id: a.id })).then((page) => ({ a, page }))));
  const seen = new Set();
  const pick = (what) => pages.flatMap(({ a, page }) => (page?.sections.find((s) => what.test(s.title))?.items ?? [])
    .filter((i) => i.type === 'album' && Number(i.subtitle?.match(/\b20\d\d\b/)?.[0]) >= since && !seen.has(i.id) && seen.add(i.id)).slice(0, 3).map((i, at) => ({ at, item: { ...i, subtitle: `${a.title} • ${i.subtitle}` } })))
    .sort((x, y) => x.at - y.at).map(({ item }) => item);
  const singles = pick(/single/i);
  const albums = pick(/^albums/i);
  return [...top, ...(singles.length || albums.length ? [section({ title: 'Singles', items: singles }), section({ title: 'Albums', items: albums })] : [empty('Nothing new right now', `The artists you follow have no releases from ${since} yet.`)]), h('div', { class: 'links' }, all)];
};

export const homePage = async () => {
  const { language, languages, homeOff, name } = store.settings;
  const on = (part) => !homeOff.includes(part);
  const picks = languages.length ? languages : LANGUAGES;
  const data = await api('home', { language });
  offered = data.sections.flatMap((s) => s.items);
  const [songs, lists, ...shelves] = data.sections;
  const own = [songs, lists].filter((s) => s?.title.startsWith(language));
  const rest = own.length === 2 ? shelves : data.sections.filter((s) => !own.includes(s));
  return [
    h('div', { class: 'head hello' }, h('h1', {}, greeting(), name && `, ${name}`), h('a', { class: 'pill small', href: '/recap' }, icon('chart'), 'Recap')),
    h('div', { class: 'chip-rows' }, kindChips('/'), on('moods') && later(moodChips)),
    phone.matches && !installed() && store.settings.installCard && h('div', { class: 'box install-card' }, h('img', { src: iconPath(), alt: '' }), h('div', {}, h('h2', {}, 'Install Baaja'), h('p', {}, 'Opens full screen, like an app')),
      button('Install', install, { kind: 'small primary' }), h('button', { type: 'button', class: 'plain', 'aria-label': 'Hide this', onclick: () => { store.set({ installCard: false }); refresh(); } }, icon('close'))),
    !store.settings.welcomed && h('div', { class: 'box invite' }, h('div', {}, h('h2', {}, 'What do you listen to?'), h('p', {}, 'Pick your languages and artists, and Home will sound like you.')), h('a', { class: 'pill primary', href: '/welcome' }, 'Start')),
    on('dial') && speedDial(own.flatMap((s) => s.items).filter((i) => i.type === 'playlist')),
    on('fresh') && freshRow(),
    on('again') && store.recent.length > 3 && section({ title: 'Listen again', items: mixed(store.recent.slice(0, 40)).slice(0, 12), own: true }),
    on('artists') && store.artists.length > 0 && h('section', {}, heading('Your artists', h('a', { class: 'more', href: '/library?show=artists' }, 'See all')), h('div', { class: 'faces' }, store.artists.slice(0, 12).map((a) => h('a', { href: browsePath(a.id) }, picture(a), a.title)))),
    on('because') && store.recent.length > 0 && later(because),
    on('mix') && store.artists.length > 0 && artistMixes(),
    on('language') && picks.length > 1 && chips(picks.map((l) => [l, l]), language, (l) => { store.set({ language: l }); refresh(); }, 'Music language'),
    ...(on('language') ? own.map((s) => section({ ...s, items: mixed(s.items), limit: 12 })) : []),
    ...(on('shelves') ? rest.map((s) => section({ ...s, items: mixed(s.items), limit: 12 })) : []),
  ];
};

// ---------- First visit ----------

export const welcomePage = () => {
  const languages = new Set(store.settings.languages.length ? store.settings.languages : [store.settings.language]);
  const chosen = new Map(store.artists.map((a) => [a.id, a]));
  const shown = new Map(chosen);
  const faces = h('div', { class: 'faces pickable' });
  const done = button('Done', () => {
    store.put('artists', [...chosen.values()]);
    store.set({ languages: [...languages], language: [...languages][0], welcomed: true });
    toast('Great taste. Home is ready.');
    go('/');
  }, { kind: 'primary large' });

  const draw = () => faces.replaceChildren(...[...shown.values()].map((a) => h('button', { type: 'button', 'aria-pressed': String(chosen.has(a.id)), onclick: () => pick(a) }, picture(a), a.title)));
  const add = (items) => { for (const a of items ?? []) if (a.type === 'artist' && !shown.has(a.id)) shown.set(a.id, a); draw(); };
  const find = (q) => quiet(api('search', { q, filter: 'artists' })).then((r) => r?.sections.flatMap((s) => s.items) ?? []);
  const pick = async (a) => {
    if (chosen.has(a.id)) { chosen.delete(a.id); return draw(); }
    chosen.set(a.id, { ...a, at: Date.now() });
    draw();
    const page = await quiet(api('browse', { id: a.id }));
    add(page?.sections.flatMap((s) => s.items).slice(-10));
  };
  const load = () => [...languages].slice(0, 4).forEach((l) => find(`top ${l} singers`).then((items) => add(items.slice(0, 12))));

  const tongues = h('div', { class: 'chips', role: 'group', 'aria-label': 'Music languages' }, LANGUAGES.map((l) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(languages.has(l)), onclick: (e) => {
    if (languages.has(l) && languages.size > 1) languages.delete(l);
    else languages.add(l);
    e.currentTarget.setAttribute('aria-pressed', String(languages.has(l)));
    load();
  } }, l)));
  let typing;
  const search = h('input', { type: 'search', placeholder: 'Search artists', 'aria-label': 'Search artists', oninput: () => {
    clearTimeout(typing);
    typing = setTimeout(async () => {
      if (!search.value.trim()) return;
      const items = await find(search.value.trim());
      const old = [...shown];
      shown.clear();
      add(items.slice(0, 8));
      for (const [id, a] of old) if (!shown.has(id)) shown.set(id, a);
      draw();
    }, 350);
  } });
  draw();
  load();
  return [h('h1', {}, 'What do you listen to?'), h('p', { class: 'lead' }, 'Pick your music languages and a few artists. Every pick brings in more like it.'),
    tongues, h('div', { class: 'filterbar' }, search), faces, h('div', { class: 'sticky' }, done)];
};

// ---------- Explore ----------

const feature = (title, text, badge, href, thumbs) =>
  h('a', { class: 'feature', href }, h('span', { class: 'strip' }, thumbs.slice(0, 4).map((thumb) => picture({ thumb }))), h('span', { class: 'badge' }, badge), h('span', { class: 'caption' }, h('b', {}, title), h('span', {}, text)));

// Which of the phone app's little pictures goes with a mood.
const MOODS = [['chill', /chill|relax|sleep|calm/i], ['commute', /commute|travel|drive|road/i], ['energize', /energi|work ?out|gym|run/i], ['feelgood', /feel.good|happy|good vibes/i], ['focus', /focus|study|concentrat/i], ['gaming', /gam(e|ing)/i], ['party', /party|dance|celebrat/i], ['romance', /romanc|love/i], ['sad', /sad|blue|heartbreak|melanchol/i], ['music', /./]];
const moodPicture = (title) => {
  const make = (tag) => document.createElementNS('http://www.w3.org/2000/svg', tag);
  const svg = make('svg');
  svg.setAttribute('class', 'mood phone-only');
  svg.setAttribute('aria-hidden', 'true');
  const use = make('use');
  use.setAttribute('href', `/moods.svg#${MOODS.find(([, words]) => words.test(title))[0]}`);
  svg.append(use);
  return svg;
};
const moodTiles = (moods) => h('div', { class: 'moods' }, moods.map((m) => {
  const tile = h('a', { href: moodPath(m) }, h('span', {}, m.title), moodPicture(m.title));
  tile.style.setProperty('--stripe', m.color);
  return tile;
}));

export const explorePage = async () => {
  const [moods, charts, fresh] = await Promise.all([api('moods'), quiet(api('browse', { id: 'FEmusic_charts' })), quiet(newReleases())]);
  const thumbs = (page) => [...new Set((page?.sections?.flatMap((s) => s.items) ?? page ?? []).map((i) => i.thumb).filter(Boolean))];
  if (phone.matches) {
    return [
      h('h1', {}, 'Explore'),
      store.searches.length > 0 && h('div', { class: 'chips recent' }, store.searches.slice(0, 12).map((q) => h('a', { class: 'chip', href: `/search?${new URLSearchParams({ q })}` }, icon('clock'), q))),
      h('section', {}, heading('Moods & genres', h('a', { class: 'more', href: '/moods' }, 'See all')), moodTiles(moods.groups[0].moods.slice(0, 8))),
      h('div', { class: 'features' },
        feature('Top charts this week', 'Trending songs and videos', 'Charts', browsePath('FEmusic_charts'), thumbs(charts)),
        feature('New releases', 'Fresh music in your languages', 'New', RELEASES, thumbs(fresh)),
        !store.settings.hidePodcasts && feature('Podcasts', 'Popular shows and episodes', 'Listen', '/podcasts', []),
        feature('Antakshari', 'The song game, for two or more teams', 'Play', '/antakshari', [])),
    ];
  }
  return [
    h('h1', {}, 'Explore'),
    store.searches.length > 0 && h('div', { class: 'chips' }, store.searches.slice(0, 10).map((q) => h('a', { class: 'chip', href: `/search?${new URLSearchParams({ q })}` }, q)), button('Clear', () => { store.put('searches', []); refresh(); }, { kind: 'small' })),
    h('div', { class: 'features' },
      feature('Top charts', 'What India is playing now', 'Charts', browsePath('FEmusic_charts'), thumbs(charts)),
      feature('New releases', 'Fresh music in your languages', 'New', RELEASES, thumbs(fresh)),
      !store.settings.hidePodcasts && feature('Podcasts', 'Popular shows and episodes', 'Listen', '/podcasts', []),
      feature('Antakshari', 'The song game, for two or more teams', 'Play', '/antakshari', [])),
    ...moods.groups.map((g) => h('section', {}, heading(g.title), moodTiles(g.moods))),
  ];
};

export const moodsPage = async () => [h('h1', {}, 'Moods and genres'), ...(await api('moods')).groups.map((g) => h('section', {}, heading(g.title), moodTiles(g.moods)))];

const HIDES = { videos: 'hideVideos', podcasts: 'hidePodcasts', episodes: 'hidePodcasts' }; // kinds the filters leave out
export const searchPage = async (params) => {
  const q = params.get('q')?.trim().slice(0, 120) ?? '';
  const filter = params.get('filter') ?? '';
  document.getElementById('q').value = q;
  if (!q) return explorePage();
  store.searched(q);
  const data = await api('search', { q, ...(filter && { filter }) });
  const mine = filter ? [] : [...store.liked, ...store.playlists.flatMap((p) => p.songs)].filter((s, i, all) => `${s.title} ${s.artists?.map((a) => a.name).join(' ')}`.toLowerCase().includes(q.toLowerCase()) && all.findIndex((x) => x.id === s.id) === i).slice(0, 6);
  const found = data.sections.map(section).filter(Boolean);
  return [
    h('h1', {}, `Results for “${q}”`),
    chips(FILTERS.filter(([f]) => f === filter || !(HIDES[f] && store.settings[HIDES[f]])), filter, (f) => go(`/search?${new URLSearchParams({ q, ...(f && { filter: f }) })}`), 'Filter results'),
    mine.length > 0 && section({ title: 'In your library', items: mine, own: true }),
    ...(found.length ? found : data.sections.length
      ? [empty('Your filters hide these results', 'You can change them in Settings, under Filters and blocks.', h('a', { class: 'pill primary', href: '/settings' }, 'Open settings'))]
      : [empty('Nothing found', 'Check the spelling, or try fewer words.')]),
  ];
};

// ---------- Album, playlist, artist, podcast ----------

const toggle = (on, labels, glyphs, flip) => {
  const el = button(labels[Number(on)], () => { const next = flip(); el.replaceChildren(icon(glyphs[Number(next)]), labels[Number(next)]); el.setAttribute('aria-pressed', String(next)); }, { glyph: glyphs[Number(on)], 'aria-pressed': String(on) });
  return el;
};

const pageShare = (id) => button('Copy link', () => navigator.clipboard.writeText(`${location.origin}${browsePath(id)}`).then(() => toast('Link copied'), () => toast('Copying is blocked in this browser')), { glyph: 'share' });

export const browsePage = async (id, query) => {
  const params = query.get('params');
  const data = await api('browse', { id, ...(params && { params }) });
  if (!data.title && !data.sections.length) return [empty('Not available', 'YouTube Music doesn’t have this page any more.')];
  const isArtist = id.startsWith('UC');
  if (id.startsWith('FEmusic') || id.startsWith('MPAD')) return [h('h1', {}, data.title || 'Browse'), ...data.sections.map(section)];

  const first = data.sections.find((s) => s.items.some(isTrack));
  const isShow = id.startsWith('MPSP');
  let hidden = 0;
  // A podcast someone opens is what they came for, whatever the filters say.
  const allowed = (items) => { const all = items.filter(isTrack); const kept = isShow ? all : store.allowed(all, !isArtist); hidden += all.length - kept.length; return kept; };
  const songs = allowed(first?.items ?? []);
  const item = { type: isArtist ? 'artist' : isShow ? 'podcast' : id.startsWith('MPRE') ? 'album' : 'playlist', id, title: data.title, subtitle: data.subtitle, thumb: data.thumb ?? songs[0]?.thumb };
  const top = hero({ ...data, thumb: item.thumb, type: item.type }, ...(songs.length ? playButtons(() => songs, data.title) : []),
    isArtist
      ? toggle(store.isFollowed(id), ['Follow', 'Following'], ['plus', 'check'], () => store.toggleFollow(item))
      : toggle(store.isSaved(id), ['Save', 'Saved'], ['plus', 'check'], () => store.toggleSaved(item)),
    !isArtist && !isShow && songs.length > 0 && button('Copy to my playlists', () => { store.createPlaylist(data.title, songs); toast('Copied to your playlists'); }, { glyph: 'list' }), pageShare(id));
  if (isArtist) return [top, ...data.sections.map(section)];

  const list = h('ol', { class: 'songs' });
  const numbered = id.startsWith('MPRE');
  const addRows = (from) => { for (let i = from; i < songs.length; i++) list.append(songRow(songs, i, { number: numbered, from: data.title })); };
  addRows(0);
  const note = h('p', { class: 'quiet filtered' });
  const count = () => { note.hidden = !hidden; note.replaceChildren(`${hidden} song${hidden === 1 ? ' is' : 's are'} hidden by your filters. `, h('a', { class: 'more', href: '/settings' }, 'Settings')); };
  count();
  let token = first?.more;
  const more = button('Show more songs', async () => {
    more.disabled = true;
    try {
      const page = await api('more', { token });
      const from = songs.length;
      songs.push(...allowed(page.items));
      addRows(from);
      count();
      token = page.more;
      more.hidden = !token;
      markCurrent();
    } catch (error) {
      toast(error.message);
    }
    more.disabled = false;
  }, { hidden: !token });
  return [top, note, list, more, ...data.sections.filter((s) => s !== first).map(section)];
};

// ---------- Behind the song ----------

const fact = (label, value) => value && h('div', { class: 'fact' }, h('b', {}, value), h('span', {}, label));

export const songPage = async (id) => {
  const known = [player.song, ...store.liked, ...store.recent].find((s) => s?.id === id);
  const song = known ?? (await api('song', { id })).song;
  if (!song) return [empty('Song not found', 'YouTube Music doesn’t have this song any more.')];
  const listens = store.plays.filter((p) => p[0] === id);
  const day = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  return [
    hero({ ...song, subtitle: song.artists?.map((a) => a.name).join(', '), type: 'song' },
      button('Play', () => player.play([song], 0, { from: song.title }), { glyph: 'play', kind: 'primary' }), button('Start radio', () => radio(song), { glyph: 'radio' }), button('Share', () => share(song), { glyph: 'share' })),
    h('section', {}, heading('Behind the song'), h('div', { class: 'facts' },
      fact('Album', song.album?.name), fact('Length', song.duration && clock(song.duration)), fact('Times you played it', String(listens.length)),
      fact('Time you spent on it', listens.some((p) => p[2]) && `${Math.max(1, Math.round(listens.reduce((sum, p) => sum + p[2], 0) / 60))} min`), fact('First played', listens[0] && day(listens[0][1])), fact('Last played', listens.at(-1) && day(listens.at(-1)[1])))),
    later(async () => (await related(song)).map((s) => section({ ...s, limit: 12 }))),
  ];
};

