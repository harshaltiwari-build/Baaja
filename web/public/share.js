// A playlist packed into a link. The songs sit after the # of the address, so they never reach any server.
export const SHARE_MOST = 200;
const TOO_BIG = 400_000;
const text = (value, most) => (typeof value === 'string' ? value.slice(0, most) : '');

const toUrl = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const fromUrl = (code) => Uint8Array.from(atob(code.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export const packPlaylist = async ({ name, about = '', songs }) => {
  const plain = JSON.stringify([1, name, about, songs.slice(0, SHARE_MOST).map((s) => [s.id, s.title, (s.artists ?? []).map((a) => a.name).join(', '), Math.round(s.duration ?? 0), s.video ? 1 : 0])]);
  return toUrl(new Uint8Array(await new Response(new Blob([plain]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()));
};

/** Throws when the link is broken. Anyone can make a link, so everything in it is checked. */
export const unpackPlaylist = async (code) => {
  const reader = new Blob([fromUrl(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  const decoder = new TextDecoder();
  let plain = '';
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    plain += decoder.decode(part.value, { stream: true });
    if (plain.length > TOO_BIG) { reader.cancel().catch(() => {}); throw new Error('Too big'); }
  }
  const [version, name, about, songs] = JSON.parse(plain);
  if (version !== 1 || !Array.isArray(songs)) throw new Error('Not a playlist');
  const seen = new Set();
  const good = songs.slice(0, SHARE_MOST).filter((s) => Array.isArray(s) && /^[\w-]{11}$/.test(s[0]) && text(s[1], 1) && !seen.has(s[0]) && seen.add(s[0]));
  if (!good.length) throw new Error('Empty');
  return {
    name: text(name, 80) || 'Playlist', about: text(about, 300),
    songs: good.map(([id, title, artist, duration, video]) => ({
      type: 'song', id, title: text(title, 200), artists: text(artist, 200) ? [{ name: text(artist, 200) }] : [],
      duration: duration > 0 && duration < 86_400 ? Math.round(duration) : undefined, video: video === 1, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
    })),
  };
};
