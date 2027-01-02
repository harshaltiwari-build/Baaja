// Reads the song list behind a public Spotify, Deezer or Apple Music link. Only these three hosts are ever fetched.
const LINKS = [
  { service: 'Spotify', pattern: /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album)\/([A-Za-z0-9]+)/, url: (kind, id) => `https://open.spotify.com/embed/${kind}/${id}` },
  { service: 'Deezer', pattern: /deezer\.com\/(?:[a-z]{2}\/)?(playlist|album)\/(\d+)/, url: (kind, id) => `https://api.deezer.com/${kind}/${id}` },
  { service: 'Apple Music', pattern: /music\.apple\.com\/([a-z]{2}\/(?:playlist|album)\/[^/?#\s]+)\/((?:pl\.)?[A-Za-z0-9.-]+)/, url: (path, id) => `https://music.apple.com/${path}/${id}` },
];
const MAX_TRACKS = 500;

export const parseLink = (input) => {
  for (const { service, pattern, url } of LINKS) {
    const found = input.match(pattern);
    if (found) return { service, url: url(found[1], found[2]) };
  }
  return null;
};

const scriptJson = (html, id) => {
  const body = html.match(new RegExp(`<script[^>]*id="?${id}"?[^>]*>([\\s\\S]*?)</script>`))?.[1];
  try {
    return body ? JSON.parse(body) : null;
  } catch {
    return null;
  }
};

const readers = {
  async Spotify(get, url) {
    const entity = scriptJson(await (await get(url)).text(), '__NEXT_DATA__')?.props?.pageProps?.state?.data?.entity;
    return {
      title: entity?.name ?? entity?.title,
      tracks: entity?.trackList?.map((t) => ({ title: t.title, artist: (t.subtitle ?? '').replaceAll('\u00a0', ' ') })),
    };
  },
  async Deezer(get, url) {
    const root = await (await get(url)).json();
    const tracks = [];
    let page = root.tracks;
    while (page && tracks.length < MAX_TRACKS) {
      tracks.push(...(page.data ?? []).map((t) => ({ title: t.title, artist: t.artist?.name ?? '' })));
      page = page.next?.startsWith('https://api.deezer.com/') ? await (await get(page.next)).json() : null;
    }
    return { title: root.title, tracks };
  },
  async 'Apple Music'(get, url) {
    const html = await (await get(url)).text();
    const tracks = [];
    const seen = new Set();
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (typeof node.title === 'string' && typeof node.artistName === 'string') {
        const key = `${node.title}\n${node.artistName}`;
        if (!seen.has(key)) tracks.push({ title: node.title, artist: node.artistName });
        seen.add(key);
      } else Object.values(node).forEach(walk);
    };
    walk(scriptJson(html, 'serialized-server-data'));
    const about = scriptJson(html, 'schema:music-playlist') ?? scriptJson(html, 'schema:music-album');
    return { title: about?.name, tracks };
  },
};

/** The playlist's name and tracks, or null when the link has none (private, deleted, empty). */
export const readPlaylist = async (link, fetch) => {
  const get = async (url) => {
    const response = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`${link.service} answered ${response.status}`);
    return response;
  };
  const { title, tracks } = await readers[link.service](get, link.url);
  const named = (tracks ?? []).filter((t) => t.title).slice(0, MAX_TRACKS);
  return named.length ? { service: link.service, title: title || `${link.service} playlist`, tracks: named } : null;
};
