import assert from 'node:assert/strict';
import { test } from 'node:test';

const kept = new Map();
globalThis.localStorage ??= { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)) };
globalThis.window = globalThis;
globalThis.location ??= { origin: 'http://localhost' };
globalThis.addEventListener ??= () => {};
const page = Object.assign(new EventTarget(), { hidden: false, createElement: () => ({}), head: { append() {} } });
globalThis.document = page;

let state = 5;
let events;
let plays = 0;
const say = (now) => { state = now; events.onStateChange({ data: now }); };
const yt = {
  getIframe: () => ({}), setVolume() {}, isMuted: () => false, getCurrentTime: () => 42, getDuration: () => 200, getPlayerState: () => state,
  getPlaybackRate: () => 1, setPlaybackRate() {}, getVideoData: () => null, seekTo() {}, cueVideoById() {},
  loadVideoById: () => say(1), playVideo: () => { plays++; say(1); }, pauseVideo: () => say(2),
};
globalThis.YT = { Player: class { constructor(_, options) { events = options.events; setTimeout(events.onReady); return yt; } } };
globalThis.fetch = async () => Response.json({ sections: [], items: [] });
const every = globalThis.setInterval;
globalThis.setInterval = (...args) => every(...args).unref(); // the player's clock never stops
const { player } = await import('../public/player.js');
const { store } = await import('../public/store.js');
store.set({ form: 'listed', similar: false });
player.start();
globalThis.onYouTubeIframeAPIReady();

const realNow = Date.now;
let ahead = 0;
Date.now = () => realNow() + ahead;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const look = (hidden) => { page.hidden = hidden; page.dispatchEvent(new Event('visibilitychange')); };
const begin = async () => {
  page.hidden = false;
  await wait(2100); // nothing left over from the test before
  player.play([{ type: 'song', id: 'aaaaaaaaaaa', title: 'A', artists: [], duration: 200 }]);
  await wait(30);
  assert.equal(player.playing, true);
  plays = 0;
};

test('music the phone paused carries on when the listener is back', async () => {
  await begin();
  look(true);
  say(2);
  assert.equal(player.playing, false);
  assert.equal(player.away, true); // so an update doesn't reload the page now
  ahead += 60_000;
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing, player.away], [1, true, false]);
});

test('also when the pause comes just before the page is hidden, or is heard of only afterwards', async () => {
  await begin();
  say(2);
  look(true);
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing], [1, true]);

  await begin();
  look(true);
  ahead += 60_000; // asleep
  look(false);
  await wait(400);
  assert.equal(plays, 0);
  say(2);
  assert.deepEqual([plays, player.playing], [1, true]);
});

test('a pause by the listener stays a pause', async () => {
  await begin();
  player.toggle(false);
  look(true);
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing], [0, false]);

  await begin();
  look(true);
  player.toggle(false); // media keys
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing], [0, false]);

  await begin();
  look(true);
  ahead += 5000;
  await wait(300); // the page is awake, so its clock went on
  say(2); // a headphone button that went to YouTube
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing], [0, false]);
});

test('after a long time away the music waits', async () => {
  await begin();
  look(true);
  say(2);
  ahead += 660_000;
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing, player.away], [0, false, false]);
});

test('music that never stopped is left alone', async () => {
  await begin();
  look(true);
  ahead += 60_000;
  look(false);
  await wait(400);
  assert.deepEqual([plays, player.playing], [0, true]);
});
