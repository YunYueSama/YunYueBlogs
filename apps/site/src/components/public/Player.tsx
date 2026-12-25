'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from '@/components/SiteLink';
import { ArrowUpRight, LoaderCircle, Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { usePlaybackTime, usePlayer } from './PlayerProvider';
import { lineAt, parseLyrics } from './lyrics';
import type { PublicTrack } from './music-types';
import { coverImage } from './track-art';

export function Cover({ track, small = false, thumbnail = false, lazy = false, size = 480, onArtwork }: {
  track?: PublicTrack;
  small?: boolean;
  thumbnail?: boolean;
  lazy?: boolean;
  size?: 96 | 256 | 480;
  onArtwork?: (image: HTMLImageElement | null) => void;
}) {
  const [blocked, setBlocked] = useState('');
  const [failed, setFailed] = useState('');
  const picture = useRef<HTMLImageElement>(null);
  // Home and floating controls keep their network-free record. The open playlist uses real thumbnails.
  const src = small && !thumbnail ? '' : coverImage(track, thumbnail ? 96 : size);
  // Only the music stage needs pixel access. A CDN can still serve display-only
  // images when it declines CORS, so retry those once without anonymous mode.
  const anonymous = onArtwork && blocked !== src && /^https:\/\/(?:imge\.kugou\.com|p[1-4]\.music\.126\.net)\//i.test(src);
  useEffect(() => {
    const img = picture.current;
    if (!img || !src) return;
    const loaded = () => onArtwork?.(img);
    const error = () => anonymous ? setBlocked(src) : setFailed(src);
    // Cached and blocked images may finish before hydration.
    if (img.complete) {
      if (img.naturalWidth) loaded();
      else error();
    } else {
      img.addEventListener('load', loaded);
      img.addEventListener('error', error);
    }
    return () => {
      img.removeEventListener('load', loaded);
      img.removeEventListener('error', error);
      onArtwork?.(null);
    };
  }, [src, anonymous, onArtwork]);
  const tone = [...(track?.title || '')].reduce((n, c) => n + c.charCodeAt(0), 0) % 4;
  return (
    <span className={'radio-cover' + (small ? ' small' : '')} data-tone={tone}>
      {src && failed !== src ? (
        <img
          ref={picture}
          key={src + anonymous}
          crossOrigin={anonymous ? 'anonymous' : undefined}
          src={src}
          alt={thumbnail ? '' : (track?.title || '') + ' 封面'}
          width={thumbnail ? 96 : 480}
          height={thumbnail ? 96 : 480}
          loading={thumbnail || lazy ? 'lazy' : 'eager'}
          decoding="async"
          referrerPolicy="no-referrer"
        />
      ) : (
        <span className="radio-record-art" aria-hidden="true">
          <i />
        </span>
      )}
    </span>
  );
}
export function PlayToggle({ className = 'radio-play' }: { className?: string }) {
  const { phase, toggle, track, prepareTrack } = usePlayer();
  const preparing = phase === 'loading-playlist';
  const active = phase === 'playing' || phase === 'resolving-track';
  const label = active ? '暂停播放' : phase === 'error' ? '重新播放' : '播放';
  return (
    <button
      type="button"
      disabled={!track || preparing}
      onPointerEnter={(e) => {
        if (phase === 'idle' && e.pointerType === 'mouse' && !e.buttons) prepareTrack(track?.id);
      }}
      onPointerDown={(e) => {
        if (phase === 'idle' && e.button === 0) prepareTrack(track?.id, true);
      }}
      onPointerLeave={() => prepareTrack()}
      onFocus={(e) => {
        if (phase === 'idle' && e.currentTarget.matches(':focus-visible')) prepareTrack(track?.id);
      }}
      onBlur={() => prepareTrack()}
      onClick={toggle}
      aria-label={preparing ? '播放器准备中' : label}
      className={className}
    >
      {preparing || phase === 'resolving-track' ? (
        <LoaderCircle className="radio-loading-icon" />
      ) : active ? (
        <Pause />
      ) : (
        <Play />
      )}
    </button>
  );
}
export function useCurrentLyric(time: number) {
  const { lyrics } = usePlayer();
  const lines = useMemo(() => parseLyrics(lyrics.original, -(lyrics.offsetMs || 0)), [lyrics]);
  return lines[lineAt(lines, time)]?.text || '';
}

export function HomeRadio() {
  const { track, phase, message, duration, next, prepareTrack } = usePlayer();
  const time = usePlaybackTime();
  const lyric = useCurrentLyric(time);
  return (
    <div
      className="home-radio"
      data-playing={phase === 'playing'}
      onPointerEnter={(event) => {
        if (phase === 'idle' && event.pointerType === 'mouse' && !event.buttons) prepareTrack(track?.id);
      }}
      onPointerLeave={() => prepareTrack()}
    >
      <Link href="/music" className="study-record" aria-label="打开唱片机">
        <Cover track={track} small />
      </Link>
      <div className="home-radio-copy">
        <small>云端旋律</small>
        <strong>{track?.title || '歌单待更新'}</strong>
        {track && <span title={lyric || track.artist}>{lyric || track.artist}</span>}
      </div>
      <div className="home-radio-controls">
        <button type="button" className="shell-icon" aria-label="上一首" disabled={!track} onClick={() => next(-1)}><SkipBack size={15} /></button>
        <PlayToggle />
        <button type="button" className="shell-icon" aria-label="下一首" disabled={!track} onClick={() => next()}><SkipForward size={15} /></button>
      </div>
      <Link href="/music" className="home-radio-link" aria-label="进入音乐页">
        <ArrowUpRight />
      </Link>
      {duration > 0 && (
        <progress
          className="home-radio-progress"
          value={time}
          max={duration}
          aria-label="当前歌曲进度"
        />
      )}
      {phase === 'error' && (
        <span role="status" className="home-radio-error">
          {message}
        </span>
      )}
    </div>
  );
}
