// The queue and YouTube's official player behind one small interface.
import { store } from './store.js';
import { findVersion, isVideo } from './versions.js';

const PLAYING = 1;
const PAUSED = 2;
const ENDED = 0;
const BUFFERING = 3;
const UNSTARTED = -1;
const CUED = 5;
const MAX_FAILURES = 3;
const CARRY_ON = 600_000; // away for longer than this, music waits for the listener

const WAKING = 12; // tries, five seconds apart
export const api = async (path, params = {}) => {
  for (let tries = 1; ; tries++) {
    const response = await fetch(`/api/${path}?${new URLSearchParams(params)}`).catch(() => { throw new Error('No connection. Check your internet and try again.'); });
    const body = await response.json().catch(() => null);
    if (body && !response.ok) throw new Error(body.error ?? 'Something went wrong');
    if (body) return body;
    // Not Baaja's answer but the host's own page: the server is still starting.
    if (tries === WAKING) throw new Error('Baaja’s server is not answering. Try again in a minute.');
    await new Promise((done) => setTimeout(done, 5000));
  }
};

// Parts of a video that aren't music, from the SponsorBlock community. Only four letters of a hash are sent,
// so the service never learns which video is playing.
const skippable = async (id) => {
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(id)))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const query = new URLSearchParams({ categories: '["sponsor","selfpromo","interaction","music_offtopic"]', actionTypes: '["skip"]' });
  const response = await fetch(`https://sponsor.ajay.app/api/skipSegments/${hash.slice(0, 4)}?${query}`);
  if (!response.ok) return [];
  return ((await response.json()).find((v) => v.videoID === id)?.segments ?? []).map((s) => s.segment).filter(([from, to]) => to - from >= 1);
};

// Ten seconds of silence. While it loops, Chrome's media keys and "now playing" box belong to Baaja.
const silence = () => {
  const bytes = new Uint8Array(44 + 80_000).fill(128);
  const view = new DataView(bytes.buffer);
  [[0, 0x52494646], [8, 0x57415645], [12, 0x666d7420], [36, 0x64617461]].forEach(([at, v]) => view.setUint32(at, v));
  [[4, 80_036], [16, 16], [24, 8000], [28, 8000], [40, 80_000]].forEach(([at, v]) => view.setUint32(at, v, true));
  [[20, 1], [22, 1], [32, 1], [34, 8]].forEach(([at, v]) => view.setUint16(at, v, true));
  const audio = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
  audio.loop = true;
  return audio;
};

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
// What YouTube is asked to play for a song: the version picked, a working upload, or the song itself.
const source = (song) => song.using?.id ?? song.playId ?? song.id;
const lengthOf = (song) => (song.using ? song.using.duration : null) ?? song.duration ?? 0;

let nextKey = 1;
const entry = (song) => ({ ...song, key: nextKey++ });

const mixed = (list) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

class Player extends EventTarget {
  queue = [];
  index = -1;
  playing = false;
  loading = false;
  shuffle = false;
  smart = false; // shuffled, with similar songs in between
  repeat = 'off';
  position = 0;
  duration = 0;
  muted = false;
  from = '';
  guest = false; // in someone else's room, where only the host picks songs
  #yt = null;
  #ready = null;
  #failures = 0;
  #asked = false; // someone pressed play since the page opened
  #straightOrder = null;
  #tried = new Set();
  #filling = null;
  #skips = [];
  #listen = null; // the play being counted: { song, at, seconds, saved }
  #silence = null;
  #wanted = null; // the video YouTube was last asked for
  #again = null;
  #lastTick = 0;
  #finding = false; // the version to play is being looked up, so YouTube isn't playing this song yet
  #starting = false; // YouTube was asked to play and hasn't begun
  #halted = false; // the listener paused it
  #cutAt = 0; // when it last paused without being asked
  #away = 0; // when the page was left with music on
  #beat = 0; // stands still while a phone has the page asleep

  get song() { return this.queue[this.index] ?? null; }

  stopAfterSong = false;
  syncing = false;

  #tell(what) { this.dispatchEvent(new CustomEvent(what)); }

  get started() { return this.#asked; }

  /** The page was left with music on, which should carry on when the listener is back. */
  get away() { return this.#away > 0; }

  start() {
    this.#ready = new Promise((resolve, reject) => {
      window.onYouTubeIframeAPIReady = () => {
        this.#yt = new YT.Player('yt', {
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          playerVars: { controls: 0, disablekb: 1, iv_load_policy: 3, playsinline: 1, rel: 0, origin: location.origin },
          events: {
            onReady: () => {
              this.#yt.getIframe().tabIndex = -1; // the keyboard doesn't reach YouTube's buttons either, see guardPicture
              this.#yt.setVolume(store.settings.level);
              if (this.muted) this.#yt.mute();
              resolve();
            },
            onStateChange: ({ data }) => this.#onState(data),
            onError: ({ data }) => this.#onError(data),
          },
        });
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => reject(new Error('YouTube\'s player could not load. Check your connection or ad blocker, then reload.'));
      document.head.append(script);
    });
    this.#ready.catch(() => {});

    const saved = store.settings.keepQueue ? store.session : null;
    if (saved?.queue?.length) {
      this.queue = saved.queue.map(entry);
      this.index = Math.min(Math.max(saved.index, 0), this.queue.length - 1);
      this.duration = this.song.duration ?? 0;
      this.from = saved.from ?? '';
      const { song } = this;
      this.#ready.then(async () => {
        const using = await this.#preferred(song).catch(() => undefined);
        if (this.song !== song || this.#asked) return;
        if (using !== undefined) this.#use(song, using);
        this.#show(source(song), this.position, false);
      }).catch(() => {});
      this.#tell('song');
      this.#tell('state');
      this.#tell('queue');
    }
    setInterval(() => this.#tick(), 250);
    addEventListener('pagehide', () => this.#saveListen());
    document.addEventListener('visibilitychange', () => (document.hidden ? this.#left() : this.#back()));
    this.#mediaKeys();
  }

  // Phones pause YouTube's player when the page goes out of sight, some just before saying so.
  #left() {
    this.#saveListen();
    this.#away = !this.#halted && (this.playing || this.loading || Date.now() - this.#cutAt < 1000) ? Date.now() : 0;
  }

  #back() {
    if (Date.now() - this.#away > CARRY_ON) this.#away = 0;
    if (!this.#away) return;
    setTimeout(() => this.#carryOn(), 300);
    setTimeout(() => { this.#away = 0; }, 2000); // word of the pause can come late
  }

  #carryOn() {
    if (!this.#away || document.hidden || this.#finding) return;
    if ([PLAYING, BUFFERING, ENDED].includes(this.#yt?.getPlayerState?.())) return;
    this.#away = 0;
    this.toggle(true);
  }

  #tick() {
    this.#beat = Date.now();
    if (!this.playing) return;
    this.position = this.#yt.getCurrentTime() ?? 0;
    this.duration = this.#yt.getDuration() || this.song?.duration || 0;
    // The video has its own mute button; follow it so ours never shows the wrong state.
    if (this.#yt.isMuted() !== this.muted) {
      this.muted = !this.muted;
      this.#tell('volume');
    }
    const now = Date.now();
    if (this.#listen && now - this.#lastTick < 2000) this.#listen.seconds += (now - this.#lastTick) / 1000;
    this.#lastTick = now;
    if (this.#listen?.seconds >= this.#listen?.saved + 15) this.#saveListen();
    const skip = this.#skips.find(([from, to]) => this.position >= from && this.position < to - 0.5);
    if (skip && !this.guest) {
      this.#skips = this.#skips.filter((s) => s !== skip);
      this.seek(skip[1]);
      this.#say('Skipped a part that isn’t music');
    }
    this.#tell('time');
  }

  // A song counts as played after ten seconds.
  #saveListen() {
    const listen = this.#listen;
    if (!listen || listen.seconds < 10 || listen.seconds === listen.saved) return;
    listen.saved = listen.seconds;
    store.listened(listen.song, listen.at, listen.seconds);
  }

  #mediaKeys() {
    if (!('mediaSession' in navigator)) return;
    const on = (name, action) => { try { navigator.mediaSession.setActionHandler(name, action); } catch { /* not offered here */ } };
    on('play', () => this.toggle(true));
    on('pause', () => this.toggle(false));
    on('nexttrack', () => this.next());
    on('previoustrack', () => this.previous());
    on('seekto', (e) => this.seek(e.seekTime));
    on('seekforward', () => this.seek(this.position + store.settings.seekStep));
    on('seekbackward', () => this.seek(this.position - store.settings.seekStep));
  }

  #announce() {
    // Only Chromium gives the page that loops a sound the media keys; elsewhere this would do nothing useful.
    if (!navigator.userAgentData || !('mediaSession' in navigator)) return;
    const song = this.song;
    if (song) navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: song.artists?.map((a) => a.name).join(', ') ?? '', album: song.album?.name ?? '', artwork: song.thumb ? [{ src: song.thumb, sizes: '400x400' }] : [] });
    navigator.mediaSession.playbackState = this.playing ? 'playing' : 'paused';
    if (this.playing) (this.#silence ??= silence()).play().catch(() => {});
    else if (!this.loading) this.#silence?.pause();
  }

  #onState(state) {
    if (this.#finding) return;
    if (this.#starting && state === PAUSED) return; // still about the song before
    this.#starting = false;
    if (state === ENDED) return this.#ended();
    this.playing = state === PLAYING;
    this.loading = state === BUFFERING;
    if (state === PAUSED && !this.#halted) this.#paused();
    if (state === PLAYING) {
      this.#halted = false;
      this.#failures = 0;
      this.#lastTick = Date.now();
      setTimeout(() => this.#check(), 500);
      if (this.#yt.getPlaybackRate() !== store.settings.rate) this.#yt.setPlaybackRate(store.settings.rate);
      this.#tick();
      const { using } = this.song ?? {};
      if (using && !using.duration && this.duration) {
        using.duration = this.duration;
        this.#tell('song'); // lyrics depend on the length
      }
      const after = this.queue[this.index + 1];
      if (after) this.#preferred(after).catch(() => {});
    }
    // A new song passes through "not started" for a moment; staying there means the browser held it back.
    if (state === UNSTARTED) setTimeout(() => { if (!this.playing && !this.loading) this.#tell('state'); }, 1500);
    if (state === PLAYING || state === PAUSED || state === BUFFERING) {
      this.#announce();
      this.#tell('state');
    }
  }

  #paused() {
    const now = Date.now();
    this.#cutAt = now;
    if (!document.hidden) return this.#carryOn();
    // Paused later on, with the page awake: that was someone, with a headphone button for example.
    if (now - this.#away > 3000 && now - this.#beat < 2500) this.#away = 0;
  }

  #ended() {
    this.#saveListen();
    if (this.stopAfterSong) {
      this.stopAfterSong = false;
      this.playing = this.loading = false;
      this.#announce();
      this.#tell('slept');
      return this.#tell('state');
    }
    if (this.guest) return;
    if (this.repeat === 'one') {
      this.#yt.seekTo(0, true);
      return this.#yt.playVideo();
    }
    this.next();
  }

  // Some owners block playback outside YouTube. Another upload of the same song usually works.
  async #onError(code) {
    const failed = this.song;
    if (!failed || this.#finding) return;
    if (code === 153) return this.#stop('YouTube refused to play here. Open Baaja from its normal web address.');
    if (++this.#failures > MAX_FAILURES) return this.#stop('Several songs in a row would not play. Try something else.');
    if (failed.using) {
      (failed.versions ??= {})[failed.using.video] = Promise.resolve(null);
      failed.using = null;
      return this.#swap(this.position);
    }
    if (!this.#tried.has(failed.key)) {
      this.#tried.add(failed.key);
      const query = `${failed.title} ${failed.artists?.[0]?.name ?? ''}`.trim();
      const found = await api('search', { q: query.slice(0, 120), filter: 'videos' }).catch(() => null);
      if (this.song !== failed) return;
      const other = found?.sections.flatMap((s) => s.items).find((i) => i.type === 'song' && i.id !== failed.id && !this.queue.some((q) => q.playId === i.id));
      if (other) {
        failed.playId = other.id;
        this.#tell('song');
        return this.#show(other.id, 0, this.#asked);
      }
    }
    if (!this.#asked || this.guest) return;
    if (!store.settings.skipBroken) return this.#stop(`“${failed.title}” can't be played here`);
    this.#say(`“${failed.title}” can't be played here, skipping`);
    this.next();
  }

  // Two requests close together can leave YouTube with the first one, so what plays is compared with what was asked for.
  #show(id, at, play = true) {
    this.#wanted = id;
    this.#starting = play;
    if (play) this.#yt.loadVideoById(id, at);
    else this.#yt.cueVideoById(id, at);
  }

  #check() {
    const wanted = this.#wanted;
    const id = this.#yt.getVideoData?.()?.video_id;
    if (!this.playing || !id || !wanted || id === wanted || this.#again === wanted) return;
    this.#again = wanted; // asked for once more, not forever
    this.#yt.loadVideoById(wanted, this.position);
  }

  #stop(message) {
    this.playing = this.loading = this.#finding = false;
    this.#failures = 0;
    this.#say(message);
    this.#announce();
    this.#tell('state');
  }

  #say(message) { this.dispatchEvent(new CustomEvent('say', { detail: message })); }

  async #load(at = 0) {
    this.#saveListen();
    this.#halted = false;
    this.#asked = true;
    const song = this.song;
    this.#listen = { song, at: Date.now(), seconds: 0, saved: 0 };
    this.#skips = [];
    this.position = at;
    this.duration = lengthOf(song);
    this.loading = this.#finding = true;
    this.playing = false;
    if ([PLAYING, BUFFERING].includes(this.#yt?.getPlayerState?.())) this.#yt.pauseVideo();
    this.#tell('song');
    this.#tell('state');
    this.#tell('queue');
    store.played(song);
    this.#save();
    try {
      await this.#ready;
    } catch (error) {
      return this.#stop(error.message);
    }
    const using = await Promise.race([this.#preferred(song), wait(5000)]).catch(() => undefined);
    if (this.song !== song) return;
    if (using !== undefined) this.#use(song, using);
    this.#findSkips(song);
    this.#finding = false;
    this.#show(source(song), this.position, this.loading); // it may have been moved or paused meanwhile
    if (this.index >= this.queue.length - 1 && this.repeat === 'off') this.#keepGoing();
  }

  #findSkips(song) {
    this.#skips = [];
    const id = source(song);
    if (store.settings.sponsor && isVideo(song)) skippable(id).then((s) => { if (this.song === song && source(song) === id) this.#skips = s; }, () => {});
  }

  // The version to play for this song as music or video: null is the song itself, undefined means there is none.
  async #version(song, video) {
    if (isVideo({ ...song, using: null }) === video) return null;
    song.versions ??= {};
    song.versions[video] ??= findVersion(song, video, api).catch((error) => { delete song.versions[video]; throw error; });
    return (await song.versions[video]) ?? undefined;
  }

  // The same for the choice made in the player, or undefined when the song already fits it.
  async #preferred(song) {
    const { form } = store.settings;
    if (form === 'listed' || this.guest || song.type === 'episode' || isVideo(song) === (form === 'video')) return undefined;
    return this.#version(song, form === 'video');
  }

  #use(song, using) {
    song.using = using;
    song.key = nextKey++; // to a room this is a different song
    this.duration = lengthOf(song);
    this.#tell('song');
    this.#tell('queue');
  }

  // Carries on with another version of the current song.
  #swap(at) {
    const { song } = this;
    const on = this.playing || this.loading;
    this.#use(song, song.using);
    this.position = this.duration && at > this.duration - 5 ? 0 : at;
    this.#findSkips(song);
    if (!on) return this.#show(source(song), this.position, false);
    this.loading = true;
    this.playing = false;
    this.#tell('state');
    this.#show(source(song), this.position);
  }

  /** Plays this song, and the ones after it, as 'music' or 'video'. */
  async setForm(form) {
    const { song } = this;
    if (!song || !this.#yt?.loadVideoById || this.#blocked()) return;
    const video = form === 'video';
    store.set({ form }); // also when this song has no such version: the next ones may
    if (isVideo(song) !== video) {
      let using;
      try {
        using = await this.#version(song, video);
      } catch (error) {
        return this.#say(error.message);
      }
      if (this.song !== song) return;
      if (using === undefined) return this.#say(video ? 'No music video found for this song' : 'No music-only version found for this video');
      song.using = using;
      this.#swap(this.position);
    }
  }

  #save() { store.saveSession(this.queue, this.index, this.from); }

  // Similar songs follow the last one, so music doesn't stop.
  #keepGoing() {
    if (!store.settings.similar || this.guest || this.song.type === 'episode') return Promise.resolve();
    this.#filling ??= this.#addSimilar().finally(() => { this.#filling = null; });
    return this.#filling;
  }

  async #addSimilar() {
    const seed = this.song;
    const { similar: like } = await import('./similar.js');
    const items = await like(seed).catch(() => []);
    if (!this.queue.includes(seed)) return;
    const have = new Set(this.queue.map((s) => s.id));
    const similar = store.allowed(items).filter((s) => !have.has(s.id)).map(entry);
    this.queue.push(...similar);
    if (this.#straightOrder) this.#straightOrder = [...this.#straightOrder, ...similar];
    this.#save();
    this.#tell('queue');
  }

  #blocked() {
    if (this.guest) this.#say('The host picks the songs in this room');
    return this.guest;
  }

  /** Plays a list. [start] is where in the first song to begin, in seconds. */
  play(songs, at = 0, { shuffle = this.shuffle, from = '', start = 0 } = {}) {
    if (!songs.length || this.#blocked()) return;
    this.from = from;
    this.queue = songs.map(entry);
    this.index = at;
    this.#straightOrder = null;
    this.shuffle = this.smart = false;
    if (shuffle) {
      if (at < 0) this.index = Math.floor(Math.random() * songs.length);
      const first = this.song;
      this.#straightOrder = this.queue;
      this.queue = [first, ...mixed(this.queue.filter((s) => s !== first))];
      this.index = 0;
      this.shuffle = true;
    }
    this.#load(start);
  }

  /** Follows the host of a room: the song, what comes after it, and where it is. */
  follow(song, ahead, seconds) {
    this.queue = [song, ...ahead].map(entry);
    this.index = 0;
    this.from = 'Listen Together';
    this.#load(seconds);
  }
  followQueue(ahead) {
    this.queue = [...this.queue.slice(0, this.index + 1), ...ahead.map(entry)];
    this.#queueChanged();
  }

  jump(index) {
    if (this.#blocked()) return;
    this.index = index;
    this.#load();
  }

  async next() {
    const last = this.song;
    if (!last || this.#blocked()) return;
    if (this.index + 1 >= this.queue.length && this.repeat === 'off') {
      await this.#keepGoing();
      if (this.song !== last) return; // something else was picked while waiting
    }
    if (this.index + 1 < this.queue.length) return this.jump(this.index + 1);
    if (this.repeat === 'all') return this.jump(0);
    this.playing = this.loading = false;
    this.#announce();
    this.#tell('state');
  }

  previous() {
    if (this.#blocked()) return;
    if (this.position > 4 || this.index <= 0) return this.seek(0);
    this.jump(this.index - 1);
  }

  /** Plays or pauses; [on] picks which, otherwise it switches. */
  toggle(on = !this.playing && !this.loading) {
    this.#halted = !on;
    if (!on) this.#away = 0;
    if (on && this.song && !this.#asked && !this.#wanted && !this.guest) return void this.#load(this.position);
    if (this.#finding) {
      this.loading = on;
      return this.#tell('state');
    }
    if (!this.song || !this.#yt?.playVideo) return;
    this.#asked = true;
    this.#starting = false;
    this.#listen ??= { song: this.song, at: Date.now(), seconds: 0, saved: 0 };
    if (!on) this.#yt.pauseVideo();
    else this.#yt.playVideo();
    this.#tell('state');
  }

  seek(seconds) {
    if (!this.song || (this.guest && !this.syncing && this.#blocked())) return;
    this.position = Math.max(0, Math.min(seconds, this.duration || seconds));
    // Before it has played, YouTube takes a jump as "play", so the start is moved instead.
    const waiting = !this.#asked || this.#yt?.getPlayerState?.() === CUED;
    if (this.#finding || !this.#wanted) { /* it starts from here once it's found */ }
    else if (waiting) this.#show(source(this.song), this.position, false);
    else this.#yt?.seekTo?.(this.position, true);
    this.#tell('seek');
    this.#tell('time');
  }

  setVolume(volume) {
    const level = Math.max(0, Math.min(100, volume));
    this.#yt?.setVolume?.(level);
    if (level && this.muted) this.toggleMute();
    store.set({ level });
    this.#tell('volume');
  }

  /** Quieter for a moment without changing the saved volume; 1 is normal. */
  dim(share) { this.#yt?.setVolume?.(Math.round(store.settings.level * share)); }

  setRate(rate) {
    store.set({ rate });
    this.#yt?.setPlaybackRate?.(rate);
    this.#tell('state');
  }

  toggleMute() {
    this.muted = !this.muted;
    this.muted ? this.#yt?.mute?.() : this.#yt?.unMute?.();
    this.#tell('volume');
  }

  toggleShuffle() {
    this.shuffle = !this.shuffle;
    const done = this.queue.slice(0, this.index + 1);
    const ahead = this.queue.slice(this.index + 1);
    if (this.shuffle) {
      this.#straightOrder = this.queue;
      this.queue = [...done, ...mixed(ahead)];
    } else if (this.#straightOrder) {
      // Back to the list as it was, without songs removed since; songs added since stay right after this one.
      const { song } = this;
      const here = new Set(this.queue);
      const before = new Set(this.#straightOrder);
      const straight = this.#straightOrder.filter((s) => here.has(s));
      if (!before.has(song)) straight.unshift(song);
      this.index = straight.indexOf(song);
      this.queue = straight.toSpliced(this.index + 1, 0, ...ahead.filter((s) => !before.has(s)));
      this.#straightOrder = null;
    }
    this.#queueChanged();
  }

  /** Off, shuffled, shuffled with similar songs in between, and off again. */
  async cycleShuffle() {
    if (this.#blocked()) return;
    if (!this.shuffle || !this.song || this.smart) {
      const ahead = this.queue.slice(this.index + 1);
      if (this.smart) this.queue = [...this.queue.slice(0, this.index + 1), ...ahead.filter((s) => !s.mixed)];
      this.smart = false;
      return this.toggleShuffle();
    }
    this.smart = true;
    this.#tell('state');
    const seed = this.song;
    const { similar: like } = await import('./similar.js');
    const items = await like(seed).catch(() => []);
    if (!this.smart || !this.queue.includes(seed)) return;
    const have = new Set(this.queue.map((s) => s.id));
    const fresh = store.allowed(items).filter((s) => !have.has(s.id));
    const done = this.queue.slice(0, this.index + 1);
    const ahead = this.queue.slice(this.index + 1);
    const out = [];
    for (let i = 0; i < Math.max(ahead.length, 1); i++) {
      if (ahead[i]) out.push(ahead[i]);
      if ((i % 3 === 2 || i === ahead.length - 1 || !ahead.length) && fresh.length) out.push(entry({ ...fresh.shift(), mixed: true }));
    }
    this.queue = [...done, ...out];
    this.#queueChanged();
    this.#say(out.some((s) => s.mixed) ? 'Similar songs are mixed in' : 'No similar songs found right now');
  }

  cycleRepeat() {
    this.repeat = { off: 'all', all: 'one', one: 'off' }[this.repeat];
    this.#tell('state');
  }

  playNext(...songs) { this.#insert(songs, this.index + 1); }
  add(...songs) { this.#insert(songs, this.queue.length); }

  #insert(songs, at) {
    if (this.#blocked()) return;
    if (!this.song) return this.play(songs);
    if (store.settings.noDuplicates) {
      const ids = new Set(songs.map((s) => s.id).filter((id) => id !== this.song.id));
      const before = this.queue.slice(0, at).filter((s) => s !== this.song && ids.has(s.id)).length;
      const current = this.song;
      this.queue = this.queue.filter((s) => s === current || !ids.has(s.id));
      this.index = this.queue.indexOf(current);
      at -= before;
    }
    this.queue.splice(at, 0, ...songs.map(entry));
    this.#queueChanged();
  }

  /** Puts a queued song at another place, counted from the start of what's up next. */
  move(key, to) {
    const at = this.queue.findIndex((s) => s.key === key);
    if (at <= this.index || this.#blocked()) return;
    const [song] = this.queue.splice(at, 1);
    this.queue.splice(this.index + 1 + Math.max(0, to), 0, song);
    this.#queueChanged();
  }

  clearAhead() {
    if (this.#blocked()) return;
    this.queue = this.queue.slice(0, this.index + 1);
    this.#queueChanged();
  }

  remove(key) {
    const at = this.queue.findIndex((s) => s.key === key);
    if (at < 0 || at === this.index || this.#blocked()) return;
    this.queue.splice(at, 1);
    if (at < this.index) this.index--;
    this.#queueChanged();
  }

  #queueChanged() {
    this.#save();
    this.#tell('queue');
    this.#tell('state');
  }
}

export const player = new Player();
