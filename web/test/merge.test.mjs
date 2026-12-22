import assert from 'node:assert/strict';
import { test } from 'node:test';
import { merge, pack } from '../public/merge.js';

// A pretend device: its library, its marks, and a cloud it shares with others.
let clock = 1000;
const cloud = () => ({ held: null });
const device = (start = {}) => {
  const lib = { liked: new Map(), playlists: new Map(), ...start };
  let marks = null;
  const sync = (at, { lose = false } = {}) => {
    clock += 10;
    const mine = lib;
    const result = merge(mine, marks ?? {}, at.held ? JSON.parse(at.held) : {}, clock, !marks);
    marks = result.marks;
    if (result.upload && !lose) at.held = JSON.stringify(pack(mine, marks));
    return result;
  };
  return { lib, sync, get liked() { return [...lib.liked.keys()].sort().join(''); } };
};
const song = (id) => ({ id });
const likes = (...ids) => new Map(ids.map((id) => [id, song(id)]));

test('two devices end up with the same library, and then stop sending', () => {
  const at = cloud();
  const mac = device({ liked: likes('a', 'b') });
  const pc = device({ liked: likes('c') });
  mac.sync(at); pc.sync(at); mac.sync(at);
  assert.equal(mac.liked, 'abc');
  assert.equal(pc.liked, 'abc');
  assert.equal(mac.sync(at).upload, false);
  assert.equal(pc.sync(at).upload, false);
});

test('removing travels, but a new or emptied browser never removes anything', () => {
  const at = cloud();
  const mac = device({ liked: likes('a', 'b') });
  const pc = device();
  mac.sync(at); pc.sync(at);
  pc.lib.liked.delete('a');
  pc.sync(at); mac.sync(at);
  assert.equal(mac.liked, 'b');
  const fresh = device();
  fresh.sync(at); mac.sync(at);
  assert.equal(mac.liked + fresh.liked, 'bb');
  const had = device({ liked: likes('a') });
  had.sync(at);
  assert.equal(had.liked, 'ab');
  mac.lib.liked = null;
  mac.sync(at);
  assert.equal(mac.liked, 'ab');
});

test('liking again after removing elsewhere: the last action counts', () => {
  const at = cloud();
  const mac = device({ liked: likes('a') });
  const pc = device();
  mac.sync(at); pc.sync(at);
  mac.lib.liked.delete('a'); mac.sync(at); pc.sync(at);
  assert.equal(pc.liked, '');
  pc.lib.liked.set('a', song('a')); pc.sync(at); mac.sync(at);
  assert.equal(mac.liked, 'a');
});

test('a playlist changed on both sides keeps the songs of both', () => {
  const at = cloud();
  const list = (...ids) => ({ name: 'Mix', songs: ids.map(song) });
  const mac = device({ playlists: new Map([['p', list('a')]]) });
  const pc = device();
  mac.sync(at); pc.sync(at);
  mac.lib.playlists.set('p', list('a', 'm')); mac.sync(at);
  pc.lib.playlists.set('p', list('a', 'w')); pc.sync(at); mac.sync(at);
  assert.deepEqual(mac.lib.playlists.get('p').songs.map((s) => s.id), ['a', 'm', 'w']);
  assert.deepEqual(pc.lib.playlists.get('p'), mac.lib.playlists.get('p'));
});

test('an upload that is overwritten by another device comes back', () => {
  const at = cloud();
  const mac = device({ liked: likes('a') });
  const pc = device();
  mac.sync(at); pc.sync(at);
  const before = at.held;
  mac.lib.liked.set('m', song('m')); mac.sync(at);
  at.held = before; // the PC read the cloud before the Mac wrote, then wrote over it
  pc.lib.liked.set('w', song('w')); pc.sync(at);
  mac.sync(at); pc.sync(at);
  assert.equal(mac.liked, 'amw');
  assert.equal(pc.liked, 'amw');
});

test('many random changes on three devices always end the same everywhere', () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 60; round++) {
    const at = cloud();
    const all = [device(), device(), device()];
    for (let step = 0; step < 60; step++) {
      const one = all[random(3)];
      const id = 'abcdefgh'[random(8)];
      if (random(3) === 0) one.sync(at);
      else if (one.lib.liked.has(id)) one.lib.liked.delete(id);
      else one.lib.liked.set(id, { id, v: random(99) });
    }
    for (let i = 0; i < 3; i++) for (const d of all) d.sync(at);
    const [x, y, z] = all.map((d) => JSON.stringify([...d.lib.liked].sort()));
    assert.equal(x, y);
    assert.equal(y, z);
    assert.ok(all.every((d) => !d.sync(at).upload));
  }
});
