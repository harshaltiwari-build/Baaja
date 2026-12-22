// The list of keyboard shortcuts. app.js listens for them.
import { h, openDialog } from './ui.js';

const KEYS = [['Space', 'Play or pause'], ['N', 'Next song'], ['P', 'Previous song'], ['←  →', 'Skip back or ahead'], ['Shift ↑  ↓', 'Volume'], ['M', 'Mute'], ['L', 'Like this song'], ['S', 'Shuffle'], ['R', 'Repeat'], ['Q', 'Queue'], ['T', 'Lyrics'], ['F', 'Full player'], ['I', 'Mini player'], ['/', 'Search'], ['?', 'This list']];

export const showShortcuts = () => { openDialog('Keyboard shortcuts', h('dl', { class: 'shortcuts' }, KEYS.map(([key, text]) => h('div', {}, h('dt', {}, h('kbd', {}, key)), h('dd', {}, text)))), h('p', { class: 'quiet' }, 'Right-click any song, playlist or album for more. Drag songs onto a playlist to add them.')); };
