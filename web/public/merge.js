// How two copies of a library become one. Every item remembers when it last changed, and removing one leaves a mark, so
// "missing" never means "deleted" and a copy that was overwritten by another device heals on its next sync.
//
// marks: what this browser knew after its last sync, { list: { id: [time, fingerprint] } }, 0 for a removed item
// cloud: the same with the items themselves, { list: { id: [time, item] } }, just [time] for a removed item

const FORGET = 90 * 864e5; // how long a removal is remembered

const fingerprint = (value) => {
  const text = JSON.stringify(value) ?? '';
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`;
};

/** Both sides changed the same playlist: keep the songs of both. Null for anything else, where the newer one wins. */
const combine = (theirs, ours) => {
  if (Array.isArray(theirs) && Array.isArray(ours)) return [...new Set([...theirs, ...ours])];
  if (!Array.isArray(theirs?.songs) || !Array.isArray(ours?.songs)) return null;
  const have = new Set(theirs.songs.map((s) => s.id));
  return { ...theirs, songs: [...theirs.songs, ...ours.songs.filter((s) => !have.has(s.id))] };
};

/**
 * [mine]: { list: Map(id → item) }, changed in place to the merged library. A list that is null could not be read, so
 * nothing in it counts as removed. [cloud] null means it holds nothing new. [first]: this browser never synced before,
 * so what is already in the cloud wins and nothing here is removed.
 * Returns the new marks, the lists that changed here, and whether the cloud needs the result.
 */
export const merge = (mine, marks, cloud, now, first) => {
  const next = {};
  const changed = new Set();
  let upload = false;
  for (const list of Object.keys(mine)) {
    const lost = mine[list] === null;
    const items = mine[list] ??= new Map();
    const known = lost ? {} : marks[list] ?? {};
    const theirs = cloud?.[list] ?? {};
    const mark = {};
    const edited = new Set();
    for (const [id, item] of items) {
      const print = fingerprint(item);
      const old = known[id];
      if (old?.[1] === print) mark[id] = old;
      else {
        mark[id] = [first && theirs[id] ? 0 : Math.max(now, (old?.[0] ?? 0) + 1), print];
        edited.add(id);
      }
    }
    for (const [id, old] of Object.entries(known)) {
      if (mark[id]) continue;
      mark[id] = old[1] === 0 ? old : [Math.max(now, old[0] + 1), 0];
      if (old[1] !== 0) edited.add(id);
    }
    if (edited.size) upload = true;
    for (const [id, [time, item]] of Object.entries(theirs)) {
      const ours = mark[id];
      const clash = item !== undefined && edited.has(id) && items.has(id) && time > (known[id]?.[0] ?? 0);
      const mixed = clash ? combine(item, items.get(id)) : null;
      if (ours && ours[0] >= time && !mixed) continue;
      if (item === undefined) {
        if (first && items.has(id)) { mark[id] = [Math.max(now, time + 1), ours[1]]; continue; }
        mark[id] = [time, 0];
        if (items.delete(id)) changed.add(list);
        continue;
      }
      const both = mixed ?? item;
      const print = fingerprint(both);
      const same = print === fingerprint(item);
      mark[id] = [same ? time : Math.max(now, time + 1), print];
      if (ours?.[1] !== print) { items.set(id, both); changed.add(list); }
    }
    for (const [id, [time, print]] of Object.entries(mark)) if (print === 0 && time < now - FORGET) delete mark[id];
    if (cloud) for (const [id, [time]] of Object.entries(mark)) if (theirs[id]?.[0] !== time) upload = true;
    next[list] = mark;
  }
  return { marks: next, changed, upload };
};

/** What goes to the cloud. */
export const pack = (mine, marks) => Object.fromEntries(Object.entries(marks).map(([list, mark]) =>
  [list, Object.fromEntries(Object.entries(mark).map(([id, [time, print]]) => [id, print === 0 ? [time] : [time, mine[list].get(id)]]))]));
