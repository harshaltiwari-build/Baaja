// The /api routes as one Request -> Response function, so it runs on Node or any edge host.
import { parseLink, readPlaylist } from './importer.mjs';
import { recognize } from './recognize.mjs';
import { parseBrowse, parseHome, parseLyrics, parseMoods, parseMore, parseOfficial, parseRadio, parseRelated, parseSearch, parseSuggest, parseTabId } from './youtube.mjs';

const FILTERS = {
  songs: 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D',
  videos: 'EgWKAQIQAWoKEAkQChAFEAMQBA%3D%3D',
  albums: 'EgWKAQIYAWoKEAkQChAFEAMQBA%3D%3D',
  artists: 'EgWKAQIgAWoKEAkQChAFEAMQBA%3D%3D',
  playlists: 'EgeKAQQoADgBagwQDhAKEAMQBRAJEAQ%3D',
  podcasts: 'EgWKAQJQAWoOEBEQEBAEEAMQChAVEAk%3D',
  episodes: 'EgWKAQJIAWoOEBEQEBAEEAMQChAVEAk%3D',
};
const LANGUAGES = ['Hindi', 'Punjabi', 'Tamil', 'Telugu', 'Marathi', 'Gujarati', 'Bengali', 'Kannada', 'Bhojpuri', 'Malayalam', 'Urdu', 'English'];
const MAX_CACHED = 500;

const clientVersion = () => `1.${new Date(Date.now() - 864e5).toISOString().slice(0, 10).replaceAll('-', '')}.01.00`;

class BadRequest extends Error {}

const need = (value, pattern, name) => {
  if (!value || !pattern.test(value)) throw new BadRequest(`This link or search is not valid (${name})`);
  return value;
};

export const createApi = ({ fetch = globalThis.fetch, region = 'IN', google = false, key = '' } = {}) => {
  const cache = new Map();
  const official = new Map();
  let officialAfter = 0;
  let searchAfter = 0;
  let refusedUntil = 0; // YouTube refuses 'next' to some servers; asking again and again only makes people wait

  const youtube = async (endpoint, body, query = '') => {
    if (endpoint === 'next' && Date.now() < refusedUntil) throw new Error('YouTube refused this a moment ago');
    const response = await fetch(`https://music.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false${query}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0', Origin: 'https://music.youtube.com' },
      body: JSON.stringify({ context: { client: { clientName: 'WEB_REMIX', clientVersion: clientVersion(), hl: 'en', gl: region } }, ...body }),
      signal: AbortSignal.timeout(12_000),
    });
    if (endpoint === 'next' && response.status === 403) refusedUntil = Date.now() + 3600_000;
    if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
    return response.json();
  };

  // One song by its id, for shared links.
  const songOf = async (id) => {
    const found = (await search(id).catch(() => null))?.sections.flatMap((s) => s.items).find((i) => i.id === id);
    if (found) return found;
    const response = await fetch(`https://www.youtube.com/oembed?${new URLSearchParams({ format: 'json', url: `https://www.youtube.com/watch?v=${id}` })}`, { signal: AbortSignal.timeout(8000) });
    if ([400, 401, 403, 404].includes(response.status)) return null;
    if (!response.ok) throw new Error(`YouTube answered ${response.status}`);
    const { title, author_name: author = '' } = await response.json();
    return { type: 'song', id, title, artists: [{ name: author.replace(/ - Topic$/, ''), id: null }], album: null, duration: null, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, explicit: false, video: !author.endsWith(' - Topic') };
  };

  const search = (query, filter) => youtube('search', { query, ...(filter && { params: FILTERS[filter] }) }).then(parseSearch);

  const google3 = async (path, params) => {
    const response = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${new URLSearchParams(params)}`, { headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(8000) });
    if (response.ok) return response.json();
    const reason = (await response.json().catch(() => null))?.error?.errors?.[0]?.reason;
    if (response.status === 403 || response.status === 429) officialAfter = Date.now() + 3600_000;
    throw new Error(`official search answered ${response.status} ${reason ?? ''}`.trim());
  };

  // YouTube's official search allows only about 100 searches a day for the whole site, so each answer is kept for a day.
  const searchOfficial = async (query) => {
    const name = query.toLowerCase().replace(/\s+/g, ' ');
    const hit = official.get(name);
    if (hit?.until > Date.now()) return hit.body;
    if (Date.now() < officialAfter) throw new Error('the official search is used up for now');
    const found = await google3('search', { part: 'snippet', type: 'video', videoCategoryId: '10', videoEmbeddable: 'true', maxResults: '25', regionCode: region, q: query });
    const ids = (found.items ?? []).map((i) => i.id?.videoId).filter(Boolean);
    const lengths = ids.length ? await google3('videos', { part: 'contentDetails', id: ids.join() }).catch(() => null) : null;
    const body = parseOfficial(found, lengths);
    if (official.size >= MAX_CACHED) official.delete(official.keys().next().value);
    official.set(name, { body, until: Date.now() + 864e5 });
    return body;
  };

  // For searches a person asked for. YouTube Music refuses some servers now and then; the official search steps in then.
  const searchSurely = async (query, filter) => {
    const covered = key && (!filter || filter === 'songs' || filter === 'videos');
    if (!covered) return search(query, filter);
    if (Date.now() >= searchAfter) {
      try { return await search(query, filter); } catch (error) {
        console.error('search, trying the official one:', error.message);
        searchAfter = Date.now() + 300_000;
      }
    }
    return searchOfficial(query);
  };

  const besideSong = async (id, tab) => {
    const videoId = need(id, /^[\w-]{11}$/, 'id');
    const browseId = parseTabId(await youtube('next', { videoId, playlistId: `RDAMVM${videoId}`, isAudioOnly: true }), tab);
    return browseId && youtube('browse', { browseId });
  };

  const home = async (language) => {
    const [picks, charts, first] = await Promise.all([
      search(`${language} hits`, 'playlists').catch(() => null),
      search(`${language} hit songs`, 'songs').catch(() => null),
      youtube('browse', { browseId: 'FEmusic_home' }).then(parseHome).catch(() => null),
    ]);
    const extra = first?.more ? await youtube('browse', {}, `&ctoken=${encodeURIComponent(first.more)}&continuation=${encodeURIComponent(first.more)}&type=next`).then(parseHome).catch(() => null) : null;
    const lists = picks?.sections.flatMap((s) => s.items) ?? [];
    const songs = charts?.sections.flatMap((s) => s.items) ?? [];
    const sections = [
      songs.length && { title: `${language} songs to start with`, items: songs },
      lists.length && { title: `${language} playlists`, items: lists },
      ...(first?.sections ?? []),
      ...(extra?.sections ?? []),
    ].filter(Boolean);
    if (!sections.length) throw new Error('YouTube returned nothing for home');
    return { sections };
  };

  // [handler, how many seconds the answer stays fresh]
  const routes = {
    recognize: [],
    config: [() => ({ google, backup: Boolean(key) }), 300],
    home: [(p) => home(LANGUAGES.includes(p.get('language')) ? p.get('language') : 'Hindi'), 1800],
    search: [(p) => {
      const filter = p.get('filter');
      if (filter) need(filter, /^(songs|videos|albums|artists|playlists|podcasts|episodes)$/, 'filter');
      return (p.has('typed') ? searchSurely : search)(need(p.get('q')?.trim(), /^[\s\S]{1,120}$/, 'q'), filter);
    }, 1800],
    suggest: [(p) => youtube('music/get_search_suggestions', { input: need(p.get('q'), /^[\s\S]{1,120}$/, 'q') }).then(parseSuggest), 3600],
    browse: [(p) => {
      const params = p.get('params');
      if (params) need(params, /^[\w%=-]{1,400}$/, 'params');
      return youtube('browse', { browseId: need(p.get('id'), /^((MPRE|VL|UC|MPLA|MPSP|MPAD)[\w-]{5,80}|FEmusic_(charts|new_releases_albums|new_releases|podcasts|moods_and_genres_category))$/, 'id'), ...(params && { params }) }).then(parseBrowse);
    }, 3600],
    moods: [() => youtube('browse', { browseId: 'FEmusic_moods_and_genres' }).then(parseMoods), 86_400],
    related: [async (p) => {
      const page = await besideSong(p.get('id'), 'MPTR');
      return page ? parseRelated(page) : { sections: [] };
    }, 3600],
    lyrics: [async (p) => {
      const page = await besideSong(p.get('id'), 'MPLY');
      return page ? parseLyrics(page) : { lyrics: null };
    }, 86_400],
    import: [async (p) => {
      const link = parseLink(need(p.get('url'), /^[\s\S]{8,500}$/, 'url'));
      if (!link) throw new BadRequest('That is not a Spotify, Apple Music or Deezer playlist link');
      const playlist = await readPlaylist(link, fetch);
      if (!playlist) throw new BadRequest('No songs found there. The playlist may be private.');
      return playlist;
    }, 600],
    song: [async (p) => ({ song: await songOf(need(p.get('id'), /^[\w-]{11}$/, 'id')) }), 86_400],
    more: [(p) => youtube('browse', { continuation: need(p.get('token'), /^[\w%=-]{10,4000}$/, 'token') }).then(parseMore), 3600],
    radio: [(p) => {
      const videoId = need(p.get('id'), /^[\w-]{11}$/, 'id');
      return youtube('next', { videoId, playlistId: `RDAMVM${videoId}`, isAudioOnly: true }).then(parseRadio);
    }, 600],
  };

  const json = (body, status, maxAge = 0) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': maxAge ? `public, max-age=${maxAge}` : 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });

  return async (request) => {
    const url = new URL(request.url);
    const name = url.pathname.replace(/^\/api\//, '');
    if (!Object.hasOwn(routes, name)) return json({ error: 'Not found' }, 404);
    if (name === 'recognize') {
      if (request.method !== 'POST') return json({ error: 'Only POST is supported' }, 405);
      try {
        const { signature, ms } = await request.json().catch(() => ({}));
        need(signature, /^data:audio\/vnd\.shazam\.sig;base64,[\w+/=]{60,60000}$/, 'signature');
        if (!Number.isInteger(ms) || ms < 1000 || ms > 20_000) throw new BadRequest('This recording is not valid');
        return json({ match: await recognize(signature, ms, fetch) }, 200);
      } catch (error) {
        if (error instanceof BadRequest) return json({ error: error.message }, 400);
        console.error('recognize:', error.message);
        return json({ error: 'Song recognition is not answering right now' }, 502);
      }
    }
    if (request.method !== 'GET') return json({ error: 'Only GET is supported' }, 405);
    const [handler, maxAge] = routes[name];
    const key = `${name}?${url.searchParams}`;
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return json(hit.body, 200, maxAge);
    try {
      const body = await handler(url.searchParams);
      if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value);
      cache.set(key, { body, until: Date.now() + maxAge * 1000 });
      return json(body, 200, maxAge);
    } catch (error) {
      if (error instanceof BadRequest) return json({ error: error.message }, 400);
      console.error(`${name}:`, error.message);
      return json({ error: name === 'import' ? 'That playlist could not be read. Check that it is public and try again.' : 'YouTube Music is not answering right now' }, 502);
    }
  };
};
