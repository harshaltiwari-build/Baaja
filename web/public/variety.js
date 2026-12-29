// Keeps Home and "Surprise me" from bringing the same songs every day.
const HALF_HOUR = 1_800_000;
const WEEK = 604_800_000;

const place = (text) => {
  let n = 2166136261;
  for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619);
  n = Math.imul(n ^ (n >>> 15), 2246822507);
  n = Math.imul(n ^ (n >>> 13), 3266489909);
  return (n ^ (n >>> 16)) >>> 0;
};

/** Another order every half hour. Until then it stays, so coming back to Home shows what was there. */
export const mixed = (items, now = Date.now()) => {
  const turn = Math.floor(now / HALF_HOUR);
  return items.map((item) => [place(`${turn} ${item.id}`), item]).sort((a, b) => a[0] - b[0]).map(([, item]) => item);
};

export const playedLately = (plays, now = Date.now()) => plays.filter((p) => p[1] > now - WEEK).map((p) => p[0]);

/** One of [own] or, half of the time, of [fresh]. What is in [skip] only comes back when there is nothing else. */
export const pickSurprise = (own, fresh, skip, random = Math.random) => {
  const any = (list) => list[Math.floor(random() * list.length)];
  const once = [own, fresh].map((list) => [...new Map(list.map((s) => [s.id, s])).values()]);
  const left = once.map((list) => list.filter((s) => !skip.has(s.id))).filter((list) => list.length);
  return any(any(left.length ? left : once.filter((list) => list.length)) ?? []);
};
