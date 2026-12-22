// Pictures to share: a few lines of lyrics, or a recap of what you played.
import { h, openDialog, saveFile, toast, whenClosed } from './ui.js';

const INK = '#17151f';
const FONT = '"Space Grotesk", sans-serif';

const loadCover = (url) =>
  new Promise((resolve) => {
    if (!url) return resolve(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });

const box = (g, x, y, w, hgt, r, fill, line = 6) => {
  g.beginPath();
  g.roundRect(x, y, w, hgt, r);
  g.fillStyle = fill;
  g.fill();
  if (line) { g.lineWidth = line; g.strokeStyle = INK; g.stroke(); }
};

const cover = (g, img, x, y, size, r) => {
  box(g, x, y, size, size, r, '#d9ccff', 0);
  g.save();
  g.beginPath();
  g.roundRect(x, y, size, size, r);
  g.clip();
  if (img) {
    const side = Math.min(img.width, img.height);
    g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, x, y, size, size);
  }
  g.restore();
  g.beginPath();
  g.roundRect(x, y, size, size, r);
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
};

const fit = (g, text, width) => {
  if (g.measureText(text).width <= width) return text;
  let cut = text;
  while (cut && g.measureText(`${cut}…`).width > width) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
};

const wrap = (g, text, width) => {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const next = `${lines.at(-1)} ${word}`.trim();
    if (g.measureText(next).width <= width || !lines.at(-1)) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  return lines;
};

const write = (g, text, x, y, size, color, weight = 700) => {
  g.font = `${weight} ${size}px ${FONT}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
};

const canvas = async (width, height) => {
  await document.fonts.load(`700 40px ${FONT}`).catch(() => {});
  const el = h('canvas', { width, height });
  const g = el.getContext('2d');
  g.textBaseline = 'top';
  return [el, g];
};

const showCard = async (el, title, name) => {
  const blob = await new Promise((resolve) => el.toBlob(resolve, 'image/png'));
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  const url = URL.createObjectURL(blob);
  const button = (label, action, primary) => h('button', { type: 'button', class: `pill${primary ? ' primary' : ''}`, onclick: action }, label);
  openDialog(title, h('img', { class: 'preview', src: url, alt: title }), h('div', { class: 'tools' },
    button('Save picture', () => { saveFile(file.name, blob); toast('Saved to your downloads'); }, true),
    navigator.clipboard?.write && button('Copy', () => navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]).then(() => toast('Picture copied'), () => toast('This browser can’t copy pictures'))),
    navigator.canShare?.({ files: [file] }) && button('Share', () => navigator.share({ files: [file] }).catch(() => {}))));
  whenClosed(() => URL.revokeObjectURL(url));
};

export const lyricCard = async (song, lines, background = '#fff6d6') => {
  const [probe, m] = await canvas(1, 1);
  m.font = `700 60px ${FONT}`;
  const wrapped = lines.flatMap((l) => [...wrap(m, l, 860), null]).slice(0, -1);
  const height = 460 + wrapped.reduce((sum, l) => sum + (l === null ? 28 : 76), 0);
  probe.remove();
  const [el, g] = await canvas(1080, height);
  g.fillStyle = background;
  g.fillRect(0, 0, 1080, height);
  box(g, 58, 60, 980, height - 108, 48, INK, 0);
  box(g, 48, 48, 980, height - 108, 48, '#ffffff');
  cover(g, await loadCover(song.thumb), 104, 104, 150, 28);
  g.font = `700 44px ${FONT}`;
  write(g, fit(g, song.title, 640), 286, 126, 44, INK);
  g.font = `500 32px ${FONT}`;
  write(g, fit(g, song.artists.map((a) => a.name).join(', '), 640), 286, 186, 32, '#5e5a6b', 500);
  let y = 310;
  for (const line of wrapped) {
    if (line === null) y += 28;
    else { write(g, line, 104, y, 60, INK); y += 76; }
  }
  write(g, 'baaja', 104, height - 128, 36, '#7b4dff');
  await showCard(el, 'Lyrics card', 'baaja-lyrics');
};

/** The big number of a recap: minutes, or plays when their length isn't known. */
export const headline = ({ seconds, plays, untimed }) => (untimed > plays / 2 ? [plays.toLocaleString(), plays === 1 ? 'play' : 'plays'] : [Math.round(seconds / 60).toLocaleString(), 'minutes listened']);

export const recapCard = async (title, numbers) => {
  const { songs, artists } = numbers;
  const [amount, unit] = headline(numbers);
  const top = songs.slice(0, 5);
  const names = artists.slice(0, 3);
  const height = 640 + top.length * 128 + names.length * 60;
  const [el, g] = await canvas(1080, height);
  g.fillStyle = '#7b4dff';
  g.fillRect(0, 0, 1080, height);
  write(g, title, 70, 70, 64, '#ffe066');
  box(g, 70, 178, 940, 200, 44, '#ffe066');
  write(g, amount, 112, 200, 104, INK);
  write(g, unit, 116, 314, 34, INK);
  box(g, 70, 414, 940, 90 + top.length * 128, 44, '#fffdf7');
  write(g, 'Top songs', 112, 440, 38, INK);
  const covers = await Promise.all(top.map((s) => loadCover(s.item.thumb)));
  top.forEach(({ item }, i) => {
    const y = 504 + i * 128;
    write(g, String(i + 1), 112, y + 28, 44, '#7b4dff');
    cover(g, covers[i], 172, y, 104, 22);
    g.font = `700 38px ${FONT}`;
    write(g, fit(g, item.title, 660), 304, y + 10, 38, INK);
    g.font = `500 28px ${FONT}`;
    write(g, fit(g, (item.artists ?? []).map((a) => a.name).join(', '), 660), 304, y + 60, 28, '#5e5a6b', 500);
  });
  let y = 534 + top.length * 128;
  if (names.length) write(g, 'Top artists', 70, y, 38, '#ffe066');
  names.forEach(({ item }, i) => {
    g.font = `700 36px ${FONT}`;
    write(g, fit(g, item.title, 900), 70, y + 54 + i * 54, 36, '#ffffff');
  });
  write(g, 'baaja', 880, height - 76, 36, 'rgb(255 255 255 / .8)');
  await showCard(el, 'Your recap', 'baaja-recap');
};
