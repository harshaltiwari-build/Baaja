import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decode, encode } from '../public/proto.js';
import { createRooms } from '../rooms.mjs';

const TRACK = { id: 'BddP6PYo2gs', title: 'Kesariya', artist: 'Arijit Singh', album: 'Brahmastra', duration: 268000, thumbnail: 'https://i.ytimg.com/vi/BddP6PYo2gs/mqdefault.jpg', suggestedBy: '' };

const setup = () => {
  const clock = { now: 1_000_000 };
  const { rooms, receive, lost } = createRooms({ now: () => clock.now });
  const client = () => {
    const inbox = [];
    const c = { inbox, person: { send: (bytes) => inbox.push(bytes) } };
    c.say = (type, value) => { c.person = receive(c.person, type, value); };
    c.all = () => Promise.all(inbox.map(decode));
    c.last = async (type) => (await c.all()).findLast(([t]) => t === type)?.[1];
    c.drop = () => lost(c.person);
    return c;
  };
  return { clock, rooms, client };
};
const action = (value) => ({ action: '', trackId: '', position: 0, trackInfo: null, insertNext: false, queue: [], queueTitle: '', volume: 0, serverTime: 0, revision: 0, capturedAt: 0, ...value });
const join = async (host, guest) => {
  host.say('create_room', { username: 'Asha' });
  const { roomCode } = await host.last('room_created');
  guest.say('join_room', { roomCode: roomCode.toLowerCase(), username: 'Ravi' });
  host.say('approve_join', { userId: (await host.last('join_request')).userId });
  return roomCode;
};

test('messages survive a round trip, packed or not', async () => {
  const [type, value] = await decode(encode('sync_playback', action({ action: 'play', position: 1234, trackInfo: TRACK, queue: [TRACK, TRACK], volume: 0.5, serverTime: 1797935837599 })));
  assert.equal(type, 'sync_playback');
  assert.deepEqual(value, action({ action: 'play', position: 1234, trackInfo: TRACK, queue: [TRACK, TRACK], volume: 0.5, serverTime: 1797935837599 }));
});

test('endless numbers and broken bytes are refused', async () => {
  await assert.rejects(decode(new Uint8Array(5000).fill(0xff)));
});

test('a guest joins, waits for the song, and hears the right moment', async () => {
  const { clock, client } = setup();
  const [host, guest] = [client(), client()];
  await join(host, guest);
  assert.equal((await guest.last('join_approved')).state.users.length, 2);
  host.say('playback_action', action({ action: 'change_track', trackInfo: TRACK, queue: [TRACK] }));
  assert.equal((await guest.last('sync_playback')).trackInfo.title, 'Kesariya');
  assert.equal(await guest.last('buffer_complete'), undefined);
  guest.say('buffer_ready', { trackId: TRACK.id });
  assert.equal((await guest.last('buffer_complete')).trackId, TRACK.id);
  host.say('playback_action', action({ action: 'play', trackId: TRACK.id, position: 30_000, capturedAt: clock.now - 200 }));
  assert.equal((await guest.last('sync_playback')).position, 30_200);
  clock.now += 5000;
  guest.say('request_sync', {});
  assert.equal((await guest.last('sync_state')).position, 35_200);
});

test('only the host controls the room', async () => {
  const { client } = setup();
  const [host, guest] = [client(), client()];
  await join(host, guest);
  guest.say('playback_action', action({ action: 'change_track', trackInfo: TRACK }));
  assert.equal((await guest.last('error')).code, 'not_host');
  assert.equal(await host.last('sync_playback'), undefined);
  guest.say('suggest_track', { trackInfo: TRACK });
  const idea = await host.last('suggestion_received');
  assert.equal(idea.trackInfo.suggestedBy, 'Ravi');
  host.say('approve_suggestion', { suggestionId: idea.suggestionId });
  assert.equal((await guest.last('suggestion_approved')).trackInfo.id, TRACK.id);
});

test('someone waiting at the door hears and controls nothing', async () => {
  const { client } = setup();
  const [host, stranger] = [client(), client()];
  host.say('create_room', { username: 'Asha' });
  stranger.say('join_room', { roomCode: (await host.last('room_created')).roomCode, username: 'X' });
  host.say('playback_action', action({ action: 'change_track', trackInfo: TRACK }));
  stranger.say('request_sync', {});
  assert.equal(stranger.inbox.length, 0);
});

test('a dropped guest gets their seat back, and a leaving host hands over', async () => {
  const { rooms, client } = setup();
  const [host, guest, again] = [client(), client(), client()];
  const code = await join(host, guest);
  const { sessionToken, userId } = await guest.last('join_approved');
  guest.drop();
  again.say('reconnect', { sessionToken });
  assert.equal((await again.last('reconnected')).userId, userId);
  host.say('leave_room', {});
  assert.equal((await again.last('host_changed')).newHostId, userId);
  again.say('leave_room', {});
  assert.equal(rooms.has(code), false);
});

test('malformed and overstuffed messages are refused', async () => {
  const negative = [122, 245, 255, 255, 255, 255, 255, 255, 255, 255, 1];
  await assert.rejects(decode(Uint8Array.from(negative)), RangeError);
  await assert.rejects(decode(Uint8Array.from([10, 50, 1])), RangeError);
  await assert.rejects(decode(encode('playback_action', action({ queue: Array(31_000).fill({}) }))), RangeError);
  const [, { queue }] = await decode(encode('playback_action', action({ queue: Array(500).fill(TRACK) })));
  assert.equal(queue.length, 500);
});

test('a position that is no number cannot keep a room open or break it', async () => {
  const { rooms, client } = setup();
  const [host, again] = [client(), client()];
  host.say('create_room', { username: 'Asha' });
  const { sessionToken, roomCode } = await host.last('room_created');
  for (const position of [NaN, Infinity]) host.say('playback_action', action({ action: 'seek', position }));
  assert.equal(rooms.get(roomCode).position, 0);
  again.say('reconnect', { sessionToken });
  assert.equal((await again.last('reconnected')).state.position, 0);
  // The same trick on the wire: a fraction in the place of a whole number.
  const [, sent] = await decode(Uint8Array.from([10, 15, ...new TextEncoder().encode('playback_action'), 18, 5, 29, 0, 0, 192, 127]));
  assert.equal(sent.position, 0);
});

test('one address opens and knocks on a limited number of rooms', async () => {
  const { client } = setup();
  const from = (address) => { const c = client(); c.person.from = address; return c; };
  const hosts = Array.from({ length: 21 }, () => from('1.1.1.1'));
  for (const h of hosts) h.say('create_room', { username: 'A' });
  assert.ok(await hosts[19].last('room_created'));
  assert.equal((await hosts[20].last('error')).code, 'server_full');
  const other = from('2.2.2.2');
  other.say('create_room', { username: 'B' });
  const { roomCode } = await other.last('room_created');
  const knocking = Array.from({ length: 6 }, () => from('3.3.3.3'));
  for (const k of knocking) k.say('join_room', { roomCode, username: 'K' });
  assert.equal((await other.all()).filter(([type]) => type === 'join_request').length, 5);
  assert.equal((await knocking[5].last('error')).code, 'room_full');
});

test('covers come only from YouTube, and asking for the state again and again is ignored', async () => {
  const { client, clock } = setup();
  const [host, guest] = [client(), client()];
  await join(host, guest);
  host.say('playback_action', action({ action: 'change_track', trackInfo: { ...TRACK, thumbnail: 'https://i.ytimg.com.evil.test/a.jpg' } }));
  assert.equal((await guest.last('sync_playback')).trackInfo.thumbnail, '');
  for (let i = 0; i < 5; i++) guest.say('request_sync', {});
  clock.now += 300;
  guest.say('request_sync', {});
  assert.equal((await guest.all()).filter(([type]) => type === 'sync_state').length, 2);
});

test('a full queue with long names still reaches everyone', async () => {
  const { client } = setup();
  const [host, guest] = [client(), client()];
  await join(host, guest);
  const long = { ...TRACK, title: 'क'.repeat(200), artist: 'क'.repeat(200), album: 'क'.repeat(200) };
  host.say('playback_action', action({ action: 'sync_queue', queue: Array(200).fill(long) }));
  assert.equal((await guest.last('sync_playback')).queue.length, 200);
});
