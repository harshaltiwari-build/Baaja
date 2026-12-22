// Sleep timer and alarms. Both need the page to stay open.
import { player } from './player.js';
import { store } from './store.js';
import { clock, h, icon, openDialog, toast } from './ui.js';

const FADE = 20; // seconds
let endsAt = null;
let changed = () => {};
export const onSleepChange = (listener) => { changed = listener; };
export const sleeping = () => (player.stopAfterSong ? 'song' : endsAt && Math.max(0, (endsAt - Date.now()) / 1000));

const setSleep = (minutes) => {
  player.dim(1);
  player.stopAfterSong = minutes === 'song';
  endsAt = Number(minutes) ? Date.now() + minutes * 60_000 : null;
  toast(minutes === 'song' ? 'Music stops after this song' : minutes ? `Music stops in ${minutes} minutes` : 'Sleep timer is off');
  changed();
};

export const sleepDialog = () => {
  const now = sleeping();
  const close = openDialog('Sleep timer',
    now !== null && now !== false && h('p', { class: 'quiet' }, now === 'song' ? 'Stops when this song ends.' : `Stops in ${clock(now)}.`),
    h('div', { class: 'choices' },
      [[15, '15 minutes'], [30, '30 minutes'], [45, '45 minutes'], [60, '1 hour'], [120, '2 hours'], ['song', 'At the end of this song'], (now || now === 0) && [0, 'Turn off']].filter(Boolean).map(([value, label]) =>
        h('button', { type: 'button', onclick: () => { setSleep(value); close(); } }, icon(value ? 'moon' : 'close'), label))));
};

const ring = (alarm) => {
  const songs = store.playlist(alarm.playlist)?.songs ?? store.liked;
  if (!songs.length) return toast('Your alarm rang, but its playlist is empty');
  player.play(songs, alarm.random ? -1 : 0, { shuffle: alarm.random, from: 'Alarm' });
  const close = openDialog('Your alarm', h('p', { class: 'quiet' }, `It’s ${alarm.time}. Playing ${store.playlist(alarm.playlist)?.name ?? 'your liked songs'}.`),
    h('div', { class: 'tools' },
      h('button', { type: 'button', class: 'pill primary', onclick: () => close() }, 'Keep playing'),
      h('button', { type: 'button', class: 'pill', onclick: () => { player.toggle(false); close(); } }, 'Stop')));
};

let minuteDone = null;
setInterval(() => {
  if (endsAt) {
    const left = (endsAt - Date.now()) / 1000;
    if (left <= 0) {
      endsAt = null;
      player.toggle(false);
      setTimeout(() => player.dim(1), 1000);
      changed();
    } else if (store.settings.fade && left < FADE) player.dim(left / FADE);
    else changed();
  }
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  if (time === minuteDone) return;
  minuteDone = time;
  const today = `${now.toDateString()} ${time}`;
  const due = store.alarms.find((a) => a.on && a.rang !== today && a.time === time && (!a.days.length || a.days.includes(now.getDay())));
  if (!due) return;
  // Remembered, so reloading the page within the minute doesn't ring twice.
  store.put('alarms', store.alarms.map((a) => (a.id === due.id ? { ...a, rang: today } : a)));
  ring(due);
}, 1000);
