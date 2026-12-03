'use client';

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  Disc3,
  ExternalLink,
  ListMusic,
  LoaderCircle,
  Maximize,
  Minimize,
  Music2,
  Pause,
  Play,
  RefreshCw,
  Repeat1,
  Repeat2,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePlayer } from './PlayerProvider';
import { Cover, PlayToggle } from './Player';
import { coverImage } from './track-art';
import { clock } from './lyrics';
import { MusicComments } from './MusicComments';
import { RadioLyrics } from './RadioLyrics';
import '../../styles/radio.css';

const modes = {
  loop: { name: '列表循环', icon: Repeat2, next: 'single' },
  single: { name: '单曲循环', icon: Repeat1, next: 'shuffle' },
  shuffle: { name: '随机播放', icon: Shuffle, next: 'loop' },
} as const;

function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const buttons = Array.from(
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
  );
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  event.preventDefault();
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? buttons.length - 1
        : (current + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
  buttons[next].click();
  buttons[next].focus();
}

function TrackControls({ fullscreen, fullscreenAvailable, toggleFullscreen }: {
  fullscreen: boolean; fullscreenAvailable: boolean; toggleFullscreen: () => void;
}) {
  const model = usePlayer();
  const { track, phase, time, duration } = model;
  const disabled = !track || phase === 'loading-playlist';
  const mode = modes[model.mode];
  const original = track?.legacyKey?.match(/^netease:(\d+)$/)?.[1];
  return (
    <>
      <div className="music-progress">
        <label className="shell-sr" htmlFor="music-page-progress">
          播放进度
        </label>
        <input
          id="music-page-progress"
          type="range"
          min="0"
          max={duration || 1}
          step=".1"
          value={Math.min(time, duration || 0)}
          disabled={!duration}
          aria-valuetext={clock(time)}
          style={{ '--progress': (duration ? (time / duration) * 100 : 0) + '%' } as CSSProperties}
          onChange={(event) => model.seek(Number(event.currentTarget.value))}
        />
        <div>
          <span>{clock(time)}</span>
          <span>{clock(duration || (track?.durationMs || 0) / 1000)}</span>
        </div>
      </div>
      <div className="music-controls">
        <div className="music-tools">
          <button
            type="button"
            disabled={disabled}
            title={mode.name}
            aria-label={mode.name}
            onClick={() => model.changeMode(mode.next)}
          >
            <mode.icon size={18} />
          </button>
          <button
            type="button"
            disabled={disabled || phase === 'resolving-track'}
            title="刷新音源"
            aria-label="刷新音源"
            onClick={model.refreshSource}
          >
            <RefreshCw size={18} />
          </button>
        </div>
        <div className="music-primary-controls">
          <button
            type="button"
            disabled={disabled}
            aria-label="上一首"
            onClick={() => model.next(-1)}
          >
            <SkipBack size={20} />
          </button>
          <PlayToggle className="radio-play music-play-button" />
          <button type="button" disabled={disabled} aria-label="下一首" onClick={() => model.next()}>
            <SkipForward size={20} />
          </button>
        </div>
        <div className="music-secondary-controls">
          <div className="music-volume">
            <button
              type="button"
              onClick={model.toggleMute}
              aria-label={model.muted ? '取消静音' : '静音'}
            >
              {model.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <input
              aria-label="音量"
              type="range"
              min="0"
              max="1"
              step=".01"
              value={model.muted ? 0 : model.volume}
              style={{ '--progress': (model.muted ? 0 : model.volume) * 100 + '%' } as CSSProperties}
              onChange={(event) => model.setVolume(Number(event.currentTarget.value))}
            />
          </div>
          <button
            type="button"
            className="music-fullscreen-button"
            disabled={!fullscreenAvailable}
            aria-label={fullscreen ? '退出全屏' : '全屏播放'}
            title={!fullscreenAvailable ? '当前浏览器不支持全屏' : fullscreen ? '退出全屏（Esc）' : '全屏播放'}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
          </button>
        </div>
      </div>
      {phase === 'error' && (
        <div className="music-error radio-state" role="status">
          <p>{model.message}</p>
          <div className="music-recovery">
            <button type="button" onClick={() => model.play()}>
              <RefreshCw size={14} />
              重试播放
            </button>
            {original && (
              <a
                href={'https://music.163.com/song?id=' + original}
                target="_blank"
                rel="noreferrer"
              >
                在网易云音乐打开原曲
                <ExternalLink size={13} />
              </a>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function Playlist() {
  const model = usePlayer();
  const [query, setQuery] = useState('');
  const term = query.trim().toLocaleLowerCase();
  const entries = model.tracks
    .map((track, index) => ({ track, index }))
    .filter(({ track }) => (track.title + ' ' + track.artist).toLocaleLowerCase().includes(term));
  if (!model.tracks.length)
    return (
      <div className="music-empty">
        <ListMusic size={28} />
        <strong>歌单暂时为空</strong>
      </div>
    );
  return (
    <div className="music-playlist-panel">
      <label className="music-playlist-search">
        查找歌单
        <input
          aria-label="查找歌单"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder="歌曲或歌手"
        />
      </label>
      <ol className="playlist-list radio-queue">
        {entries.map(({ track, index }) => {
          const current = track.id === model.track?.id;
          return (
            <li key={track.id} className="music-playlist-row">
              <button
                type="button"
                className="music-playlist-track"
                aria-current={current ? 'true' : undefined}
                onPointerEnter={(e) => {
                  if (e.pointerType === 'mouse') model.prepareTrack(track.id);
                }}
                onFocus={() => model.prepareTrack(track.id)}
                onClick={() => model.play(track.id)}
              >
                <span>{String(index + 1).padStart(2, '0')}</span>
                <Cover track={track} small thumbnail />
                <span>
                  <strong>{track.title}</strong>
                  <small>{track.artist}</small>
                </span>
                {current && (model.phase === 'playing' ? <Pause size={16} /> : <Play size={16} />)}
              </button>
            </li>
          );
        })}
      </ol>
      {!entries.length && <p className="music-empty">没有匹配的歌曲</p>}
    </div>
  );
}

export function MusicWorkspace() {
  const { track, phase } = usePlayer();
  const [tab, setTab] = useState<'lyrics' | 'playlist'>('lyrics');
  const stage = useRef<HTMLElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenAvailable, setFullscreenAvailable] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  useEffect(() => {
    setFullscreenAvailable(document.fullscreenEnabled);
    // Esc and browser controls can exit without clicking our button.
    const changed = () => {
      setFullscreen(document.fullscreenElement === stage.current);
      setFullscreenError('');
    };
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  const toggleFullscreen = async () => {
    setFullscreenError('');
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else await stage.current!.requestFullscreen();
    } catch {
      // The browser can refuse fullscreen after a permission or active-tab change.
      setFullscreenError('暂时无法切换全屏，请重试。');
    }
  };
  const cover = coverImage(track);
  const status =
    phase === 'resolving-track'
      ? '正在准备播放'
      : phase === 'playing'
        ? '正在播放'
        : phase === 'loading-playlist'
          ? '正在连接歌单'
          : '私人歌单';
  return (
    <main id="music-room" className="music-room radio-page">
      <header className="radio-masthead">
        <h1>云端旋律</h1>
        <p>给此刻，一段配乐。</p>
      </header>
      <section ref={stage} className="music-page-stage radio-deck" aria-label="播放器">
        {cover && (
          <img
            className="music-page-blur"
            src={cover}
            alt=""
            aria-hidden="true"
            decoding="async"
            referrerPolicy="no-referrer"
          />
        )}
        <div className="music-page-wash" aria-hidden="true" />
        <div className="music-page-grid">
          <div className="music-page-console">
            <div className="music-disc" data-playing={phase === 'playing'}>
              {cover ? <Cover track={track} /> : <Disc3 aria-hidden="true" />}
            </div>
            <div className="music-page-track-heading">
              <span role="status">
                {phase === 'resolving-track' ? (
                  <LoaderCircle size={14} className="radio-loading-icon" />
                ) : (
                  <Music2 size={14} />
                )}{' '}
                {status}
              </span>
              <h2>{track?.title || '云端音乐'}</h2>
              <p>
                {[track?.artist, track?.album].filter(Boolean).join(' · ') || '选择一首歌开始聆听'}
              </p>
            </div>
          </div>
          <section className="music-page-reading" aria-label="音乐详情">
            <div
              className="music-tabs"
              role="tablist"
              aria-label="音乐详情"
              onKeyDown={navigateTabs}
            >
              {(['lyrics', 'playlist'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  id={'music-' + key + '-tab'}
                  role="tab"
                  aria-selected={tab === key}
                  tabIndex={tab === key ? 0 : -1}
                  aria-controls={'music-' + key + '-panel'}
                  onClick={() => setTab(key)}
                >
                  {key === 'lyrics' ? '歌词' : '歌单'}
                </button>
              ))}
            </div>
            <div
              className="music-detail-panel"
              id="music-lyrics-panel"
              role="tabpanel"
              aria-labelledby="music-lyrics-tab"
              hidden={tab !== 'lyrics'}
            >
              <RadioLyrics shown={tab === 'lyrics'} />
            </div>
            <div
              className="music-detail-panel"
              id="music-playlist-panel"
              role="tabpanel"
              aria-labelledby="music-playlist-tab"
              hidden={tab !== 'playlist'}
            >
              {tab === 'playlist' && <Playlist />}
            </div>
          </section>
        </div>
        <div className="music-transport">
          <TrackControls fullscreen={fullscreen} fullscreenAvailable={fullscreenAvailable} toggleFullscreen={toggleFullscreen} />
          {fullscreenError && <p className="music-fullscreen-error" role="status">{fullscreenError}</p>}
        </div>
      </section>
      <MusicComments />
    </main>
  );
}
