// Just enough Protocol Buffers for Listen Together, so rooms here work with rooms in the phone app.
// Each field is [number, type]; a type is a wire kind, a nested message, or either one in a list.
const TRACK = { id: [1, 's'], title: [2, 's'], artist: [3, 's'], album: [4, 's'], duration: [5, 'i'], thumbnail: [6, 's'], suggestedBy: [7, 's'] };
const USER = { userId: [1, 's'], username: [2, 's'], isHost: [3, 'b'], isConnected: [4, 'b'] };
const ROOM = { roomCode: [1, 's'], hostId: [2, 's'], users: [3, [USER]], currentTrack: [4, TRACK], isPlaying: [5, 'b'], position: [6, 'i'], lastUpdate: [7, 'i'], volume: [8, 'f'], queue: [9, [TRACK]], revision: [10, 'i'] };
const ACTION = { action: [1, 's'], trackId: [2, 's'], position: [3, 'i'], trackInfo: [4, TRACK], insertNext: [5, 'b'], queue: [6, [TRACK]], queueTitle: [7, 's'], volume: [8, 'f'], serverTime: [9, 'i'], revision: [10, 'i'], capturedAt: [11, 'i'] };
const PERSON = { userId: [1, 's'], username: [2, 's'] };
const REASON = { reason: [1, 's'] };
const ENVELOPE = { type: [1, 's'], payload: [2, 'y'], compressed: [3, 'b'] };

const MESSAGES = {
  create_room: { username: [1, 's'] }, join_room: { roomCode: [1, 's'], username: [2, 's'] }, leave_room: {}, request_sync: {},
  approve_join: { userId: [1, 's'] }, reject_join: { userId: [1, 's'], reason: [2, 's'] }, kick_user: { userId: [1, 's'], reason: [2, 's'] }, transfer_host: { newHostId: [1, 's'] },
  playback_action: ACTION, sync_playback: ACTION, ping: { clientTime: [1, 'i'], sequence: [2, 'i'] }, buffer_ready: { trackId: [1, 's'] }, reconnect: { sessionToken: [1, 's'] },
  suggest_track: { trackInfo: [1, TRACK] }, approve_suggestion: { suggestionId: [1, 's'] }, reject_suggestion: { suggestionId: [1, 's'], reason: [2, 's'] },
  room_created: { roomCode: [1, 's'], userId: [2, 's'], sessionToken: [3, 's'] }, join_request: PERSON, join_approved: { roomCode: [1, 's'], userId: [2, 's'], sessionToken: [3, 's'], state: [4, ROOM] },
  join_rejected: REASON, user_joined: PERSON, user_left: PERSON, user_reconnected: PERSON, user_disconnected: PERSON, kicked: REASON,
  buffer_wait: { trackId: [1, 's'], waitingFor: [2, ['s']] }, buffer_complete: { trackId: [1, 's'] }, error: { code: [1, 's'], message: [2, 's'] }, host_changed: { newHostId: [1, 's'], newHostName: [2, 's'] },
  sync_state: { currentTrack: [1, TRACK], isPlaying: [2, 'b'], position: [3, 'i'], lastUpdate: [4, 'i'], queue: [5, [TRACK]], volume: [6, 'f'], revision: [7, 'i'] },
  pong: { clientTime: [1, 'i'], receivedAt: [2, 'i'], sentAt: [3, 'i'], sequence: [4, 'i'] }, reconnected: { roomCode: [1, 's'], userId: [2, 's'], state: [3, ROOM], isHost: [4, 'b'] },
  suggestion_received: { suggestionId: [1, 's'], fromUserId: [2, 's'], fromUsername: [3, 's'], trackInfo: [4, TRACK] }, suggestion_approved: { suggestionId: [1, 's'], trackInfo: [2, TRACK] }, suggestion_rejected: { suggestionId: [1, 's'], reason: [2, 's'] },
};

const varint = (value) => {
  const out = [];
  let left = BigInt.asUintN(64, BigInt(Math.trunc(value)));
  do {
    const part = Number(left & 127n);
    left >>= 7n;
    out.push(left ? part | 128 : part);
  } while (left);
  return out;
};

const join = (parts) => {
  const out = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};

// The room server freezes its songs, so a long queue sent to many people is only written once.
const written = new WeakMap();
const packItem = (shape, item) => {
  if (!Object.isFrozen(item)) return pack(shape, item);
  if (!written.has(item)) written.set(item, pack(shape, item));
  return written.get(item);
};

const pack = (shape, value) => {
  const out = [];
  for (const [name, [number, kind]] of Object.entries(shape)) {
    const list = Array.isArray(kind);
    for (const item of list ? value[name] ?? [] : [value[name]]) {
      if (item === undefined || item === null || (!list && (item === '' || item === 0 || item === false))) continue;
      const type = list ? kind[0] : kind;
      if (type === 'i' || type === 'b') out.push(varint(number << 3), varint(Number(item)));
      else if (type === 'f') out.push(varint((number << 3) | 5), new Uint8Array(new Float32Array([item]).buffer));
      else {
        const bytes = type === 's' ? new TextEncoder().encode(item) : type === 'y' ? item : packItem(type, item);
        out.push(varint((number << 3) | 2), varint(bytes.length), bytes);
      }
    }
  }
  return join(out);
};

const EMPTY = { s: '', i: 0, b: false, f: 0 };
const MAX_FIELDS = 30_000; // room for a queue of thousands of songs

const tables = new Map();
const tableOf = (shape) => {
  if (!tables.has(shape)) {
    const entries = Object.entries(shape);
    tables.set(shape, {
      lists: entries.filter(([, [, kind]]) => Array.isArray(kind)).map(([name]) => name),
      blank: Object.fromEntries(entries.map(([name, [, kind]]) => [name, EMPTY[kind] ?? null])),
      fields: new Map(entries.map(([name, [number, kind]]) => [number, [name, kind]])),
    });
  }
  return tables.get(shape);
};

const unpack = (shape, bytes, budget = { left: MAX_FIELDS }) => {
  const { lists, blank, fields } = tableOf(shape);
  const out = { ...blank };
  for (const name of lists) out[name] = [];
  let at = 0;
  const number = () => {
    let value = 0n;
    for (let shift = 0n; at < bytes.length; shift += 7n) {
      if (shift > 63n) throw new RangeError('Number too long');
      const byte = bytes[at++];
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) break;
    }
    return Number(BigInt.asIntN(64, value));
  };
  while (at < bytes.length) {
    if (--budget.left < 0) throw new RangeError('Too many fields');
    const tag = number();
    const [name, kind] = fields.get(tag >>> 3) ?? [];
    const type = Array.isArray(kind) ? kind[0] : kind;
    let value;
    if ((tag & 7) === 0) value = type === 'b' ? Boolean(number()) : number();
    else if ((tag & 7) === 5) { value = new DataView(bytes.buffer, bytes.byteOffset + at, 4).getFloat32(0, true); at += 4; }
    else if ((tag & 7) === 1) at += 8;
    else if ((tag & 7) === 2) {
      const size = number();
      // A negative size would move backwards and read the same bytes forever.
      if (size < 0 || size > bytes.length - at) throw new RangeError('Bad field size');
      const part = bytes.subarray(at, at + size);
      at += size;
      value = type === 's' ? new TextDecoder().decode(part) : type && typeof type === 'object' ? unpack(type, part, budget) : part;
    } else break;
    // A value of the wrong kind, such as a fraction where a whole number belongs, is left out.
    if (!name || (tag & 7) !== (type === 'f' ? 5 : type === 'i' || type === 'b' ? 0 : 2)) continue;
    if (Array.isArray(kind)) out[name].push(value);
    else out[name] = value;
  }
  return out;
};

export const encode = (type, value = {}) => pack(ENVELOPE, { type, payload: pack(MESSAGES[type], value) });

const COVERS = /^https:\/\/([\w-]+\.)*(ytimg|ggpht|googleusercontent)\.com\//;
/** Covers from other people in a room load only from YouTube's image servers, so nobody can learn a listener's address. */
export const coverOf = (url) => (COVERS.test(url) ? url : '');

const MAX_UNPACKED = 1024 * 1024;
const gunzip = async (bytes) => {
  const parts = [];
  let size = 0;
  for await (const part of new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))) {
    size += part.length;
    if (size > MAX_UNPACKED) throw new RangeError('Message too big');
    parts.push(part);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
};

export const decode = async (data) => {
  const { type, payload, compressed } = unpack(ENVELOPE, new Uint8Array(data));
  if (!MESSAGES[type]) return [type, {}];
  const bytes = payload ?? new Uint8Array();
  return [type, unpack(MESSAGES[type], compressed ? await gunzip(bytes) : bytes)];
};
