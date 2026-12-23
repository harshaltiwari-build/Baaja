// Installing the site as an app. Chrome and Edge hand over their own install question; Safari only has steps to follow.
import { go, refresh } from './nav.js';

let question = null;

export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const canAsk = () => Boolean(question);

/** Asks right away where the browser can, or else shows the steps. */
export const install = async () => {
  if (!question) return go('/install');
  const asked = question;
  question = null;
  await asked.prompt();
  refresh();
};

addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  question = e;
  if (location.pathname === '/install') refresh();
});
addEventListener('appinstalled', () => { question = null; });
