// "What's this song?": listens for a few seconds and looks the sound up.
import { api, player } from './player.js';
import { store } from './store.js';
import { fingerprint } from './shazam.js';
import { go, refresh } from './nav.js';
import { button, empty, radio } from './kit.js';
import { h, icon, toast } from './ui.js';

const SECONDS = 10;
let busy = null;

const record = async (onLevel, signal) => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  const audio = new AudioContext();
  try {
    const recorder = new MediaRecorder(stream);
    const parts = [];
    recorder.ondataavailable = (e) => parts.push(e.data);
    const meter = audio.createAnalyser();
    audio.createMediaStreamSource(stream).connect(meter);
    const wave = new Uint8Array(meter.fftSize);
    const beat = setInterval(() => { meter.getByteTimeDomainData(wave); onLevel(Math.max(...wave.map((v) => Math.abs(v - 128))) / 128); }, 60);
    recorder.start();
    await new Promise((resolve) => { const t = setTimeout(resolve, SECONDS * 1000); signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }); });
    clearInterval(beat);
    await new Promise((resolve) => { recorder.onstop = resolve; recorder.stop(); });
    signal.throwIfAborted();
    const sound = await audio.decodeAudioData(await new Blob(parts).arrayBuffer());
    const offline = new OfflineAudioContext(1, Math.floor(sound.duration * 16_000), 16_000);
    const source = offline.createBufferSource();
    source.buffer = sound;
    source.connect(offline.destination);
    source.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    stream.getTracks().forEach((t) => t.stop());
    audio.close();
  }
};

const identify = async (samples) => {
  const signature = fingerprint(Int16Array.from(samples, (v) => Math.max(-1, Math.min(1, v)) * 32_767));
  const response = await fetch('/api/recognize', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ signature, ms: Math.min(20_000, Math.round(samples.length / 16)) }) });
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body.match;
};

export const listenPage = () => {
  const result = h('div', { class: 'heard', role: 'status' });
  const dot = h('button', { type: 'button', class: 'listen', 'aria-label': 'Listen now', onclick: () => (busy ? busy.abort() : run()) }, icon('mic'));
  const label = h('p', { class: 'lead' }, 'Play the song near your device, then press the button.');
  const run = async () => {
    busy = new AbortController();
    result.replaceChildren();
    const wasPlaying = player.playing;
    if (wasPlaying) player.toggle(false);
    dot.classList.add('on');
    try {
      label.textContent = 'Listening… it takes about ten seconds.';
      const samples = await record((level) => dot.style.setProperty('--level', String(level)), busy.signal);
      label.textContent = 'Looking it up…';
      const match = await identify(samples);
      if (!match) label.textContent = 'No match. Try again closer to the sound.';
      else {
        label.textContent = 'Found it.';
        const song = (await api('search', { q: `${match.title} ${match.artist}`.slice(0, 120), filter: 'songs', typed: 1 }).catch(() => null))?.sections[0]?.items.find((s) => s.type === 'song');
        store.put('heard', [{ ...match, song: song ?? null, at: Date.now() }, ...store.heard].slice(0, 100));
        result.replaceChildren(h('img', { src: match.thumb ?? song?.thumb ?? '/icons/icon-192.png', alt: '', referrerpolicy: 'no-referrer' }), h('h2', {}, match.title), h('p', {}, match.artist),
          h('div', { class: 'tools' }, song && button('Play', () => radio(song), { kind: 'primary', glyph: 'play' }), song && button('Like', () => { if (!store.isLiked(song.id)) store.toggleLike(song); toast('Added to liked songs'); }, { glyph: 'heart' })));
      }
    } catch (error) {
      label.textContent = error.name === 'AbortError' ? 'Stopped.' : error.name === 'NotAllowedError' ? 'Baaja needs the microphone for this. Allow it in your browser and try again.' : error.name === 'NotFoundError' ? 'No microphone found on this device.' : error.message || 'That didn’t work. Try again.';
      if (wasPlaying) player.toggle(true);
    }
    dot.classList.remove('on');
    busy = null;
  };
  return [h('div', { class: 'listening' }, h('h1', {}, 'What’s this song?'), dot, label, result, h('a', { class: 'more', href: '/recognized' }, 'Songs you identified'), h('p', { class: 'quiet' }, 'The recording stays on your device. Only a sound fingerprint is sent to Shazam.'))];
};

export const heardPage = () => [
  h('div', { class: 'head' }, h('h1', {}, 'Identified songs'), store.heard.length > 0 && button('Clear', () => { store.put('heard', []); refresh(); }, { kind: 'small', glyph: 'trash' })),
  store.heard.length
    ? h('ul', { class: 'guests' }, store.heard.map((s) => h('li', {}, h('span', { class: 'art' }, s.thumb && h('img', { src: s.thumb, alt: '', referrerpolicy: 'no-referrer' })), h('span', { class: 'words' }, h('b', {}, s.title), h('span', {}, `${s.artist} • ${new Date(s.at).toLocaleDateString()}`)), s.song && button('Play', () => radio(s.song), { kind: 'small', glyph: 'play' }))))
    : empty('Nothing here yet', 'Songs Baaja recognizes for you are kept here.', button('Identify a song', () => go('/listen'), { kind: 'primary', glyph: 'mic' })),
];
