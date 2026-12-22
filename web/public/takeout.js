// Reads the watch history file people can download from Google Takeout. It is read here and sent nowhere.
const TOPIC = / - Topic$/;

const videoId = (url) => {
  try {
    const { hostname, searchParams } = new URL(url);
    const id = searchParams.get('v');
    return /(^|\.)youtube\.com$/.test(hostname) && /^[\w-]{11}$/.test(id) ? id : null;
  } catch {
    return null;
  }
};

/** Plays from the file as { song, at }, music apart from other videos. Throws a readable message for a wrong file. */
export const readHistory = (text) => {
  if (/^\s*</.test(text)) throw new Error('That is the HTML version. In Google Takeout, change History from HTML to JSON and export again.');
  if (text.startsWith('PK')) throw new Error('That is the zip file. Open it first, then choose watch-history.json inside.');
  let entries;
  try {
    entries = JSON.parse(text.replace(/^\ufeff/, ''));
  } catch {
    throw new Error('That file could not be read. Choose watch-history.json from Google Takeout.');
  }
  if (!Array.isArray(entries)) throw new Error('That is not a YouTube history file. Choose watch-history.json from Google Takeout.');
  const music = [];
  const videos = [];
  for (const entry of entries) {
    const id = videoId(entry?.titleUrl);
    const at = Date.parse(entry?.time);
    const channel = entry?.subtitles?.[0];
    const title = String(entry?.title ?? '').replace(/^Watched\s+/, '');
    // Ads count as "watched" too, and removed videos only leave their address behind.
    if (!id || !at || !channel?.name || !title || title.startsWith('http') || entry.details?.some((d) => /Google Ads/.test(d?.name))) continue;
    const name = String(channel.name);
    const isSong = TOPIC.test(name);
    const artist = channel.url?.match(/\/channel\/(UC[\w-]{22})/)?.[1];
    const song = { type: 'song', id, title, artists: [{ name: name.replace(TOPIC, ''), ...(artist && { id: artist }) }], thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`, video: !isSong };
    (isSong || entry.header === 'YouTube Music' ? music : videos).push({ song, at });
  }
  return { music, videos };
};
