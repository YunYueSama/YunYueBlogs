'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
import { emptyLyrics, type PublicTrack, type Quality, type LyricSet } from './music-types';
import { addressPath, playbackAddress, prepareOnEntry, preparePlayback, watchNativeBuffer, type Address } from './prepare-playback';
import { mediaAddress, verifiedDestination } from './original-playback';
import { bufferRelay } from './relay-buffer';
import { coverImage } from './track-art';

type PlayMode = 'loop' | 'single' | 'shuffle';
type Phase = 'loading-playlist' | 'idle' | 'resolving-track' | 'playing' | 'error';
const queueKey = 'yunyue:music-order:v1';
const storageKey = 'yunyue:music-state:v2';

// Only progress readouts need timeupdate. Keep the playlist, backdrop, article
// and open settings out of that render loop, even with several players mounted.
function playbackClock() {
  const listeners = new Set<() => void>();
  let position = 0;
  return {
    read: () => position,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    update(seconds: number) {
      if (seconds === position) return;
      position = seconds;
      for (const notify of listeners) notify();
    },
  };
}
const zero = () => 0;
const inactive = () => () => {};

type Model = {
  volume: number;
  muted: boolean;
  mode: PlayMode;
  setVolume: (level: number) => void;
  toggleMute: () => void;
  changeMode: (mode: PlayMode) => void;
  tracks: PublicTrack[];
  moveTrack: (from: string, to: string) => void;
  order: string[];
  saveOrder: (ids: string[]) => void;
  track?: PublicTrack;
  phase: Phase;
  message: string;
  clock: ReturnType<typeof playbackClock>;
  bitrate: string;
  getPlaybackPosition: () => number;
  duration: number;
  lyrics: LyricSet;
  lyricState: 'loading' | 'ready' | 'error';
  play: (id?: string) => void;
  toggle: () => void;
  next: (direction?: number) => void;
  seek: (seconds: number) => void;
  refreshLyrics: () => void;
  refreshSource: () => void;
  prepareTrack: (id?: string, immediate?: boolean) => void;
  setLyricsVisible: (visible: boolean) => void;
};
const PlayerContext = createContext<Model | undefined>(undefined);
// Navigation only needs an intent handler, not the player's time updates.
const MusicIntent = createContext<() => void>(() => {});
export const useMusicIntent = () => useContext(MusicIntent);
export function usePlayer() {
  const context = useContext(PlayerContext);
  if (!context) throw new Error('PlayerProvider is required.');
  return context;
}
export function usePlaybackTime(enabled = true) {
  const { clock } = usePlayer();
  return useSyncExternalStore(enabled ? clock.subscribe : inactive, enabled ? clock.read : zero, zero);
}
export function PlayerProvider({
  children,
  tracks: catalog,
  defaultQuality,
}: {
  children: ReactNode;
  tracks: PublicTrack[];
  defaultQuality: Quality;
}) {
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(queueKey) || '[]');
      if (Array.isArray(saved)) setOrder(saved.filter(id => typeof id === 'string'));
    } catch { /* Storage is optional. */ }
  }, []);
  const tracks = useMemo(() => {
    if (!order.length) return catalog;
    const remaining = new Map(catalog.map(track => [track.id, track]));
    const sorted: PublicTrack[] = [];
    for (const id of order) {
      const track = remaining.get(id);
      if (track) { sorted.push(track); remaining.delete(id); }
    }
    return [...sorted, ...remaining.values()];
  }, [catalog, order]);

  const saveOrder = useCallback((ids: string[]) => {
    setOrder(ids);
    try {
      if (ids.length) localStorage.setItem(queueKey, JSON.stringify(ids));
      else localStorage.removeItem(queueKey);
    } catch { /* Keep the order for this session. */ }
  }, []);
  const moveTrack = useCallback((from: string, to: string) => {
    const ids = tracks.map(t => t.id);
    const start = ids.indexOf(from), end = ids.indexOf(to);
    if (start < 0 || end < 0 || start === end) return;
    ids.splice(start, 1);
    ids.splice(end, 0, from);
    saveOrder(ids);
  }, [tracks,saveOrder]);
  const audioRef = useRef<HTMLAudioElement>(null);
  const selected = useRef(tracks[0]?.id || '');
  const [id, setId] = useState(selected.current);
  const [phase, setPhase] = useState<Phase>('loading-playlist');
  const [message, setMessage] = useState('');
  const [clock] = useState(playbackClock);
  const [bitrate, setBitrate] = useState('');
  const [duration, setDuration] = useState(0);
  const [volume, writeVolume] = useState(1);
  const [muted, writeMuted] = useState(false);
  const [mode, selectMode] = useState<PlayMode>('loop');
  const modeRef = useRef<PlayMode>('loop');
  const [lyrics, setLyrics] = useState<LyricSet>(emptyLyrics);
  const [lyricState, setLyricState] = useState<Model['lyricState']>(id ? 'loading' : 'ready');
  const [lyricVersion, refresh] = useState(0);
  const [lyricsVisible, setLyricsVisible] = useState(false);
  const lyricCache = useRef(new Map<string, LyricSet>());
  const lyricRequest = useRef<AbortController | null>(null);
  const mediaTrackId = useRef<string | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const loaded = useRef('');
  const relay = useRef<{ close: () => void; resumeNative: () => void } | null>(null);
  const resumeAt = useRef(0);
  const getPlaybackPosition = useCallback(() => {
    const audio = audioRef.current;
    return audio && audio.readyState >= 1 ? audio.currentTime : resumeAt.current;
  }, []);
  const wantsPlayback = useRef(false);
  const sourceRecovery = useRef<'renew' | 'fallback' | 'account' | 'kugou' | null>(null);
  const startupTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const recoverBackup = useRef<((failed: boolean) => void) | null>(null);
  const heardPlayback = useRef(false);
  const compatibleTrack = useRef('');
  const preparedRefresh = useRef<{signature:string;address:string} | null>(null);
  const recoverMedia = useRef<() => boolean>(()=>false);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const index = tracks.findIndex((t) => t.id === id);
  const track = tracks[index];
  const musicPage = usePathname() === '/music';

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      const saved = JSON.parse(sessionStorage.getItem(storageKey) || '{}');
      const prior =
        typeof saved.songId === 'string' && saved.songId
          ? catalog.find((row) => row.id === saved.songId || row.legacyKey === saved.songId)
          : undefined;
      if (prior) {
        selected.current = prior.id;
        setId(prior.id);
        if (Number.isFinite(saved.currentTime) && saved.currentTime >= 0) {
          resumeAt.current = saved.currentTime;
          clock.update(saved.currentTime);
        }
      }
      if (typeof saved.volume === 'number' && saved.volume >= 0 && saved.volume <= 1)
        audio.volume = saved.volume;
      audio.muted = saved.muted === true;
      if (['loop', 'single', 'shuffle'].includes(saved.mode)) {
        modeRef.current = saved.mode;
        selectMode(saved.mode);
      }
      writeVolume(audio.volume);
      writeMuted(audio.muted);
    } catch {
      /* Storage can be unavailable in private browsing. */
    }
    setPhase('idle');
    function save() {
      const current = catalog.find((t) => t.id === selected.current);
      if (!current) return;
      try {
        sessionStorage.setItem(
          storageKey,
          JSON.stringify({
            songId: current.legacyKey || current.id,
            currentTime: audio!.currentTime || resumeAt.current,
            volume: audio!.volume,
            muted: audio!.muted,
            mode: modeRef.current,
          }),
        );
      } catch {
        /* Playback works without persistence. */
      }
    }
    window.addEventListener('pagehide', save);
    audio.addEventListener('pause', save);
    let savedWindow = -1;
    const saveProgress = () => {
      const bucket = Math.floor(audio.currentTime / 5);
      if (bucket !== savedWindow && audio.readyState > 0 && !audio.paused) {
        savedWindow = bucket;
        save();
      }
    };
    audio.addEventListener('timeupdate',saveProgress);
    return () => {
      clearTimeout(startupTimer.current);
      request.current?.abort();
      relay.current?.close();
      relay.current = null;
      window.removeEventListener('pagehide', save);
      audio.removeEventListener('pause', save);
      audio.removeEventListener('timeupdate',saveProgress);
    };
  }, [catalog, clock]);

  useEffect(() => {
    if (!musicPage || wantsPlayback.current || !track?.adjustable || selected.current !== track.id ||
        loaded.current === track.id + '@' + defaultQuality) return;
    const preparation = preparePlayback(addressPath(track.id, defaultQuality));
    if (!preparation) return;
    // Warm only the selected track's verified origin. No tickets, paths or media in the hint.
    let disposed = false;
    let hint: HTMLLinkElement | undefined;
    void preparation.result.then(async response => {
      if (!response?.ok) return;
      const data = await response.clone().json().catch(() => null);
      if (typeof data?.url !== 'string' || mediaAddress(data.url, location.origin) !== data.url) return;
      const target = verifiedDestination(data.url);
      if (!target || disposed || wantsPlayback.current || document.hidden ||
          document.head.querySelector('link[rel="preconnect"][href="' + target.origin + '"]')) return;
      hint = document.createElement('link');
      hint.rel = 'preconnect';
      hint.href = target.origin;
      document.head.append(hint);
    });
    return () => { disposed = true; hint?.remove(); };
  }, [musicPage, track, tracks, defaultQuality]);
  useEffect(() => () => clearTimeout(hoverTimer.current), []);
  useEffect(() => {
    if (phase !== 'playing' || mode !== 'loop' || tracks.length < 2) return;
    const upcoming = tracks[(index + 1) % tracks.length];
    if (!upcoming.adjustable) return;
    // Metadata expires long before an ordinary song ends. Wait for the actual
    // clock (including seeks) and never fetch the next recording's audio.
    const audio = audioRef.current!;
    const prepareNext = () => {
      if (audio.paused || audio.seeking || audio.currentTime < 1.2 ||
          !Number.isFinite(audio.duration) || audio.duration - audio.currentTime > 14) return;
      if (preparePlayback(addressPath(upcoming.id, defaultQuality))) unsubscribe();
    };
    const unsubscribe = clock.subscribe(prepareNext);
    prepareNext();
    return unsubscribe;
  }, [phase, mode, index, tracks, defaultQuality, clock]);
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (phase === 'playing' && track && track.id !== mediaTrackId.current) {
      const cover = coverImage(track);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.title, artist: track.artist, album: track.album,
        artwork: cover ? [{ src: cover }] : [],
      });
      mediaTrackId.current = track.id;
    }
    navigator.mediaSession.playbackState = phase === 'playing' ? 'playing' : 'paused';
  }, [track,phase]);

  useEffect(() => () => {
    lyricRequest.current?.abort();
    lyricRequest.current = null;
  }, [id]);
  useEffect(() => {
    if (!id || (!lyricsVisible && phase !== 'playing')) return;
    const cached = lyricCache.current.get(id);
    if (cached) {
      setLyrics(cached);
      setLyricState('ready');
      return;
    }
    // Pausing or briefly closing the lyrics keeps this song's lookup. Selecting a
    // different recording (or unmounting the player) cancels it in the effect above.
    if (lyricRequest.current) return;
    const abort = new AbortController();
    lyricRequest.current = abort;
    setLyrics(emptyLyrics);
    setLyricState('loading');
    async function getLyrics() {
      try {
        const early = window.yunyueMistLyrics;
        delete window.yunyueMistLyrics;
        let value = early?.id === id ? await early.result : null;
        if (!value) {
          abort.signal.throwIfAborted();
          const response = await fetch('/api/music/' + encodeURIComponent(id) + '?part=lyrics', {
            signal: abort.signal,
          });
          if (!response.ok) throw new Error();
          value = (await response.json()) as LyricSet;
        }
        if (!abort.signal.aborted && selected.current === id) {
          // A provider may have no match on the first lookup. Never pin a
          // negative result for the lifetime of this player.
          if (value.original?.trim() || value.translation?.trim()) {
            if (lyricCache.current.size >= 8)
              lyricCache.current.delete(lyricCache.current.keys().next().value!);
            lyricCache.current.set(id, value);
          }
          setLyrics(value);
          setLyricState('ready');
        }
      } catch {
        if (!abort.signal.aborted && selected.current === id) setLyricState('error');
      } finally {
        if (lyricRequest.current === abort) lyricRequest.current = null;
      }
    }
    void getLyrics();
  }, [id, lyricsVisible || phase === 'playing', lyricVersion]);

  const start = useCallback(
    async (target?: string, force = false, recovery?: 'renew' | 'fallback' | 'account' | 'kugou' | 'stall', autoplay = true, resolved?: Address) => {
      const audio = audioRef.current;
      const item = tracks.find((t) => t.id === (target || selected.current));
      if (!audio || !item) return;
      const selectedAt = performance.now();
      clearTimeout(startupTimer.current);
      recoverBackup.current = null;
      heardPlayback.current = false;
      clearTimeout(hoverTimer.current);
      const changed = selected.current !== item.id;
      request.current?.abort();
      const controller = new AbortController();
      request.current = controller;
      wantsPlayback.current = autoplay;
      if (changed) {
        preparedRefresh.current = null;
        compatibleTrack.current = '';
        selected.current = item.id;
        setId(item.id);
        resumeAt.current = 0;
        clock.update(0);
        setDuration(0);
        setLyrics(emptyLyrics);
        setLyricState('loading');
      }
      const preferred = item.adjustable ? defaultQuality : item.quality;
      const compatible = item.adjustable && preferred === 'lossless' &&
        (compatibleTrack.current === item.id || !audio.canPlayType('audio/flac'));
      const intended = compatible ? 'high' : preferred;
      const signature = item.id + '@' + preferred;
      if (changed || force || loaded.current !== signature || audio.error) {
        sourceRecovery.current = null;
        loaded.current = '';
        relay.current?.close();
        relay.current = null;
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        setPhase('resolving-track');
        setMessage('');
        setBitrate('');
        try {
          const api = addressPath(item.id, intended);
          let path = api;
          if (recovery === 'account' || recovery === 'kugou') path = api + '&provider=' + recovery;
          else if (recovery === 'renew' || force) path = api + '&renewal=' + Date.now();
          else if (preparedRefresh.current?.signature === signature) path = preparedRefresh.current.address;
          if (controller.signal.aborted) return;
          if (!autoplay) {
            // A paused refresh prepares the new address now but never gives the audio element
            // a source until the reader presses play.
            preparedRefresh.current = {signature,address:path};
            const preparation = preparePlayback(path, true);
            const response = await preparation?.result;
            if (controller.signal.aborted) return;
            if (!response?.ok) throw new Error('当前音源未能刷新，请重试或换一首。');
            setPhase('idle');
            return;
          }
          preparedRefresh.current = null;
          const data = resolved ?? await playbackAddress(path, controller.signal, api);
          if (controller.signal.aborted || !wantsPlayback.current) return;
          // Show only the resolved rate. The requested preset is not proof of a bitrate.
          if (typeof data.quality === 'string' && /^(128|192|320) kbps$/.test(data.quality))
            setBitrate(data.quality);
          sourceRecovery.current = recovery === 'stall' ? null : data.fallback === 'account' || data.fallback === 'kugou'
            ? data.fallback : data.original ? (data.url !== data.original ? 'renew' : 'fallback') : null;
          const url = mediaAddress(data.url, location.origin);
          if (!resumeAt.current && url.startsWith('/public/music/stream?') && data.quality === '320 kbps' &&
              data.durationMs && typeof MediaSource !== 'undefined' && MediaSource.isTypeSupported('audio/mpeg')) {
            const resumeNative = () => {
              resumeAt.current = audio.currentTime || resumeAt.current;
              relay.current?.close();
              relay.current = null;
              // Only reuse this ticket, never resolve a different recording on a seek.
              if (wantsPlayback.current) void start(item.id, true, undefined, true, { url, quality: data.quality });
              else audio.src = url;
            };
            const close = bufferRelay(audio, url, data.durationMs, resumeNative, (message) => {
              relay.current?.close();
              relay.current = null;
              wantsPlayback.current = false;
              loaded.current = '';
              audio.pause();
              setPhase('error');
              setMessage(message);
            });
            relay.current = { close, resumeNative };
          } else {
            audio.src = url;
          }
          loaded.current = signature;
        } catch (err) {
          if (!controller.signal.aborted) {
            wantsPlayback.current = false;
            setPhase('error');
            setMessage(err instanceof Error ? err.message : '取址失败，请重试或切歌。');
          }
          return;
        }
      }
      try {
        setPhase('resolving-track');
        const backupProvider = sourceRecovery.current;
        // Count address resolution in the first-play budget. Give a slow but
        // healthy direct stream a head start before preparing recovery metadata.
        const startupDelay = Math.max(650, Math.min(1200, 1850 - (performance.now() - selectedAt)));
        if (backupProvider === 'account' || backupProvider === 'kugou') {
          // Keep buffering the direct source while obtaining backup metadata. A late
          // response must not interrupt playback, a newer selection, or a user pause.
          let backup: Promise<Address> | undefined;
          let handling = false;
          let mediaFailed = false;
          const recover = async (failed: boolean) => {
            mediaFailed ||= failed;
            if (handling || controller.signal.aborted || !wantsPlayback.current) return;
            handling = true;
            if (failed && heardPlayback.current) backup = undefined;
            backup ??= playbackAddress(addressPath(item.id, intended) + '&provider=' + backupProvider,
              AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]));
            try {
              const replacement = await backup;
              if (controller.signal.aborted || !wantsPlayback.current) return;
              if (!mediaFailed && heardPlayback.current) { backup = undefined; return; }
              if (audio.currentTime) resumeAt.current = audio.currentTime;
              void start(item.id, true, backupProvider, true, replacement);
            } catch (error) {
              if (controller.signal.aborted || !wantsPlayback.current) return;
              if (!mediaFailed) {
                // Backup can fail before the direct connection finishes its handshake.
                // Give that connection time to play, but keep a bounded exit for a dead CDN.
                clearTimeout(startupTimer.current);
                if (!heardPlayback.current)
                  startupTimer.current = setTimeout(() => recover(true), 6000);
                else backup = undefined;
                return;
              }
              clearTimeout(startupTimer.current);
              wantsPlayback.current = false;
              audio.pause();
              loaded.current = '';
              setPhase('error');
              setMessage(error instanceof Error ? error.message : '备用音源暂时无法连接，请重试。');
            } finally {
              handling = false;
            }
          };
          recoverBackup.current = recover;
          startupTimer.current = setTimeout(() => recover(false), startupDelay);
        }
        if (!relay.current) {
          // Native playback (including iOS) can run out of data after 'playing'
          // without raising 'error'. Keep it alive while checking the same song.
          const alternate = backupProvider === 'account' || backupProvider === 'kugou';
          const path = () => addressPath(item.id, intended) +
            (alternate ? '&provider=' + backupProvider : '&renewal=' + Date.now());
          watchNativeBuffer(audio, controller.signal, recovery === 'stall',
            item.adjustable || alternate ? path : undefined,
            (replacement) => {
              if (!heardPlayback.current && mediaAddress(replacement.url, location.origin) === audio.getAttribute('src'))
                return;
              resumeAt.current = audio.currentTime;
              void start(item.id, true, 'stall', true, replacement);
            },
            () => {
              wantsPlayback.current = false;
              loaded.current = '';
              controller.abort();
              audio.pause();
              setPhase('error');
              setMessage('音频缓冲超时，请点播放重试或切换歌曲。');
            },
            !alternate && !force && !resumeAt.current ? startupDelay : undefined,
          );
        }
        await audio.play();
      } catch (err) {
        if (controller.signal.aborted || !wantsPlayback.current) return;
        if (audio.error && recoverMedia.current()) return;
        wantsPlayback.current = false;
        setPhase('error');
        setMessage(
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? '浏览器暂停了自动播放，请再次按播放键。'
            : '当前音频无法播放，请重试或换一首。',
        );
      }
    },
    [tracks, defaultQuality, clock],
  );
  recoverMedia.current = () => {
    const audio = audioRef.current;
    if (!wantsPlayback.current) return false;
    if (relay.current) {
      relay.current.resumeNative();
      return true;
    }
    if (track?.adjustable && defaultQuality === 'lossless' && compatibleTrack.current !== track.id &&
        [3,4].includes(audio?.error?.code || 0)) {
      compatibleTrack.current = track.id;
      if (audio?.currentTime) resumeAt.current = audio.currentTime;
      void start(track.id, true);
      return true;
    }
    const recovery = sourceRecovery.current;
    if (!recovery) return false;
    if ((recovery === 'account' || recovery === 'kugou') && recoverBackup.current) {
      recoverBackup.current(true);
      return true;
    }
    sourceRecovery.current = null;
    if (audio?.currentTime) resumeAt.current = audio.currentTime;
    void start(selected.current, true, recovery);
    return true;
  };
  function refreshSource() {
    const audio = audioRef.current;
    if (!audio || !track) return;
    compatibleTrack.current = '';
    if (audio.currentTime) resumeAt.current = audio.currentTime;
    void start(track.id, true, undefined, wantsPlayback.current || !audio.paused);
  }
  const prepareTrack = useCallback((target?: string, immediate = false) => {
    clearTimeout(hoverTimer.current);
    if (!target) return;
    const item = tracks.find(t=>t.id===target);
    if (!item?.adjustable) return;
    const prepare = () => {
      if (item.id !== selected.current || (!loaded.current && !wantsPlayback.current && !preparedRefresh.current))
        preparePlayback(addressPath(item.id, defaultQuality));
    };
    if (immediate) prepare();
    else hoverTimer.current = setTimeout(prepare, 65);
  }, [tracks, defaultQuality]);
  const prepareCurrent = useCallback(() => prepareTrack(selected.current, true), [prepareTrack]);
  function play(target?: string) {
    // An explicit retry after a failed lookup needs one fresh address. Re-entering
    // the cold-start race here would immediately repeat the same gateway failure.
    const retry = phase === 'error' && !loaded.current && (!target || target === selected.current);
    void start(target, retry);
  }
  function toggle() {
    const audio = audioRef.current;
    if (wantsPlayback.current || (audio && !audio.paused)) {
      clearTimeout(startupTimer.current);
      wantsPlayback.current = false;
      request.current?.abort();
      audio?.pause();
      setPhase('idle');
      return;
    }
    play();
  }
  function setVolume(level: number) {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = Math.min(1, Math.max(0, level));
    audio.muted = false;
    writeVolume(audio.volume);
    writeMuted(false);
  }
  function toggleMute() {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    writeMuted(audio.muted);
  }
  function changeMode(nextMode: PlayMode) {
    modeRef.current = nextMode;
    selectMode(nextMode);
  }
  function next(direction = 1) {
    if (!tracks.length) return;
    const at = tracks.findIndex((t) => t.id === selected.current);
    const offset =
      modeRef.current === 'shuffle' && tracks.length > 1
        ? 1 + Math.floor(Math.random() * (tracks.length - 1))
        : direction;
    void start(tracks[(at + offset + tracks.length) % tracks.length].id);
  }
  function seek(seconds: number) {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds) || seconds < 0) return;
    const seekable = audio.readyState >= 1 && Number.isFinite(audio.duration);
    resumeAt.current = seekable ? Math.min(seconds, audio.duration) : seconds;
    if (seekable) audio.currentTime = resumeAt.current;
    clock.update(resumeAt.current);
  }
  const value: Model = {
    volume,
    muted,
    mode,
    setVolume,
    toggleMute,
    changeMode,
    moveTrack,
    order, saveOrder,
    tracks,
    track,
    phase,
    message,
    clock,
    bitrate,
    getPlaybackPosition,
    duration,
    lyrics,
    lyricState,
    play,
    toggle,
    next,
    refreshSource,
    prepareTrack,
    seek,
    setLyricsVisible,
    refreshLyrics: () => {
      lyricCache.current.delete(id);
      refresh((v) => v + 1);
    },
  };
  return (
    <PlayerContext.Provider value={value}>
      {musicPage && (
        <script
          data-tracks={JSON.stringify(tracks.map((row) => [row.id, row.legacyKey, row.adjustable]))}
          data-quality={defaultQuality}
          dangerouslySetInnerHTML={{ __html: prepareOnEntry }}
        />
      )}
      <audio
        ref={audioRef}
        data-yunyue-audio
        aria-busy={phase === 'resolving-track'}
        preload="none"
        loop={mode === 'single'}
        onLoadedMetadata={(e) => {
          const a = e.currentTarget;
          if (Number.isFinite(a.duration)) {
            setDuration(a.duration);
            if (resumeAt.current > 0)
              a.currentTime = Math.min(resumeAt.current, Math.max(0, a.duration - 0.05));
          }
        }}
        onTimeUpdate={(e) => {
          if (e.currentTarget.readyState > 0) {
            resumeAt.current = e.currentTarget.currentTime;
            clock.update(resumeAt.current);
          }
        }}
        onPlaying={(e) => {
          if (!loaded.current || e.currentTarget.paused) return;
          clearTimeout(startupTimer.current);
          heardPlayback.current = true;
          if (wantsPlayback.current) {
            setPhase('playing');
            setMessage('');
          }
        }}
        onWaiting={(e) => {
          if (wantsPlayback.current && loaded.current && !e.currentTarget.paused && e.currentTarget.readyState < 3)
            setPhase('resolving-track');
        }}
        onPause={(e) => {
          // System media controls and audio focus can pause without a button
          // click. A queued pause on replacement, error or natural end is different.
          const audio = e.currentTarget;
          if (wantsPlayback.current && loaded.current && audio.paused && !audio.ended && !audio.error)
            toggle();
          else if (!wantsPlayback.current) setPhase(current => current === 'error' ? current : 'idle');
        }}
        onEnded={(e) => {
          // An end queued before a manual selection must not skip the new song.
          if (!wantsPlayback.current || !loaded.current || !e.currentTarget.ended) return;
          resumeAt.current = 0;
          next();
        }}
        onError={(e) => {
          if (e.currentTarget.error && loaded.current && wantsPlayback.current) {
            if (recoverMedia.current()) return;
            wantsPlayback.current = false;
            setPhase('error');
            setMessage('音频暂时不可播放，请重试或切换到下一首。');
          }
        }}
      />
      <MusicIntent.Provider value={prepareCurrent}>{children}</MusicIntent.Provider>
    </PlayerContext.Provider>
  );
}
