// Listen Together: one person hosts, everyone hears the same song at the same moment. Speaks the phone app's protocol.
import { player } from './player.js';
import { store } from './store.js';
import { coverOf, decode, encode } from './proto.js';
import { refresh } from './nav.js';
import { button, names, picture, room as roomHook } from './kit.js';
import { askName, h, icon, phone, toast } from './ui.js';

const HERE = `${location.origin.replace(/^http/, 'ws')}/rooms`;
const state = { step: 'out', code: '', me: '', host: false, users: [], asking: [], ideas: [], token: '' };
let socket = null;
let offset = null; // server clock minus ours, ms
let bestTrip = Infinity;
let timers = [];
let lastSong = null;
let revision = 0;
let waiting = null; // the song a guest is loading until everyone is ready
let tries = 0;

const draw = () => { if (location.pathname === '/together') refresh(); };
const send = (type, value) => { if (socket?.readyState === WebSocket.OPEN) socket.send(encode(type, value)); };
const serverNow = () => (offset === null ? null : Date.now() + offset);

const idOf = (song) => song.using?.id ?? song.id; // guests hear the version the host picked
const toTrack = (song) => ({ id: idOf(song), title: song.title, artist: names(song), album: song.album?.name ?? '', duration: (song.using?.duration || song.duration || 180) * 1000, thumbnail: song.using?.video ? `https://i.ytimg.com/vi/${song.using.id}/mqdefault.jpg` : song.thumb ?? '' });
const toSong = (t) => ({ type: 'song', id: t.id, title: t.title, artists: t.artist ? [{ name: t.artist, id: null }] : [], album: t.album ? { name: t.album, id: null } : null, duration: Math.round(t.duration / 1000) || null, thumb: coverOf(t.thumbnail) || null });

const ping = () => send('ping', { clientTime: Date.now(), sequence: Date.now() % 1e6 });
const onPong = ({ clientTime, receivedAt, sentAt }) => {
  const now = Date.now();
  const trip = Math.max(0, now - clientTime - (sentAt - receivedAt));
  if (!sentAt || trip > 10_000) return;
  const sample = sentAt + trip / 2 - now;
  bestTrip = Math.min(bestTrip, trip);
  offset = offset === null ? sample : offset + (trip <= bestTrip + 50 ? 0.25 : 0.05) * (sample - offset);
};

// ---------- Host ----------

const act = (action, more = {}) => send('playback_action', { action, ...more });
const timed = (action) => act(action, { trackId: idOf(player.song), position: Math.round(player.position * 1000), capturedAt: serverNow() ?? 0 });
const ahead = () => player.queue.slice(player.index + 1, player.index + 51).map(toTrack);

let wasPlaying = false;
const tellSong = () => {
  if (!state.host || !player.song || lastSong === player.song.key) return;
  lastSong = player.song.key;
  act('change_track', { trackInfo: toTrack(player.song), queue: ahead(), queueTitle: player.from });
  wasPlaying = false; // guests wait at the start of a new song until they hear "play"
};

player.addEventListener('song', tellSong);
player.addEventListener('state', () => {
  if (!state.host || !player.song || player.loading) return;
  tellSong();
  if (player.playing !== wasPlaying) timed(player.playing ? 'play' : 'pause');
  wasPlaying = player.playing;
});
player.addEventListener('seek', () => { if (state.host && player.song) timed('seek'); });
let queueTimer;
player.addEventListener('queue', () => {
  if (!state.host || !player.song) return;
  clearTimeout(queueTimer);
  queueTimer = setTimeout(() => act('sync_queue', { queue: ahead(), queueTitle: player.from }), 500);
});

// ---------- Guest ----------

const placeNow = (position, at, playing) => (position + (playing && at && serverNow() ? Math.max(0, serverNow() - at) : 0)) / 1000;

const match = (position, playing) => {
  player.syncing = true;
  if (Math.abs(player.position - position) > (playing && player.playing ? 1.2 : 0.4)) player.seek(position);
  if (player.playing !== playing) player.toggle(playing);
  player.syncing = false;
};

const load = (track, queue, position, playing) => {
  waiting = { id: track.id, position, playing, at: serverNow() };
  player.follow(toSong(track), queue.map(toSong), position);
};

// A guest's song has loaded: tell the server, then keep the pace the host last set.
player.addEventListener('state', () => {
  if (!waiting || !player.playing || state.step !== 'in' || state.host) return;
  const { id, position, playing, at } = waiting;
  waiting = null;
  send('buffer_ready', { trackId: id });
  match(placeNow(position * 1000, at, playing), playing);
});

const onSync = ({ action, trackId, position, trackInfo, queue, volume, serverTime, revision: rev }) => {
  if (rev && rev < revision) return;
  revision = Math.max(revision, rev);
  if (action === 'change_track' && trackInfo) return load(trackInfo, queue, 0, false);
  if (action === 'sync_queue') return player.followQueue(queue.map(toSong));
  if (action === 'queue_add' && trackInfo) return player.followQueue([...player.queue.slice(player.index + 1), toSong(trackInfo)]);
  if (action === 'queue_remove') return player.followQueue(player.queue.slice(player.index + 1).filter((s) => s.id !== trackId));
  if (action === 'queue_clear') return player.followQueue([]);
  if (action === 'set_volume') return void volume;
  if (!['play', 'pause', 'seek'].includes(action)) return;
  if (trackId && player.song && trackId !== player.song.id) return send('request_sync');
  const playing = action === 'seek' ? player.playing || Boolean(waiting?.playing) : action === 'play';
  const place = placeNow(position, serverTime, playing);
  if (waiting) Object.assign(waiting, { position: place, playing, at: serverNow() });
  else match(place, playing);
};

const onState = ({ currentTrack, isPlaying, position, lastUpdate, queue, revision: rev }) => {
  revision = Math.max(revision, rev);
  if (!currentTrack?.id) return player.toggle(false);
  const place = placeNow(position, lastUpdate, isPlaying);
  if (player.song && currentTrack.id === player.song.id) return match(place, isPlaying);
  load(currentTrack, queue, place, isPlaying);
};

// ---------- Room ----------

const enter = ({ code, me, host, token, users }) => {
  Object.assign(state, { step: 'in', code, me, host, users, token: token || state.token, asking: [], ideas: [] });
  store.set({ room: { code, token: state.token, at: Date.now(), server: store.settings.server ?? '' } });
  tries = 0;
  revision = 0;
  lastSong = null;
  setRole();
  toast(host ? `Room ${code} is open` : `You’re in room ${code}`);
};

const setRole = () => {
  player.guest = state.step === 'in' && !state.host;
  roomHook.suggest = player.guest ? (song) => { send('suggest_track', { trackInfo: toTrack(song) }); toast('Suggestion sent to the host'); } : null;
  if (state.host && player.song) {
    tellSong();
    wasPlaying = player.playing;
    if (player.playing) timed('play');
  }
};

const leave = (message) => {
  if (state.step === 'in') send('leave_room');
  timers.forEach(clearInterval);
  timers = [];
  const old = socket;
  socket = null;
  setTimeout(() => old?.close(), 200);
  Object.assign(state, { step: 'out', code: '', host: false, users: [], asking: [], ideas: [], token: '' });
  store.set({ room: null });
  waiting = null;
  setRole();
  if (message) toast(message);
  draw();
};

const nameOf = (id) => state.users.find((u) => u.userId === id)?.username;
const without = (id) => { state.users = state.users.filter((u) => u.userId !== id); };

const on = {
  pong: onPong,
  room_created: (m) => enter({ code: m.roomCode, me: m.userId, token: m.sessionToken, host: true, users: [{ userId: m.userId, username: store.settings.name, isHost: true, isConnected: true }] }),
  join_approved: (m) => { enter({ code: m.roomCode, me: m.userId, token: m.sessionToken, host: false, users: m.state?.users ?? [] }); if (m.state) onState(m.state); },
  reconnected: (m) => { enter({ code: m.roomCode, me: m.userId, host: m.isHost, users: m.state?.users ?? [] }); if (!m.isHost && m.state) onState(m.state); },
  join_rejected: () => leave('The host didn’t let you in'),
  join_request: (m) => { state.asking = [...state.asking.filter((a) => a.userId !== m.userId), m].slice(-30); toast(`${m.username} wants to join the room`); },
  user_joined: (m) => { without(m.userId); state.users.push({ ...m, isConnected: true }); state.asking = state.asking.filter((a) => a.userId !== m.userId); toast(`${m.username} joined`); },
  user_left: (m) => { toast(`${m.username || nameOf(m.userId) || 'Someone'} left`); without(m.userId); },
  user_disconnected: (m) => { state.users = state.users.map((u) => (u.userId === m.userId ? { ...u, isConnected: false } : u)); },
  user_reconnected: (m) => { state.users = state.users.map((u) => (u.userId === m.userId ? { ...u, isConnected: true } : u)); },
  host_changed: (m) => { state.host = m.newHostId === state.me; state.users = state.users.map((u) => ({ ...u, isHost: u.userId === m.newHostId })); lastSong = null; setRole(); toast(state.host ? 'You’re the host now' : `${m.newHostName} is the host now`); },
  kicked: () => leave('The host removed you from the room'),
  sync_playback: (m) => { if (!state.host) onSync(m); },
  sync_state: (m) => { if (!state.host) onState(m); },
  buffer_complete: () => { if (!state.host) send('request_sync'); },
  suggestion_received: (m) => { state.ideas = [...state.ideas, m].slice(-20); toast(`${m.fromUsername} suggested ${m.trackInfo?.title}`); },
  suggestion_approved: (m) => toast(`The host added ${m.trackInfo?.title ?? 'your song'}`),
  suggestion_rejected: () => toast('The host passed on your suggestion'),
  error: (m) => {
    if (m.code === 'session_not_found') return leave('That room has closed');
    toast(m.message || 'The room server reported a problem');
    if (state.step === 'joining') leave();
  },
};
const SILENT = new Set(['pong', 'sync_playback', 'sync_state', 'buffer_complete', 'buffer_wait']);

const connect = (then) => {
  offset = null;
  bestTrip = Infinity;
  const server = store.settings.server || HERE;
  let mine;
  try {
    mine = new WebSocket(server);
  } catch {
    return leave('That server address doesn’t work');
  }
  socket = mine;
  mine.binaryType = 'arraybuffer';
  let queue = Promise.resolve();
  mine.onopen = () => {
    then();
    [0, 250, 500].forEach((ms) => setTimeout(ping, ms));
    timers.forEach(clearInterval);
    timers = [setInterval(ping, 25_000), setInterval(() => { if (state.host && player.playing) timed('play'); }, 8000)];
  };
  // Unpacking can wait on decompression, so messages line up behind each other.
  mine.onmessage = ({ data }) => {
    queue = queue.then(async () => {
      if (socket !== mine) return;
      const [type, message] = await decode(data);
      on[type]?.(message);
      if (!SILENT.has(type)) draw();
    }).catch((error) => console.error('Listen Together:', error));
  };
  mine.onclose = () => {
    if (socket !== mine) return;
    if ((state.step !== 'in' && state.step !== 'back') || tries >= 8) return leave('Lost the connection to the room');
    state.step = 'back';
    draw();
    setTimeout(() => {
      if (socket !== mine) return;
      // The room belongs to the server it was opened on.
      if (server !== (store.settings.server || HERE)) return leave('You changed the room server, so you left the room');
      connect(() => send('reconnect', { sessionToken: state.token }));
    }, Math.min(30_000, 1000 * 2 ** tries++));
  };
};

const myName = async () => {
  if (store.settings.name) return store.settings.name;
  const name = await askName('What should friends call you?', 'Continue', '', 'Your name');
  if (name) store.set({ name });
  return name;
};

const create = async () => {
  const username = await myName();
  if (!username) return;
  state.step = 'joining';
  connect(() => send('create_room', { username }));
  draw();
};

export const join = async (code) => {
  const roomCode = code.trim().toUpperCase();
  if (!/^[A-Z0-9]{4,12}$/.test(roomCode)) return toast('That room code doesn’t look right');
  const username = await myName();
  if (!username) return;
  state.step = 'joining';
  connect(() => send('join_room', { roomCode, username }));
  draw();
};

// The same page as the phone app draws it.
const outOnPhone = (code) => {
  const name = h('input', { type: 'text', maxlength: 24, placeholder: 'Enter a username', 'aria-label': 'Your name', autocomplete: 'nickname', value: store.settings.name });
  const named = () => { if (name.value.trim()) store.set({ name: name.value.trim() }); };
  const face = (color, inside) => h('i', { class: color }, inside);
  return [
    h('h1', { class: 'big-title' }, 'Listen together'),
    h('p', { class: 'lead' }, 'Same song, same second, wherever your friends are.'),
    h('div', { class: 'friends' }, face('yellow', store.settings.name ? [...store.settings.name][0].toUpperCase() : icon('user')), face('mint', icon('user')), face('pink', icon('user')), face('', icon('plus'))),
    h('div', { class: 'how' }, h('h2', {}, 'How it works'), h('ol', {}, ['Start a room and share the code', 'Friends join from their own phones', 'Everyone hears the same song in sync'].map((step, i) => h('li', {}, h('i', {}, i + 1), step)))),
    h('label', { class: 'field' }, h('b', {}, 'Your name'), h('span', {}, icon('user'), name)),
    button('Start a room', () => { named(); create(); }, { glyph: 'plus', kind: 'primary wide' }),
    h('form', { class: 'field', onsubmit: (e) => { e.preventDefault(); named(); join(code.value); } }, h('b', {}, 'Have a code?'), h('div', { class: 'join' }, h('span', {}, code), h('button', { type: 'submit', class: 'ink' }, 'Join'))),
    h('p', { class: 'quiet' }, 'Friends on the Baaja phone app can join too: in the app’s Listen Together settings, set the server to ', h('code', {}, HERE), '. Nothing about a room is kept once it closes.'),
  ];
};

export const togetherPage = (params) => {
  if (state.step === 'joining') return [h('h1', {}, 'Listen Together'), h('p', { class: 'lead' }, 'Connecting. If you’re joining a room, the host needs to let you in.'), button('Cancel', () => leave())];
  if (state.step === 'out') {
    const code = h('input', { type: 'text', required: true, maxlength: 12, placeholder: 'Room code', 'aria-label': 'Room code', value: params.get('room') ?? '', autocomplete: 'off' });
    if (phone.matches) return outOnPhone(code);
    return [
      h('h1', {}, 'Listen Together'),
      h('p', { class: 'lead' }, 'Hear the same song at the same moment as your friends. They can use this website on any computer or phone.'),
      h('div', { class: 'boxes' },
        h('div', { class: 'box mint' }, h('h2', {}, 'Start a room'), h('p', {}, 'You pick the music and get a code to share.'), button('Create room', create, { kind: 'primary', glyph: 'plus' })),
        h('div', { class: 'box yellow' }, h('h2', {}, 'Join a room'), h('p', {}, 'Type the code your friend sent you.'), h('form', { class: 'filterbar', onsubmit: (e) => { e.preventDefault(); join(code.value); } }, code, h('button', { type: 'submit', class: 'pill' }, 'Join')))),
      h('p', { class: 'quiet' }, 'Friends on the Baaja phone app can join too: in the app’s Listen Together settings, set the server to ', h('code', {}, HERE), '. Nothing about a room is kept once it closes.'),
    ];
  }
  const person = (u) => h('li', {}, h('span', { class: `face${u.isConnected ? '' : ' away'}` }, (u.username || '?')[0].toUpperCase()), h('span', { class: 'words' }, h('b', {}, u.username, u.userId === state.me && ' (you)'), h('span', {}, u.isHost ? 'Host' : u.isConnected ? 'Listening' : 'Reconnecting…')),
    state.host && u.userId !== state.me && button('Make host', () => send('transfer_host', { newHostId: u.userId }), { kind: 'small' }), state.host && u.userId !== state.me && button('Remove', () => { send('kick_user', { userId: u.userId, reason: '' }); }, { kind: 'small' }));
  const answer = (list, item, yes, no) => {
    const drop = () => { state[list] = state[list].filter((x) => x !== item); draw(); };
    return [button('Yes', () => { yes(); drop(); }, { kind: 'small primary', glyph: 'check' }), button('No', () => { no(); drop(); }, { kind: 'small' })];
  };
  return [
    h('h1', {}, 'Listen Together'),
    state.step === 'back' && h('p', { class: 'problem' }, 'Connection lost. Reconnecting…'),
    h('div', { class: 'box code' }, h('span', {}, 'Room code'), h('strong', {}, state.code), h('div', { class: 'tools' },
      button('Copy invite link', () => navigator.clipboard.writeText(`${location.origin}/together?room=${state.code}`).then(() => toast('Invite link copied')), { glyph: 'share' }),
      !state.host && button('Sync now', () => send('request_sync'), { glyph: 'repeat' }), button('Leave room', () => leave('You left the room')))),
    h('p', { class: 'lead' }, state.host ? 'You’re the host. Whatever you play, everyone hears.' : 'The host picks the music. Use ••• on any song to suggest it.'),
    state.asking.length > 0 && h('section', {}, h('h2', {}, 'Wants to join'), h('ul', { class: 'guests' }, state.asking.map((a) => h('li', {}, h('span', { class: 'face' }, a.username[0]?.toUpperCase()), h('span', { class: 'words' }, h('b', {}, a.username)), ...answer('asking', a, () => send('approve_join', { userId: a.userId }), () => send('reject_join', { userId: a.userId, reason: '' })))))),
    state.ideas.length > 0 && h('section', {}, h('h2', {}, 'Suggestions'), h('ul', { class: 'guests' }, state.ideas.map((s) => h('li', {}, picture({ thumb: coverOf(s.trackInfo.thumbnail) }), h('span', { class: 'words' }, h('b', {}, s.trackInfo.title), h('span', {}, `From ${s.fromUsername}`)), ...answer('ideas', s, () => { send('approve_suggestion', { suggestionId: s.suggestionId }); player.playNext(toSong(s.trackInfo)); }, () => send('reject_suggestion', { suggestionId: s.suggestionId, reason: '' })))))),
    h('section', {}, h('h2', {}, `In the room (${state.users.length})`), h('ul', { class: 'guests' }, state.users.map(person))),
  ];
};

// Coming back within ten minutes puts you back in the room.
export const resumeRoom = () => {
  const { room } = store.settings;
  const age = Date.now() - room?.at;
  if (!room?.token || !(age >= 0 && age <= 600_000) || (room.server ?? '') !== (store.settings.server ?? '')) return;
  Object.assign(state, { step: 'back', code: room.code, token: room.token });
  connect(() => send('reconnect', { sessionToken: room.token }));
};
