// Asks Shazam which song a sound fingerprint belongs to. Only the fingerprint is sent, never the recording.
import { randomUUID } from 'node:crypto';

export const recognize = async (signature, ms, fetch) => {
  const timestamp = Math.floor(Date.now() / 1000);
  const url = `https://amp.shazam.com/discovery/v5/en/US/android/-/tag/${randomUUID().toUpperCase()}/${randomUUID()}?sync=true&webv3=true&sampling=true&connected=&shazamapiversion=v3&sharehub=true&video=v3`;
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Content-Language': 'en_US', 'User-Agent': 'Baaja' },
    body: JSON.stringify({ geolocation: { altitude: 0, latitude: 0, longitude: 0 }, signature: { samplems: ms, timestamp, uri: signature }, timestamp, timezone: 'UTC' }),
    signal: AbortSignal.timeout(15_000),
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Shazam answered ${response.status}`);
  const { track } = await response.json();
  return track ? { title: track.title, artist: track.subtitle, thumb: track.images?.coverart ?? null, genre: track.genres?.primary ?? null } : null;
};
