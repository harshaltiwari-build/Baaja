// Listen Together rooms, speaking the phone app's protocol. Rooms live in memory and end with the server.
import { createHash, randomInt, randomUUID } from 'node:crypto';
import { coverOf, decode, encode } from './public/proto.js';

const MAX = { rooms: 2000, people: 30, queue: 200, bytes: 256 * 1024, perSecond: 40, sockets: 5000, perAddress: 40, ideas: 20, roomsPerAddress: 20, waiting: 30, waitingPerAddress: 5 };
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const AWAY = 10 * 60_000; // how long a dropped guest keeps their place
const EMPTY_ROOM = 2 * 60_000; // how long a room waits when everyone dropped out
const BUFFER = 8000; // the longest a room waits for slow guests

const clean = (value, max = 200) => String(value ?? '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, max);
const cleanTrack = (t) => (t && clean(t.id, 64) ? Object.freeze({
  id: clean(t.id, 64), title: clean(t.title), artist: clean(t.artist), album: clean(t.album),
  duration: Math.max(0, Math.min(Number(t.duration) || 0, 864e5)), thumbnail: coverOf(clean(t.thumbnail, 500)), suggestedBy: clean(t.suggestedBy, 24),
}) : null);
const cleanQueue = (queue) => queue.slice(0, MAX.queue).map(cleanTrack).filter(Boolean);

export const createRooms = ({ now = Date.now } = {}) => {
  const rooms = new Map(); // code -> room
  const seats = new Map(); // session token -> person

  const tell = (person, type, value) => person.send?.(encode(type, value));
  const everyone = (room, type, value, except) => {
    const bytes = encode(type, value);
    for (const p of room.people.values()) if (p !== except) p.send?.(bytes);
  };
  const card = (p) => ({ userId: p.id, username: p.name });
  const position = (room) => (room.playing ? room.position + Math.max(0, now() - room.at) : room.position);
  const setPlace = (room, place, playing) => { room.position = Number.isFinite(place) ? Math.max(0, Math.round(place)) : 0; room.playing = playing; room.at = now(); };
  const stateOf = (room) => ({
    roomCode: room.code, hostId: room.host.id, users: [...room.people.values()].map((p) => ({ ...card(p), isHost: p === room.host, isConnected: Boolean(p.send) })),
    currentTrack: room.track, isPlaying: room.playing, position: Math.round(position(room)), lastUpdate: now(), volume: 1, queue: room.queue, revision: room.revision,
  });

  const close = (room) => {
    clearTimeout(room.buffer);
    clearTimeout(room.empty);
    for (const p of [...room.people.values(), ...room.waiting.values()]) { clearTimeout(p.away); seats.delete(p.token); p.room = null; }
    rooms.delete(room.code);
  };

  const giveHost = (room, next) => {
    room.host = next;
    everyone(room, 'host_changed', { newHostId: next.id, newHostName: next.name });
    for (const asking of room.waiting.values()) tell(next, 'join_request', card(asking));
  };

  const drop = (person) => {
    const { room } = person;
    if (!room) return;
    clearTimeout(person.away);
    seats.delete(person.token);
    person.room = null;
    room.waiting.delete(person.id);
    if (!room.people.delete(person.id)) return;
    room.loading.delete(person);
    everyone(room, 'user_left', card(person));
    const next = [...room.people.values()].find((p) => p.send) ?? room.people.values().next().value;
    if (!next) return close(room);
    if (room.host === person) giveHost(room, next);
    bufferDone(room);
  };

  const bufferDone = (room, late = false) => {
    if (!room.buffer || (room.loading.size && !late)) return;
    clearTimeout(room.buffer);
    room.buffer = null;
    room.loading.clear();
    everyone(room, 'buffer_complete', { trackId: room.track?.id ?? '' });
  };

  const seat = (person, name) => Object.assign(person, { id: randomUUID(), token: randomUUID() + randomUUID(), name: clean(name, 24) || 'Guest' });
  const code = () => { for (;;) { const made = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join(''); if (!rooms.has(made)) return made; } };
  const refuse = (person, id, message) => tell(person, 'error', { code: id, message });

  const act = (person, m) => {
    const { room } = person;
    const trackInfo = cleanTrack(m.trackInfo);
    const out = { action: m.action, trackId: clean(m.trackId, 64), queueTitle: clean(m.queueTitle) };
    // The host's clock reading says when the position was true; bring it up to this moment.
    const age = m.capturedAt ? Math.max(0, Math.min(now() - m.capturedAt, 5000)) : 0;
    if (m.action === 'change_track') {
      if (!trackInfo) return;
      room.track = trackInfo;
      if (m.queue.length || m.queueTitle) room.queue = cleanQueue(m.queue);
      setPlace(room, 0, false);
      Object.assign(out, { trackId: trackInfo.id, trackInfo, queue: room.queue });
      clearTimeout(room.buffer);
      room.loading = new Set([...room.people.values()].filter((p) => p !== person && p.send));
      room.buffer = room.loading.size ? setTimeout(bufferDone, BUFFER, room, true) : null;
    } else if (m.action === 'play') setPlace(room, m.position + age, true);
    else if (m.action === 'pause') setPlace(room, m.position, false);
    else if (m.action === 'seek') setPlace(room, m.position + (room.playing ? age : 0), room.playing);
    else if (m.action === 'sync_queue') out.queue = room.queue = cleanQueue(m.queue);
    else if (m.action === 'queue_clear') room.queue = [];
    else if (m.action === 'queue_remove') room.queue = room.queue.filter((t) => t.id !== out.trackId);
    else if (m.action === 'queue_add') {
      if (!trackInfo || room.queue.length >= MAX.queue) return;
      room.queue.splice(m.insertNext ? 0 : room.queue.length, 0, trackInfo);
      Object.assign(out, { trackInfo, insertNext: m.insertNext });
    } else if (m.action === 'set_volume') out.volume = Math.max(0, Math.min(1, m.volume || 0));
    else return;
    everyone(room, 'sync_playback', { ...out, position: room.position, serverTime: now(), revision: ++room.revision }, person);
    if (room.buffer && m.action === 'change_track') everyone(room, 'buffer_wait', { trackId: room.track.id, waitingFor: [...room.loading].map((p) => p.id) });
  };

  const HOST = {
    playback_action: act,
    approve_join: ({ room }, m) => {
      const guest = room.waiting.get(m.userId);
      if (!guest || room.people.size >= MAX.people) return;
      room.waiting.delete(guest.id);
      room.people.set(guest.id, guest);
      seats.set(guest.token, guest);
      tell(guest, 'join_approved', { roomCode: room.code, userId: guest.id, sessionToken: guest.token, state: stateOf(room) });
      everyone(room, 'user_joined', card(guest), guest);
    },
    reject_join: ({ room }, m) => {
      const guest = room.waiting.get(m.userId);
      if (!guest) return;
      room.waiting.delete(guest.id);
      guest.room = null;
      tell(guest, 'join_rejected', { reason: clean(m.reason) });
    },
    kick_user: (person, m) => {
      const guest = person.room.people.get(m.userId);
      if (!guest || guest === person) return;
      tell(guest, 'kicked', { reason: clean(m.reason) });
      drop(guest);
    },
    transfer_host: (person, m) => {
      const next = person.room.people.get(m.newHostId);
      if (next?.send && next !== person) giveHost(person.room, next);
    },
    approve_suggestion: ({ room }, m) => {
      const idea = room.ideas.get(m.suggestionId);
      if (room.ideas.delete(m.suggestionId)) tell(idea.from, 'suggestion_approved', { suggestionId: m.suggestionId, trackInfo: idea.track });
    },
    reject_suggestion: ({ room }, m) => {
      const idea = room.ideas.get(m.suggestionId);
      if (room.ideas.delete(m.suggestionId)) tell(idea.from, 'suggestion_rejected', { suggestionId: m.suggestionId, reason: clean(m.reason) });
    },
  };

  const MEMBER = {
    leave_room: drop,
    request_sync: (person) => {
      if (now() - (person.syncedAt ?? 0) < 250) return;
      person.syncedAt = now();
      const s = stateOf(person.room);
      tell(person, 'sync_state', { currentTrack: s.currentTrack, isPlaying: s.isPlaying, position: s.position, lastUpdate: s.lastUpdate, queue: s.queue, volume: 1, revision: s.revision });
    },
    buffer_ready: (person, m) => { if (m.trackId === person.room.track?.id) { person.room.loading.delete(person); bufferDone(person.room); } },
    suggest_track: (person, m) => {
      const { room } = person;
      const track = cleanTrack({ ...m.trackInfo, suggestedBy: person.name });
      if (!track || person === room.host) return;
      if (room.ideas.size >= MAX.ideas) room.ideas.delete(room.ideas.keys().next().value);
      const suggestionId = randomUUID();
      room.ideas.set(suggestionId, { from: person, track });
      tell(room.host, 'suggestion_received', { suggestionId, fromUserId: person.id, fromUsername: person.name, trackInfo: track });
    },
  };

  /** Handles one message. Returns the person now using this connection, which changes when someone reconnects. */
  const receive = (person, type, m, at = now()) => {
    if (type === 'ping') tell(person, 'pong', { clientTime: m.clientTime, receivedAt: at, sentAt: now(), sequence: m.sequence });
    else if (type === 'create_room') {
      drop(person);
      if (rooms.size >= MAX.rooms || (person.from && [...rooms.values()].filter((r) => r.from === person.from).length >= MAX.roomsPerAddress)) return refuse(person, 'server_full', 'Too many rooms are open. Try again later'), person;
      seat(person, m.username);
      const room = { code: code(), from: person.from, host: person, people: new Map([[person.id, person]]), waiting: new Map(), ideas: new Map(), loading: new Set(), buffer: null, empty: null, track: null, queue: [], position: 0, playing: false, at: now(), revision: 0 };
      rooms.set(room.code, room);
      person.room = room;
      seats.set(person.token, person);
      tell(person, 'room_created', { roomCode: room.code, userId: person.id, sessionToken: person.token });
    } else if (type === 'join_room') {
      drop(person);
      const room = rooms.get(clean(m.roomCode, 12).toUpperCase());
      if (!room) return refuse(person, 'room_not_found', 'No room has that code'), person;
      const sameDoor = person.from && [...room.waiting.values()].filter((p) => p.from === person.from).length;
      if (room.people.size >= MAX.people || room.waiting.size >= MAX.waiting || sameDoor >= MAX.waitingPerAddress) return refuse(person, 'room_full', 'That room is full'), person;
      seat(person, m.username);
      person.room = room;
      room.waiting.set(person.id, person);
      tell(room.host, 'join_request', card(person));
    } else if (type === 'reconnect') {
      const back = seats.get(m.sessionToken);
      if (!back?.room) return refuse(person, 'session_not_found', 'That room has closed'), person;
      if (person !== back) drop(person);
      clearTimeout(back.away);
      clearTimeout(back.room.empty);
      if (back.send && back !== person) back.hangUp?.();
      Object.assign(back, { send: person.send, hangUp: person.hangUp });
      tell(back, 'reconnected', { roomCode: back.room.code, userId: back.id, state: stateOf(back.room), isHost: back.room.host === back });
      everyone(back.room, 'user_reconnected', card(back), back);
      return back;
    } else if (person.room?.people.has(person.id)) {
      if (MEMBER[type]) MEMBER[type](person, m);
      else if (HOST[type]) {
        if (person.room.host === person) HOST[type](person, m);
        else refuse(person, 'not_host', 'Only the host can do that');
      }
    }
    return person;
  };

  // A dropped connection keeps its seat for a while; the host's place goes to someone who is still here.
  const lost = (person) => {
    person.send = null;
    const { room } = person;
    if (!room) return;
    if (!room.people.has(person.id)) return drop(person);
    room.loading.delete(person);
    bufferDone(room);
    everyone(room, 'user_disconnected', card(person));
    person.away = setTimeout(drop, AWAY, person);
    person.away.unref?.();
    if (![...room.people.values()].some((p) => p.send)) {
      if (room.playing) setPlace(room, position(room), false);
      room.empty = setTimeout(close, EMPTY_ROOM, room);
      room.empty.unref?.();
    }
  };

  return { rooms, receive, lost };
};

// ---------- WebSocket ----------

const frame = (code, data) => {
  const size = data.length;
  const head = size < 126 ? Buffer.from([128 | code, size]) : size < 65_536 ? Buffer.from([128 | code, 126, size >> 8, size & 255]) : Buffer.alloc(10);
  if (head.length === 10) { head[0] = 128 | code; head[1] = 127; head.writeBigUInt64BE(BigInt(size), 2); }
  return Buffer.concat([head, data]);
};

/** Accepts room connections on the site's own server at [path]. */
export const serveRooms = (server, path, addressOf) => {
  const { receive, lost } = createRooms();
  const open = new Map(); // address -> connections
  let sockets = 0;

  server.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key'];
    const who = addressOf(req);
    const turnAway = (status) => { socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); socket.setTimeout(5000, () => socket.destroy()); };
    socket.on('error', () => socket.destroy());
    if (req.url.split('?')[0] !== path || !key || req.headers['sec-websocket-version'] !== '13') return turnAway('400 Bad Request');
    if (sockets >= MAX.sockets || (open.get(who) ?? 0) >= MAX.perAddress) return turnAway('503 Service Unavailable');
    sockets++;
    open.set(who, (open.get(who) ?? 0) + 1);
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64')}\r\n\r\n`);
    socket.setNoDelay(true);

    const reply = (code, bytes) => {
      // Someone who stopped reading would otherwise fill the server's memory.
      if (socket.writableLength > 4 * MAX.bytes) return socket.destroy();
      if (!socket.destroyed) socket.write(frame(code, Buffer.from(bytes)));
    };
    let person = {
      from: who,
      send: (bytes) => reply(2, bytes),
      hangUp: () => stop(1000),
    };
    const mine = person.send;
    let rest = Buffer.alloc(0);
    let parts = [];
    let partSize = 0;
    let alive = true;
    let count = 0;
    let jobs = Promise.resolve();
    const stop = (code) => { socket.end(frame(8, Buffer.from([code >> 8, code & 255]))); socket.removeAllListeners('data'); };
    const beat = setInterval(() => {
      if (!alive) return socket.destroy();
      alive = false;
      socket.write(frame(9, Buffer.alloc(0)));
    }, 30_000);
    const refill = setInterval(() => { count = 0; }, 1000);

    const onMessage = (bytes) => {
      const at = Date.now();
      jobs = jobs.then(async () => { const [type, message] = await decode(bytes); if (!socket.destroyed) person = receive(person, type, message, at); }).catch(() => stop(1007));
    };

    socket.on('data', (chunk) => {
      rest = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      while (rest.length >= 2) {
        const final = rest[0] & 128;
        const op = rest[0] & 15;
        let size = rest[1] & 127;
        let from = 2;
        if (size === 126) { if (rest.length < 4) return; size = rest.readUInt16BE(2); from = 4; }
        else if (size === 127) { if (rest.length < 10) return; size = Number(rest.readBigUInt64BE(2)); from = 10; }
        if (!(rest[1] & 128)) return stop(1002);
        if (op > 7 && (size > 125 || !final)) return stop(1002);
        if (size + partSize > MAX.bytes) return stop(1009);
        if (rest.length < from + 4 + size) return;
        const mask = rest.subarray(from, from + 4);
        const data = Buffer.from(rest.subarray(from + 4, from + 4 + size));
        for (let i = 0; i < size; i++) data[i] ^= mask[i & 3];
        rest = rest.subarray(from + 4 + size);
        alive = true;
        if (++count > MAX.perSecond) return stop(1008);
        if (op === 8) return stop(1000);
        if (op === 9) reply(10, data);
        else if (op === 10) continue;
        else if (op <= 2) {
          parts.push(data);
          partSize += size;
          if (!final) continue;
          const whole = parts.length === 1 ? data : Buffer.concat(parts);
          parts = [];
          partSize = 0;
          onMessage(whole);
        } else return stop(1002);
      }
    });
    socket.on('close', () => {
      clearInterval(beat);
      clearInterval(refill);
      sockets--;
      if (open.get(who) > 1) open.set(who, open.get(who) - 1);
      else open.delete(who);
      jobs.finally(() => { if (person.send === mine) lost(person); });
    });
  });
};
