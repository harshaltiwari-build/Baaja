// Settings, grouped like the phone app: listening, your music, app.
import { player } from './player.js';
import { store } from './store.js';
import { iconPicker, install, installed } from './install.js';
import { refresh } from './nav.js';
import { button, heading, picture } from './kit.js';
import { HOME_PARTS } from './pages.js';
import { showShortcuts } from './shortcuts.js';
import { confirm, h, icon, openDialog, phone, pickFile, saveFile, toast } from './ui.js';

const RELEASES = 'https://github.com/harshaltiwari-build/Baaja/releases/latest';

const row = (title, text, control) => h('label', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, title), text && h('span', {}, text)), control);

const flag = (key, title, text, { after } = {}) =>
  row(title, text, h('input', { type: 'checkbox', role: 'switch', checked: store.settings[key], onchange: (e) => { store.set({ [key]: e.target.checked }); after?.(); } }));

const pick = (key, title, text, options, after) =>
  row(title, text, h('select', { onchange: (e) => { const [value] = options[e.target.selectedIndex]; store.set({ [key]: value }); after?.(value); } }, options.map(([value, label]) => h('option', { selected: store.settings[key] === value }, label))));

const listOf = (key, title, none) => h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, title), store[key].length
  ? h('span', { class: 'chips' }, store[key].map((i) => h('button', { type: 'button', class: 'chip', 'aria-label': `Restore ${i.title}`, onclick: () => { store.put(key, store[key].filter((x) => x.id !== i.id)); refresh(); } }, i.title, ' ✕')))
  : h('span', {}, none)));

// ---------- Alarms ----------

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const saveAlarms = (alarms) => { store.put('alarms', alarms); refresh(); };

const alarmDialog = () => {
  const days = new Set();
  const time = h('input', { type: 'time', required: true, value: '07:00', 'aria-label': 'Alarm time' });
  const list = h('select', { 'aria-label': 'Playlist' }, h('option', { value: '' }, 'Liked songs'), store.playlists.map((p) => h('option', { value: p.id }, p.name)));
  const random = h('input', { type: 'checkbox', role: 'switch', checked: true });
  const close = openDialog('New alarm', h('form', { onsubmit: (e) => {
    e.preventDefault();
    close();
    saveAlarms([...store.alarms, { id: crypto.randomUUID(), on: true, time: time.value, playlist: list.value, random: random.checked, days: [...days] }].sort((a, b) => a.time.localeCompare(b.time)));
  } }, time, list, row('Shuffle', '', random),
  h('div', { class: 'chips', role: 'group', 'aria-label': 'Days' }, DAYS.map((d, i) => h('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', onclick: (e) => { days.has(i) ? days.delete(i) : days.add(i); e.currentTarget.setAttribute('aria-pressed', String(days.has(i))); } }, d))),
  h('p', { class: 'quiet' }, 'Pick no days to ring every day.'), h('button', { type: 'submit', class: 'pill primary' }, 'Save alarm')));
};

const alarms = () => [
  ...store.alarms.map((a) => row(a.time, `${store.playlist(a.playlist)?.name ?? 'Liked songs'} • ${a.days.length ? a.days.map((d) => DAYS[d]).join(', ') : 'Every day'}`, h('span', { class: 'pair' },
    h('input', { type: 'checkbox', role: 'switch', checked: a.on, 'aria-label': `Alarm at ${a.time}`, onchange: (e) => saveAlarms(store.alarms.map((x) => (x.id === a.id ? { ...x, on: e.target.checked } : x))) }),
    h('button', { type: 'button', class: 'plain', 'aria-label': `Delete alarm at ${a.time}`, onclick: () => saveAlarms(store.alarms.filter((x) => x.id !== a.id)) }, icon('trash'))))),
  h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Wake up to music'), h('span', {}, 'Baaja has to stay open and the device awake.')), button('Add alarm', alarmDialog, { glyph: 'bell', kind: 'small' })),
];

// ---------- Backup ----------

const backup = () => { saveFile(`baaja-backup-${new Date().toISOString().slice(0, 10)}.json`, store.backup(), 'application/json'); toast('Backup saved to your downloads'); };
const restore = async () => {
  const file = await pickFile('.json,application/json');
  if (!file || !(await confirm('Restore this backup?', 'It replaces the likes, playlists and history in this browser.', 'Restore'))) return;
  try {
    store.restore(await file.text());
    dispatchEvent(new Event('baaja-theme'));
    toast('Backup restored');
    refresh();
  } catch {
    toast('That file isn’t a Baaja website backup');
  }
};

export const settingsPage = () => {
  const retheme = () => dispatchEvent(new Event('baaja-theme'));
  const group = (title, ...rows) => h('section', { class: 'settings', data: { group: title } }, heading(title), h('div', { class: 'box' }, ...rows));
  const name = h('input', { type: 'text', maxlength: 24, value: store.settings.name, placeholder: 'Your name', onchange: (e) => store.set({ name: e.target.value.trim() }) });
  const server = h('input', { type: 'url', value: store.settings.server, placeholder: 'This website', onchange: (e) => {
    const value = e.target.value.trim();
    if (value && !/^wss?:\/\/\S+$/.test(value)) return toast('A server address starts with wss://');
    store.set({ server: value });
  } });
  const groups = [
    group('Appearance',
      pick('theme', 'Theme', '', [[null, 'Same as device'], ['light', 'Light'], ['dark', 'Dark']], retheme),
      flag('black', 'Pure black', 'Makes the dark theme fully black', { after: retheme }),
      flag('motion', 'Animations', 'Pages, buttons and lists move. Off when your device asks for less movement', { after: retheme }),
      flag('wavy', 'Wavy progress', 'The progress line moves while music plays', { after: retheme }),
      h('div', { class: 'setting icon-setting' }, h('span', { class: 'words' }, h('b', {}, 'App icon'), h('span', {}, installed() ? 'To change the installed app’s icon, pick one, then remove Baaja and install it again. Signed in, your library comes back by itself' : 'Used when you install Baaja')), iconPicker())),
    group('Playback',
      pick('rate', 'Speed', '', [0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => [r, `${r}×`]), (r) => player.setRate(r)),
      pick('seekStep', 'Seek step', 'How far the arrow keys jump', [5, 10, 15, 30].map((s) => [s, `${s} seconds`])),
      flag('skipBroken', 'Skip songs that won’t play', 'Move on when a song is blocked'),
      flag('sponsor', 'Skip non-music parts', 'Jumps over intros, talk and sponsor messages in videos, using the SponsorBlock community list')),
    group('Queue and radio',
      pick('form', 'Music or video', 'Plays every song this way when it exists', [['music', 'Music'], ['video', 'Video'], ['listed', 'As listed']]),
      flag('similar', 'Keep playing similar songs', 'When the queue ends, songs like it follow'),
      flag('noDuplicates', 'No duplicates in the queue', 'Adding a song again moves it'),
      flag('keepQueue', 'Remember the queue', 'Your last song and queue come back when you open Baaja')),
    group('Sleep and alarms', flag('fade', 'Fade out', 'The sleep timer lowers the volume for the last 20 seconds'), ...alarms()),
    group('Lyrics',
      flag('romanize', 'English letters', 'Shows Hindi, Punjabi, Tamil and other Indian lyrics in English letters too'),
      flag('lyricFollow', 'Follow the song', 'Scrolls to the line being sung'),
      flag('lyricTap', 'Tap a line to go there'),
      pick('lyricSize', 'Text size', '', [70, 85, 100, 115, 130, 145, 160, 175].map((s) => [s, `${s}%`]))),
    group('Recommendations',
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Languages and artists'), h('span', {}, (store.settings.languages.length ? store.settings.languages : [store.settings.language]).join(', '))), h('a', { class: 'pill small', href: '/welcome' }, 'Change')),
      ...HOME_PARTS.map(([part, label]) => row(`Show ${label.replace(/^[A-Z](?![A-Z]|ouTube)/, (c) => c.toLowerCase())} on Home`, '', h('input', { type: 'checkbox', role: 'switch', checked: !store.settings.homeOff.includes(part), onchange: (e) => store.set({ homeOff: e.target.checked ? store.settings.homeOff.filter((p) => p !== part) : [...store.settings.homeOff, part] }) })))),
    group('Filters and blocks',
      flag('hideExplicit', 'Hide explicit songs'), flag('hideVideos', 'Hide video songs', 'In a playlist they stay, and play as the album version'),
      flag('hidePodcasts', 'Hide podcasts'), flag('hideShort', 'Hide short songs', 'Previews and clips under a minute'),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Left out of suggestions'), h('span', {}, store.aside.length ? `${store.aside.length} song${store.aside.length === 1 ? '' : 's'}` : 'No songs. Use ••• on a song to leave it out')), store.aside.length > 0 && button('Use all again', () => { store.put('aside', []); refresh(); }, { kind: 'small' })),
      listOf('blocked', 'Blocked artists', 'None. Use ••• on a song or artist to block them.'), listOf('hidden', 'Hidden from Home', 'Nothing hidden.')),
    group('Listen Together', row('Your name', 'Friends in a room see this', name), row('Server', 'Leave empty to use this website’s own rooms', server)),
    group('Privacy',
      flag('history', 'Keep listening history', 'Used for statistics, recap and suggestions. It stays in this browser'),
      flag('searchHistory', 'Keep search history'),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Clear search history')), button('Clear', () => { store.put('searches', []); toast('Search history cleared'); }, { kind: 'small' }))),
    group('Backup', h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Backup file'), h('span', {}, 'Everything here lives in this browser. Save a copy, or move it to another device')), h('span', { class: 'pair' }, button('Save', backup, { kind: 'small', glyph: 'download' }), button('Restore', restore, { kind: 'small', glyph: 'upload' })))),
    group('YouTube', h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Google account'), h('span', {}, 'Brings in your YouTube likes and playlists, and keeps your library the same on all your devices')), h('a', { class: 'pill small', href: '/account' }, store.account ? 'Open' : 'Sign in')),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'YouTube history'), h('span', {}, 'Bring in what you already listened to, from a file Google gives you')), h('a', { class: 'pill small', href: '/import' }, 'Import'))),
    group('About',
      phone.matches && !installed() && h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Install app'), h('span', {}, 'Puts Baaja on your home screen. It opens full screen')), button('Install', install, { kind: 'small' })),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Privacy'), h('span', {}, 'What stays in your browser, and what doesn’t')), h('a', { class: 'pill small', href: '/privacy' }, 'Read')),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Baaja for the web'), h('span', {}, 'Free and open source, GPL-3.0. Not made by or connected to YouTube or Google')), h('a', { class: 'pill small', href: 'https://github.com/harshaltiwari-build/Baaja', target: '_blank', rel: 'noopener' }, 'GitHub')),
      h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Android app'), h('span', {}, 'Adds downloads, equalizer and offline play')), h('a', { class: 'pill small', href: RELEASES, target: '_blank', rel: 'noopener' }, 'Get it')),
      !phone.matches && h('div', { class: 'setting' }, h('span', { class: 'words' }, h('b', {}, 'Keyboard shortcuts'), h('span', {}, 'Press ? on any page to see them')), button('Show', showShortcuts, { kind: 'small' }))),
  ];
  const none = h('p', { class: 'quiet', hidden: true }, 'No settings match that.');
  const search = h('input', { type: 'search', placeholder: 'Search settings', 'aria-label': 'Search settings', oninput: () => {
    const q = search.value.trim().toLowerCase();
    for (const g of groups) {
      const all = g.dataset.group.toLowerCase().includes(q);
      let any = false;
      for (const s of g.querySelectorAll('.setting')) { s.hidden = !all && !s.textContent.toLowerCase().includes(q); any ||= !s.hidden; }
      g.hidden = !any;
    }
    none.hidden = groups.some((g) => !g.hidden);
  } });
  return [h('h1', {}, 'Settings'), h('div', { class: 'filterbar' }, search), none, ...groups];
};
