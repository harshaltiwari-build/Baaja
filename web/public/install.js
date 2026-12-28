// Installing the site as an app. Chrome and Edge hand over their own install question; Safari only has steps to follow.
import { go, refresh } from './nav.js';
import { store } from './store.js';
import { h, toast } from './ui.js';

let question = null;

const ICONS = [['original', 'Original'], ['ink', 'Ink'], ['light', 'Light'], ['sunset', 'Sunset'], ['ocean', 'Ocean']];
export const iconPath = (name = store.settings.appIcon) => `/icons/${name === 'original' || !ICONS.some(([id]) => id === name) ? '' : `${name}/`}icon-192.png`;

/** The app's icons to choose from, the same five as in the Android app. */
export const iconPicker = () => h('div', { class: 'icons', role: 'radiogroup', 'aria-label': 'App icon' }, ICONS.map(([id, label]) => h('label', {},
  h('input', { type: 'radio', name: 'app-icon', value: id, checked: store.settings.appIcon === id, onchange: () => {
    store.set({ appIcon: id });
    dispatchEvent(new Event('baaja-theme'));
    for (const shown of document.querySelectorAll('[data-app-icon]')) shown.src = iconPath();
  } }), h('img', { src: iconPath(id), alt: '', width: 72, height: 72 }), label)));

export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const canAsk = () => Boolean(question);

/** Asks right away where the browser can, or else shows the steps. */
export const install = async () => {
  if (!question) return go('/install');
  const asked = question;
  question = null; // a browser lets one question be asked once
  const outcome = await asked.prompt().then((answer) => answer?.outcome ?? 'accepted', () => 'failed');
  if (outcome === 'accepted') return refresh();
  if (location.pathname === '/install') refresh();
  else go('/install');
  toast(outcome === 'failed' ? 'Your browser didn’t open its install question. Follow the steps here.' : 'Not installed. You can still do it with the steps here.');
};

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  question = e;
  if (location.pathname === '/install') refresh();
});
addEventListener('appinstalled', () => { question = null; });
