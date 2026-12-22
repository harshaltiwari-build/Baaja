// Turns a recording (16 kHz, mono) into the fingerprint Shazam looks songs up by. A port of the phone app's generator.
const RATE = 16_000;
const FFT = 2048;
const BINS = FFT / 2 + 1;
const RING = 256;
const MAX_PEAKS = 255;
const MAX_SECONDS = 12;
const NEAR = [-10, -7, -4, -3, 1, 2, 5, 8];
const FAR = [-53, -45, 165, 172, 179, 186, 193, 200, 214, 221, 228, 235, 242, 249];
const HANN = Float64Array.from({ length: FFT }, (_, i) => 0.5 * (1 - Math.cos((2 * Math.PI * (i + 1)) / 2049)));

const ring = (i) => ((i % RING) + RING) % RING;
const loud = (v) => Math.log(Math.max(1 / 64, v)) * 1477.3 + 6144;

// Magnitudes of a real signal, by iterative radix-2 FFT.
const spectrum = (input) => {
  const re = Float64Array.from(input);
  const im = new Float64Array(FFT);
  for (let i = 1, j = 0; i < FFT; i++) {
    let bit = FFT >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) [re[i], re[j]] = [re[j], re[i]];
  }
  for (let len = 2; len <= FFT; len <<= 1) {
    const half = len >> 1;
    const stepRe = Math.cos(-Math.PI / half);
    const stepIm = Math.sin(-Math.PI / half);
    for (let i = 0; i < FFT; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let u = i; u < i + half; u++) {
        const v = u + half;
        const oddRe = re[v] * wRe - im[v] * wIm;
        const oddIm = re[v] * wIm + im[v] * wRe;
        re[v] = re[u] - oddRe;
        im[v] = im[u] - oddIm;
        re[u] += oddRe;
        im[u] += oddIm;
        [wRe, wIm] = [wRe * stepRe - wIm * stepIm, wRe * stepIm + wIm * stepRe];
      }
    }
  }
  return Float64Array.from({ length: BINS }, (_, k) => Math.max((re[k] ** 2 + im[k] ** 2) / 131_072, 1e-10));
};

const findPeaks = (samples) => {
  const window = new Int16Array(FFT);
  const ffts = Array.from({ length: RING }, () => new Float64Array(BINS));
  const spreads = Array.from({ length: RING }, () => new Float64Array(BINS));
  const bands = [[], [], [], []];
  let at = 0;
  let passes = 0;
  let count = 0;
  let total = 0;
  for (let offset = 0; offset + 128 <= samples.length; offset += 128) {
    if (count / RATE >= MAX_SECONDS && total >= MAX_PEAKS) break;
    count += 128;
    for (let k = 0; k < 128; k++) {
      window[at] = samples[offset + k];
      at = (at + 1) % FFT;
    }
    ffts[ring(passes)] = spectrum(HANN.map((w, i) => window[(at + i) % FFT] * w));
    const spread = ffts[ring(passes)].slice();
    for (let b = 0; b < BINS - 2; b++) spread[b] = Math.max(spread[b], spread[b + 1], spread[b + 2]);
    for (let b = 0; b < BINS; b++) {
      let max = spread[b];
      for (const back of [1, 3, 6]) {
        const old = spreads[ring(passes - back)];
        max = Math.max(max, old[b]);
        old[b] = max;
      }
    }
    spreads[ring(passes)] = spread;
    passes++;
    if (passes < 47) continue;

    const now = ffts[ring(passes - 46)];
    const around = spreads[ring(passes - 49)];
    for (let b = 10; b < BINS - 8; b++) {
      const value = now[b];
      if (value < 1 / 64 || value < around[b]) continue;
      if (NEAR.some((n) => value <= around[b + n]) || FAR.some((f) => value <= spreads[ring(passes + f)][b - 1])) continue;
      const peak = loud(value);
      const before = loud(now[b - 1]);
      const after = loud(now[b + 1]);
      const bin = b * 64 + ((after - before) * 32) / (peak * 2 - before - after);
      const hertz = bin * (RATE / 2 / 1024 / 64);
      if (hertz < 250 || hertz > 5500) continue;
      bands[hertz < 520 ? 0 : hertz < 1450 ? 1 : hertz < 3500 ? 2 : 3].push([passes - 46, Math.trunc(peak), Math.trunc(bin)]);
      total++;
    }
  }
  return { bands, count };
};

const int32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
const int16 = (v) => [v & 255, (v >>> 8) & 255];

const crc32 = (bytes) => {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc;
};

/** [samples] is an Int16Array, 16 kHz mono. */
export const fingerprint = (samples) => {
  const { bands, count } = findPeaks(samples);
  const contents = [];
  bands.forEach((peaks, band) => {
    if (!peaks.length) return;
    const bytes = [];
    let last = 0;
    for (const [pass, size, bin] of peaks) {
      if (pass - last >= 255) {
        bytes.push(255, ...int32(pass));
        last = pass;
      }
      bytes.push(pass - last, ...int16(size), ...int16(bin));
      last = pass;
    }
    contents.push(...int32(0x60030040 + band), ...int32(bytes.length), ...bytes, ...Array((4 - (bytes.length % 4)) % 4).fill(0));
  });
  const size = int32(contents.length + 8);
  const header = [0xcafe2580, 0].flatMap(int32).concat(size, [0x94119c00, 0, 0, 0, 3 << 27, 0, 0, Math.trunc(count + RATE * 0.24), (15 << 19) + 0x40000].flatMap(int32));
  const all = Uint8Array.from([...header, ...int32(0x40000000), ...size, ...contents]);
  all.set(int32(crc32(all.subarray(8))), 4);
  let raw = '';
  for (const byte of all) raw += String.fromCharCode(byte);
  return `data:audio/vnd.shazam.sig;base64,${btoa(raw)}`;
};
