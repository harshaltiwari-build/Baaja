// Turns YouTube Music's nested page data into flat songs, albums, artists and playlists.

const text = (t) => t?.runs?.map((r) => r.text).join('') ?? t?.simpleText ?? '';

const thumb = (node) => {
  const list =
    node?.musicThumbnailRenderer?.thumbnail?.thumbnails ??
    node?.croppedSquareThumbnailRenderer?.thumbnail?.thumbnails ??
    node?.thumbnails;
  const url = list?.at(-1)?.url;
  if (!url) return null;
  // Google's image host resizes on request; a fixed size keeps grids sharp without huge downloads.
  return url.startsWith('//') ? `https:${url}` : url.replace(/=w\d+-h\d+.*$/, '=w400-h400-l90-rj');
};

const seconds = (label) => (/^\d+(:\d\d)+$/.test(label ?? '') ? label.split(':').reduce((sum, part) => sum * 60 + Number(part), 0) : null);

const pageType = (endpoint) => endpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType ?? '';

const kindOf = (endpoint) => {
  const type = pageType(endpoint);
  if (type.includes('ALBUM') || type.includes('AUDIOBOOK')) return 'album';
  if (type.includes('ARTIST') || type.includes('USER_CHANNEL')) return 'artist';
  if (type.includes('PLAYLIST')) return 'playlist';
  if (type.includes('PODCAST_SHOW')) return 'podcast';
  return null;
};

// Artists, album and length sit in one line of text; links and shape tell them apart.
const readRuns = (runs = []) => {
  const out = { artists: [], album: null, duration: null };
  for (const run of runs) {
    const endpoint = run.navigationEndpoint?.browseEndpoint;
    const kind = kindOf(endpoint);
    if (kind === 'artist') out.artists.push({ name: run.text, id: endpoint.browseId });
    else if (kind === 'album') out.album = { name: run.text, id: endpoint.browseId };
    else if (seconds(run.text)) out.duration = seconds(run.text);
  }
  return out;
};

const isExplicit = (badges) => Boolean(badges?.some((b) => b.musicInlineBadgeRenderer?.icon?.iconType === 'MUSIC_EXPLICIT_BADGE'));

const NOT_ARTISTS = /^(song|video|episode|podcast|single|ep|album|playlist|artist|profile)$|views$|plays$|^\d{4}$/i;

export const parseRow = (row) => {
  const columns = row.flexColumns?.map((c) => c.musicResponsiveListItemFlexColumnRenderer?.text) ?? [];
  const title = text(columns[0]);
  if (!title) return null;
  const overlay = row.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;
  const videoId = row.playlistItemData?.videoId ?? columns[0]?.runs?.[0]?.navigationEndpoint?.watchEndpoint?.videoId ?? overlay?.watchEndpoint?.videoId;
  const runs = columns.slice(1).flatMap((c) => c?.runs ?? []);
  const subtitle = columns.slice(1).map(text).filter(Boolean).join(' • ');
  const link = row.navigationEndpoint?.browseEndpoint;
  const base = { title, thumb: thumb(row.thumbnail), explicit: isExplicit(row.badges) };

  if (link && kindOf(link)) return { ...base, type: kindOf(link), id: link.browseId, subtitle };
  const endpoint = columns[0]?.runs?.[0]?.navigationEndpoint?.watchEndpoint ?? overlay?.watchEndpoint;
  const videoType = endpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType ?? '';
  if (!videoId) return null;
  // Episodes play like songs but are kept out of music lists. YouTube tags some music videos as episodes too;
  // those name an artist instead of a show.
  const isMusic = runs.some((r) => pageType(r.navigationEndpoint?.browseEndpoint) === 'MUSIC_PAGE_TYPE_ARTIST');
  if (videoType.includes('PODCAST') && !isMusic) return { ...base, type: 'episode', id: videoId, subtitle, artists: [], album: null, duration: null };
  const info = readRuns(runs);
  if (!info.artists.length) {
    const plain = runs.map((r) => r.text.trim()).find((t) => t && !/^[•&,]$/.test(t) && !NOT_ARTISTS.test(t) && !seconds(t));
    if (plain) info.artists.push({ name: plain, id: null });
  }
  const fixed = row.fixedColumns?.map((c) => text(c.musicResponsiveListItemFixedColumnRenderer?.text)).find(seconds);
  return { ...base, type: 'song', id: videoId, ...info, duration: info.duration ?? seconds(fixed), video: isVideo(videoType) };
};

const minutes = (label) => {
  const [, hours, mins] = label.match(/(?:(\d+) hr)?\s*(?:(\d+) min)?/) ?? [];
  return Number(hours ?? 0) * 3600 + Number(mins ?? 0) * 60 || null;
};

const parseEpisode = (row) => {
  const id = row.onTap?.watchEndpoint?.videoId;
  if (!id) return null;
  const show = row.secondTitle?.runs?.[0];
  const showId = show?.navigationEndpoint?.browseEndpoint?.browseId ?? null;
  return {
    type: 'episode', id, title: text(row.title), subtitle: text(row.subtitle), thumb: thumb(row.thumbnail), explicit: false,
    artists: show ? [{ name: show.text, id: showId }] : [], album: null,
    duration: minutes(text(row.playbackProgress?.musicPlaybackProgressRenderer?.durationText).replace(/^[\s•]+/, '')),
  };
};

export const parseTile = (tile) => {
  const title = text(tile.title);
  const base = { title, subtitle: text(tile.subtitle), thumb: thumb(tile.thumbnailRenderer), explicit: isExplicit(tile.subtitleBadges) };
  const watch = tile.navigationEndpoint?.watchEndpoint;
  if (watch?.videoId) {
    const info = readRuns(tile.subtitle?.runs);
    return { ...base, type: 'song', id: watch.videoId, ...info, video: isVideo(watch.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType) };
  }
  const link = tile.navigationEndpoint?.browseEndpoint;
  return kindOf(link) ? { ...base, type: kindOf(link), id: link.browseId } : null;
};

// ATV is an album track shown as a still cover; the rest are real videos.
const isVideo = (type) => Boolean(type) && !type.endsWith('_ATV');

const parseQueueRow = (row) => ({
  type: 'song',
  id: row.videoId,
  title: text(row.title),
  thumb: thumb(row.thumbnail),
  explicit: isExplicit(row.badges),
  ...readRuns(row.longBylineText?.runs),
  duration: seconds(text(row.lengthText)),
  video: isVideo(row.navigationEndpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType),
});

const parseCard = (card) => {
  const endpoint = card.title?.runs?.[0]?.navigationEndpoint;
  const base = { title: text(card.title), subtitle: text(card.subtitle), thumb: thumb(card.thumbnail), explicit: isExplicit(card.subtitleBadges) };
  const videoType = endpoint?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType;
  if (endpoint?.watchEndpoint?.videoId) return { ...base, type: 'song', id: endpoint.watchEndpoint.videoId, ...readRuns(card.subtitle?.runs), ...(videoType && { video: isVideo(videoType) }) };
  const kind = kindOf(endpoint?.browseEndpoint);
  return kind ? { ...base, type: kind, id: endpoint.browseEndpoint.browseId } : null;
};

const parseItem = (node) => {
  if (node.musicResponsiveListItemRenderer) return parseRow(node.musicResponsiveListItemRenderer);
  if (node.musicTwoRowItemRenderer) return parseTile(node.musicTwoRowItemRenderer);
  if (node.musicMultiRowListItemRenderer) return parseEpisode(node.musicMultiRowListItemRenderer);
  const queued = node.playlistPanelVideoRenderer ?? node.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
  return queued?.videoId ? parseQueueRow(queued) : null;
};

const items = (nodes = []) => {
  const seen = new Set();
  return nodes.map(parseItem).filter((item) => item && !seen.has(item.id) && seen.add(item.id));
};

const nextPage = (nodes = []) => nodes.at(-1)?.continuationItemRenderer?.continuationEndpoint?.continuationCommand?.token ?? null;

// Where "See all" leads, when it is a page the site can open.
const pageLink = (endpoint) => {
  const target = endpoint?.browseEndpoint;
  return target && /^(VL|MPAD|FEmusic_(moods_and_genres_category|new_releases))/.test(target.browseId) ? { id: target.browseId, params: target.params ?? null } : null;
};

const parseSection = (node) => {
  const carousel = node.musicCarouselShelfRenderer;
  const shelf = node.musicShelfRenderer ?? node.musicPlaylistShelfRenderer;
  if (carousel) {
    const header = carousel.header?.musicCarouselShelfBasicHeaderRenderer;
    return { title: text(header?.title), items: items(carousel.contents), link: pageLink(header?.title?.runs?.[0]?.navigationEndpoint ?? header?.moreContentButton?.buttonRenderer?.navigationEndpoint) };
  }
  if (shelf) return { title: text(shelf.title), items: items(shelf.contents), more: nextPage(shelf.contents), link: pageLink(shelf.title?.runs?.[0]?.navigationEndpoint ?? shelf.bottomEndpoint) };
  if (node.gridRenderer) return { title: text(node.gridRenderer.header?.gridHeaderRenderer?.title), items: items(node.gridRenderer.items) };
  if (node.musicDescriptionShelfRenderer) return { title: text(node.musicDescriptionShelfRenderer.header), text: text(node.musicDescriptionShelfRenderer.description), items: [] };
  if (node.musicCardShelfRenderer) {
    const top = parseCard(node.musicCardShelfRenderer);
    const below = items(node.musicCardShelfRenderer.contents);
    // Songs under an artist don't say whose they are.
    if (top?.type === 'artist') for (const song of below) if (song.type === 'song' && !song.artists.length) song.artists = [{ name: top.title, id: top.id }];
    return { title: 'Top result', items: [top, ...below].filter(Boolean) };
  }
  if (node.itemSectionRenderer) return { title: '', items: items(node.itemSectionRenderer.contents) };
  return null;
};

const sections = (nodes = []) => nodes.map(parseSection).filter((s) => s?.items.length || s?.text);

const sectionList = (response) => {
  const c = response.contents;
  const tab = c?.singleColumnBrowseResultsRenderer?.tabs?.[0] ?? c?.tabbedSearchResultsRenderer?.tabs?.[0];
  return tab?.tabRenderer?.content?.sectionListRenderer;
};

export const parseHome = (response) => {
  const list = sectionList(response) ?? response.continuationContents?.sectionListContinuation;
  return { sections: sections(list?.contents), more: list?.continuations?.[0]?.nextContinuationData?.continuation ?? null };
};

export const parseSearch = (response) => {
  const found = sections(sectionList(response)?.contents);
  // Mixed results arrive one row per section; join them so the page gets one list per kind.
  const out = found.filter((s) => s.title);
  const loose = found.filter((s) => !s.title).flatMap((s) => s.items);
  for (const [type, title] of [['song', 'Songs'], ['artist', 'Artists'], ['album', 'Albums'], ['playlist', 'Playlists'], ['podcast', 'Podcasts'], ['episode', 'Episodes']]) {
    const group = loose.filter((i) => i.type === type);
    if (group.length) out.push({ title, items: group });
  }
  return { sections: out };
};

const ENTITIES = { amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' };
const isoSeconds = (iso) => {
  const [, d = 0, h = 0, m = 0, s = 0] = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso ?? '') ?? [];
  return d * 86_400 + h * 3600 + m * 60 + Number(s) || null;
};

/** Results of YouTube's official search. Google's rules ask for the names as they are, and to say where they come from. */
export const parseOfficial = (found, lengths) => {
  const length = new Map((lengths?.items ?? []).map((v) => [v.id, isoSeconds(v.contentDetails?.duration)]));
  const name = (t = '') => t.replace(/&(amp|quot|#39|lt|gt);/g, (_, code) => ENTITIES[code]);
  const songs = (found.items ?? []).filter((i) => i.id?.videoId && i.snippet).map(({ id: { videoId: id }, snippet }) => ({
    type: 'song', id, title: name(snippet.title), artists: [{ name: name(snippet.channelTitle), id: null }], album: null, duration: length.get(id) ?? null,
    thumb: snippet.thumbnails?.medium?.url ?? `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, explicit: false, video: !snippet.channelTitle?.endsWith(' - Topic'),
  }));
  return { sections: songs.length ? [{ title: 'From YouTube', items: songs }] : [], official: true };
};

export const parseBrowse = (response) => {
  const two = response.contents?.twoColumnBrowseResultsRenderer;
  if (!two) {
    const header = response.header?.musicImmersiveHeaderRenderer ?? response.header?.musicVisualHeaderRenderer ?? response.header?.musicHeaderRenderer;
    return {
      title: text(header?.title),
      subtitle: text(header?.monthlyListenerCount) || text(header?.subscriptionButton?.subscribeButtonRenderer?.subscriberCountText).replace(/^[\d.,]+[KMB]?$/, '$& subscribers'),
      description: text(header?.description),
      thumb: thumb(header?.thumbnail) ?? thumb(header?.foregroundThumbnail),
      sections: sections(sectionList(response)?.contents),
    };
  }
  const first = two.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents?.[0];
  const header = first?.musicResponsiveHeaderRenderer ?? first?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicResponsiveHeaderRenderer;
  const [main, ...rest] = sections(two.secondaryContents?.sectionListRenderer?.contents);
  const cover = thumb(header?.thumbnail);
  const by = readRuns(header?.straplineTextOne?.runs).artists;
  const isAlbum = Boolean(two.secondaryContents?.sectionListRenderer?.contents?.[0]?.musicShelfRenderer);
  // Album rows leave out what the header already says, so fill the cover and artist back in.
  const songs = (main?.items ?? []).map((s) =>
    s.type === 'song' && isAlbum ? { ...s, thumb: s.thumb ?? cover, artists: s.artists.some((a) => a.id) ? s.artists : by.length ? by : s.artists } : s,
  );
  return {
    title: text(header?.title),
    subtitle: [text(header?.straplineTextOne), text(header?.subtitle), text(header?.secondSubtitle)].filter(Boolean).join(' • '),
    description: text(header?.description?.musicDescriptionShelfRenderer?.description),
    thumb: cover,
    sections: [{ title: '', items: songs, more: main?.more ?? null }, ...rest],
  };
};

/** Mood and genre buttons, grouped the way YouTube Music groups them. */
export const parseMoods = (response) => ({
  groups: (sectionList(response)?.contents ?? []).map(({ gridRenderer: grid }) => ({
    title: text(grid?.header?.gridHeaderRenderer?.title),
    moods: (grid?.items ?? []).map((i) => i.musicNavigationButtonRenderer).filter(Boolean).map((b) => ({
      title: text(b.buttonText),
      color: `#${((b.solid?.leftStripeColor ?? 0) & 0xffffff).toString(16).padStart(6, '0')}`,
      params: b.clickCommand?.browseEndpoint?.params ?? '',
    })),
  })).filter((g) => g.moods.length),
});

/** The id of a tab next to a playing song: MPTR is Related, MPLY is Lyrics. */
export const parseTabId = (response, prefix) =>
  response.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs
    ?.map((t) => t.tabRenderer?.endpoint?.browseEndpoint?.browseId)
    .find((id) => id?.startsWith(prefix)) ?? null;

export const parseRelated = (response) => ({ sections: sections(response.contents?.sectionListRenderer?.contents) });

export const parseLyrics = (response) => {
  const shelf = response.contents?.sectionListRenderer?.contents?.[0]?.musicDescriptionShelfRenderer;
  return { lyrics: text(shelf?.description) || null, source: text(shelf?.footer).replace(/^Source: /, '') };
};

export const parseMore = (response) => {
  const nodes = response.onResponseReceivedActions?.[0]?.appendContinuationItemsAction?.continuationItems ?? [];
  return { items: items(nodes), more: nextPage(nodes) };
};

export const parseRadio = (response) => {
  const tabs = response.contents?.singleColumnMusicWatchNextResultsRenderer?.tabbedRenderer?.watchNextTabbedResultsRenderer?.tabs;
  return { items: items(tabs?.[0]?.tabRenderer?.content?.musicQueueRenderer?.content?.playlistPanelRenderer?.contents) };
};

export const parseSuggest = (response) => ({
  suggestions: (response.contents ?? [])
    .flatMap((c) => c.searchSuggestionsSectionRenderer?.contents ?? [])
    .map((c) => text(c.searchSuggestionRenderer?.suggestion))
    .filter(Boolean),
});
