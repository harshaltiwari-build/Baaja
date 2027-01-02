// Sends what the person likes and changes here to their YouTube account, as the app does. Each change waits in this
// browser until YouTube has it, so nothing is lost without a connection.
import { allows, rate, renamePlaylist, setInPlaylist } from './google.js';
import { onEdit, store } from './store.js';

const QUEUE = 'baaja.send';
const SENT = 'baaja.sent';
const KEEP = 30 * 864e5;
const MOST_A_DAY = 100; // a change costs 50 of the 10,000 points Google gives this site a day, for everyone together
const WAIT = 1_800_000; // after YouTube was not able to take a change

const load = (key, empty) => { try { return JSON.parse(localStorage.getItem(key)) ?? empty; } catch { return empty; } };
const keep = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* full: the change stays in Baaja only */ } };
const mine = () => load(QUEUE, []).filter((c) => c.owner === store.account?.id);
export const waiting = () => mine().length;

/** Only the last change of the same thing matters. */
onEdit((edit) => {
  if (!store.account?.id) return;
  const now = Date.now();
  const key = [edit.kind, edit.list, edit.id].join(' ');
  keep(QUEUE, [...load(QUEUE, []).filter((c) => (c.key !== key || c.owner !== store.account.id) && now - c.at < KEEP), { ...edit, key, owner: store.account.id, at: now, stamp: crypto.randomUUID() }]);
});

const act = {
  like: ({ id, on }) => rate(id, on),
  song: ({ list, id, on }) => setInPlaylist(list, id, on),
  name: ({ list, name }) => renamePlaylist(list, name),
};

let rest = 0;
/** Sends what is waiting. Throws when YouTube can't take it now; it is tried again later. */
export const send = async () => {
  if (!allows('youtube') || Date.now() < rest) return;
  const day = new Date(Date.now()).toDateString();
  for (let next; (next = mine()[0]);) {
    const sent = load(SENT, {});
    const count = sent.day === day ? sent.count : 0;
    if (count >= MOST_A_DAY) return;
    try {
      await act[next.kind]?.(next);
    } catch (error) {
      // What YouTube will never take, like a deleted video, must not hold up the rest.
      if (!error.never) { rest = Date.now() + WAIT; throw error; }
    }
    keep(SENT, { day, count: count + 1 });
    keep(QUEUE, load(QUEUE, []).filter((c) => c.stamp !== next.stamp));
    if (mine()[0]?.stamp === next.stamp) return; // storage is full
  }
};
