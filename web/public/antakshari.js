// Antakshari: each team sings a song that starts with the last letter of the one before. Same rules as the phone app.
import { api, player } from './player.js';
import { store } from './store.js';
import { refresh } from './nav.js';
import { button, chips, names, picture } from './kit.js';
import { confirm, h, icon, toast } from './ui.js';

const START = [...'DTMKJPSHBCRLNGY'];
const VOWELS = new Set('AEIOU');
const FOLD = { W: 'V', Z: 'J', Q: 'K', X: 'S' };
const HINDI = { K: 'कख', G: 'गघ', C: 'चछ', J: 'जझ', T: 'तटठथ', D: 'दडढध', N: 'नण', P: 'प', F: 'फ', B: 'बभ', M: 'म', Y: 'य', R: 'र', L: 'ल', V: 'व', S: 'सशष', H: 'ह', A: 'अआ', E: 'एऐ', I: 'इई', O: 'ओऔ', U: 'उऊ' };
const TO_LATIN = new Map(Object.entries(HINDI).flatMap(([latin, all]) => [...all].map((c) => [c, latin])));
const SEEDS = {
  A: ['Aaj', 'Aankhon', 'Ae Dil', 'Ajeeb'], B: ['Bekhayali', 'Baaton', 'Barso', 'Bole'], C: ['Channa', 'Chaiyya', 'Chal', 'Chand'], D: ['Dil', 'Dekha', 'Duniya', 'Dhoom'],
  E: ['Ek', 'Ek Ladki', 'Ehsaan'], F: ['Fitoor', 'Falak'], G: ['Gerua', 'Galliyan', 'Ghoomar', 'Gulabi'], H: ['Hum', 'Hawayein', 'Humdard', 'Hai'], I: ['Ishq', 'Ik', 'Ilahi', 'Itni'],
  J: ['Jab', 'Jaane', 'Janam', 'Zara'], K: ['Kabhi', 'Kesariya', 'Kya', 'Khairiyat'], L: ['Lag Ja', 'Lambiyaan', 'Laila', 'Lo'], M: ['Mere', 'Main', 'Mann', 'Mast'], N: ['Naina', 'Nashe', 'Na', 'Nadaan'],
  O: ['O Saathi', 'Om', 'O Re', 'Oh'], P: ['Pehla', 'Pyaar', 'Pal', 'Phir'], R: ['Raabta', 'Rang', 'Rab', 'Roop'], S: ['Saiyaara', 'Sajni', 'Sun', 'Saawan'], T: ['Tum', 'Tere', 'Tujhe', 'Tu'],
  U: ['Udd', 'Uff', 'Ude'], V: ['Vaaste', 'Vande', 'Wafa'], Y: ['Yeh', 'Yaad', 'Yaariyan'],
};

const letters = (title) =>
  [...title.replace(/\(.*?\)|\[.*?\]/g, ' ').split(/ - | \| | – | — /)[0].replace(/\s(feat|ft)\.?\s.*$/i, ' ')]
    .map((c) => (/[a-z]/i.test(c) ? FOLD[c.toUpperCase()] ?? c.toUpperCase() : TO_LATIN.get(c))).filter(Boolean);
export const firstLetter = (title) => letters(title)[0];
export const nextLetter = (title) => { const all = letters(title); return all.findLast((c) => !VOWELS.has(c)) ?? all.at(-1); };

const setup = { teams: ['Team 1', 'Team 2'], seconds: 30 };
let game = null;
let clockId = null;

const start = () => {
  game = { teams: setup.teams.map((name, i) => ({ name: name.trim() || `Team ${i + 1}`, score: 0 })), turn: 0, letter: START[Math.floor(Math.random() * START.length)], used: new Set(), over: false };
  beginTurn();
};
const team = () => game.teams[game.turn % game.teams.length];

const beginTurn = () => {
  game.until = setup.seconds ? Date.now() + setup.seconds * 1000 : null;
  refresh();
};

const sang = (song) => {
  if (game.used.has(song.id) || firstLetter(song.title) !== game.letter) return;
  game.used.add(song.id);
  const singer = team();
  singer.score++;
  game.letter = nextLetter(song.title) ?? game.letter;
  game.turn++;
  toast(`+1 for ${singer.name}. Next letter: ${game.letter}`);
  // Songs usually reach their hook about a minute in.
  player.play([song], 0, { shuffle: false, from: 'Antakshari', start: (song.duration ?? 0) > 120 ? 55 : 0 });
  beginTurn();
};

const pass = (why) => {
  game.turn++;
  toast(`${why} ${team().name} gets the letter ${game.letter}`);
  beginTurn();
};

const setupPage = () => [
  h('h1', {}, 'Antakshari'),
  h('p', { class: 'lead' }, 'The song game. Each team sings a song that starts with the letter on screen, and its last letter goes to the next team.'),
  h('section', {}, h('h2', {}, 'Teams'), h('div', { class: 'teams' }, setup.teams.map((name, i) => h('input', { type: 'text', maxlength: 24, value: name, 'aria-label': `Team ${i + 1} name`, oninput: (e) => { setup.teams[i] = e.target.value; } }))),
    h('div', { class: 'tools' },
      setup.teams.length < 6 && button('Add a team', () => { setup.teams.push(`Team ${setup.teams.length + 1}`); refresh(); }, { glyph: 'plus', kind: 'small' }),
      setup.teams.length > 2 && button('Remove one', () => { setup.teams.pop(); refresh(); }, { kind: 'small' }))),
  h('section', {}, h('h2', {}, 'Time for each turn'), chips([[15, '15 s'], [30, '30 s'], [60, '60 s'], [0, 'No timer']], setup.seconds, (s) => { setup.seconds = s; refresh(); }, 'Time for each turn')),
  button('Start the game', start, { kind: 'primary large', glyph: 'play' }),
];

const endPage = () => {
  const best = Math.max(...game.teams.map((t) => t.score));
  const winners = game.teams.filter((t) => t.score === best);
  return [
    h('div', { class: 'winner' }, h('h1', {}, winners.length > 1 ? 'It’s a draw!' : `${winners[0].name} wins!`), h('p', { class: 'lead' }, `${game.used.size} ${game.used.size === 1 ? 'song' : 'songs'} sung`)),
    scores(),
    h('div', { class: 'tools' }, button('Play again', start, { kind: 'primary', glyph: 'play' }), button('New teams', () => { game = null; refresh(); })),
  ];
};

const scores = () => h('ul', { class: 'scores' }, game.teams.map((t) => h('li', { class: !game.over && t === team() ? 'on' : '' }, h('b', {}, String(t.score)), t.name)));

export const antakshariPage = () => {
  clearInterval(clockId);
  if (!game) return setupPage();
  if (game.over) return endPage();
  const { letter } = game;
  const results = h('div', { class: 'answers' }, h('p', { class: 'quiet' }, 'Finding songs…'));
  const show = (songs, title) => results.replaceChildren(h('h2', {}, title), ...(songs.length
    ? songs.map((song) => {
      const used = game.used.has(song.id);
      const right = firstLetter(song.title) === letter;
      return h('button', { type: 'button', disabled: used || !right, onclick: () => sang(song) }, picture(song), h('span', { class: 'words' }, h('b', {}, song.title), h('span', {}, names(song))), h('span', { class: 'tag' }, used ? 'Already sung' : right ? 'Tap to score' : `Starts with ${firstLetter(song.title) ?? '?'}`));
    })
    : [h('p', { class: 'quiet' }, 'No songs found for this letter. Search for the one you sang, or pass.')]));
  const search = (q) => api('search', { q, filter: 'songs' }).then((r) => r.sections[0]?.items.filter((s) => s.type === 'song') ?? []).catch(() => []);
  const turn = game.turn;
  const suggest = () => Promise.all((SEEDS[letter] ?? [letter]).map((seed) => search(`${seed} ${store.settings.language}`))).then((lists) => {
    if (game?.turn !== turn) return;
    const seen = new Set();
    show(lists.flat().filter((s) => firstLetter(s.title) === letter && !seen.has(s.id) && seen.add(s.id)).slice(0, 20), `Songs that start with ${letter}`);
  });
  suggest();

  let typing;
  const box = h('input', { type: 'search', placeholder: 'Find the song you sang', 'aria-label': 'Find the song you sang', oninput: () => {
    clearTimeout(typing);
    typing = setTimeout(async () => {
      const q = box.value.trim();
      if (!q) return suggest();
      const songs = await search(q);
      if (game?.turn === turn && box.value.trim() === q) show(songs.slice(0, 12), 'Results');
    }, 300);
  } });
  const time = h('span', { class: 'time' });
  if (game.until) {
    const tick = () => {
      if (!time.isConnected && location.pathname !== '/antakshari') return clearInterval(clockId);
      const left = Math.ceil((game.until - Date.now()) / 1000);
      time.textContent = `${Math.max(0, left)} s`;
      time.classList.toggle('low', left <= 5);
      if (left <= 0) { clearInterval(clockId); pass('Time’s up!'); }
    };
    clockId = setInterval(tick, 250);
    tick();
  }
  return [
    scores(),
    h('div', { class: 'letter' }, h('p', {}, h('b', {}, team().name), ', your turn. Sing a song that starts with'), h('strong', {}, letter, h('small', {}, HINDI[letter]?.[0] ?? '')), time),
    h('div', { class: 'filterbar' }, box, button('Pass', () => pass('Passed.'), { glyph: 'next' }), button('End game', async () => { if (await confirm('End the game?', 'The team with the most points wins.', 'End game')) { game.over = true; refresh(); } })),
    results,
  ];
};
