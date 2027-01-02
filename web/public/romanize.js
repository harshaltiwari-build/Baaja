// Indian scripts in English letters. Their Unicode blocks share one layout, so a single table reads all nine.
const FIRST = 0x0900;
const LAST = 0x0d7f;
const VOWELS = { 5: 'a', 6: 'aa', 7: 'i', 8: 'ee', 9: 'u', 10: 'oo', 11: 'ri', 14: 'e', 15: 'e', 16: 'ai', 17: 'o', 18: 'o', 19: 'o', 20: 'au' };
const SIGNS = { 0x3e: 'aa', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri', 0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x49: 'o', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au' };
const LETTERS = ['k', 'kh', 'g', 'gh', 'n', 'ch', 'chh', 'j', 'jh', 'n', 't', 'th', 'd', 'dh', 'n', 't', 'th', 'd', 'dh', 'n', 'n', 'p', 'ph', 'b', 'bh', 'm', 'y', 'r', 'r', 'l', 'l', 'zh', 'v', 'sh', 'sh', 's', 'h'];
const DOTTED = { k: 'q', kh: 'kh', g: 'g', j: 'z', d: 'r', dh: 'rh', ph: 'f' };
const HALANT = 0x4d;
const NUKTA = 0x3c;
// In these the last "a" of a word is silent: Devanagari, Bengali, Gurmukhi, Gujarati.
const SILENT_END = new Set([0x0900, 0x0980, 0x0a00, 0x0a80]);

export const needsRomanizing = (text) => /[\u0900-\u0d7f]/.test(text);

const word = (chars) => {
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const code = chars.charCodeAt(i);
    const block = code - ((code - FIRST) % 0x80);
    const at = code - block;
    if (block === 0x0900 && at >= 0x58 && at <= 0x5f) {
      out += ['q', 'kh', 'g', 'z', 'r', 'rh', 'f', 'y'][at - 0x58];
    } else if (at >= 0x15 && at <= 0x39) {
      let letter = LETTERS[at - 0x15];
      if (chars.charCodeAt(i + 1) - block === NUKTA) {
        letter = DOTTED[letter] ?? letter;
        i++;
      }
      out += letter;
    } else {
      if (VOWELS[at]) out += VOWELS[at];
      else if (SIGNS[at]) out += SIGNS[at];
      else if (at === 1 || at === 2 || at === 0x70) out += 'n';
      else if (at === 3) out += 'h';
      else if (at >= 0x66 && at <= 0x6f) out += at - 0x66;
      continue;
    }
    // A consonant carries an "a" unless a vowel sign or a joiner follows, or it ends the word in a script that drops it.
    const next = chars.charCodeAt(i + 1) - block;
    const ends = i === chars.length - 1;
    if (SIGNS[next] || next === HALANT || (ends && SILENT_END.has(block) && out.length > 1)) continue;
    // Hindi also drops it between two spoken syllables: "dhadkan", not "dhadakan".
    const after = chars.charCodeAt(i + 2) - block;
    const inside = SILENT_END.has(block) && /[aeiou]/.test(out.slice(0, -1)) && next >= 0x15 && next <= 0x39 && SIGNS[after];
    if (!inside) out += 'a';
  }
  return out;
};

export const romanize = (text) => text.replace(/[\u0900-\u0963\u0966-\u0d7f]+/g, word).replaceAll('।', '.');
