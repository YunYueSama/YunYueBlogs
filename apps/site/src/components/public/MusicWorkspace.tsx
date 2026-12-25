'use client';

import {
  memo,
  useLayoutEffect,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  Disc3,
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
  Volume2,
  VolumeX,
  SlidersHorizontal,
  LayoutGrid,
  ArrowDownUp,
  List,
  X,
} from 'lucide-react';
import { usePlaybackTime, usePlayer } from './PlayerProvider';
import { Cover } from './Player';
import { PortraitHanger } from './folia/PortraitHanger';
import { FloatingPlayerControls } from './folia/FloatingPlayerControls';
import { coverImage } from './track-art';
import { clock } from './lyrics';
import { RadioLyrics } from './RadioLyrics';
import {
  lyricStyles,
  musicBackgrounds,
  backgroundDefaults,
  boundedBackground,
  type BackgroundTuning,
  type LyricStyle,
  type MusicBackground,
} from './music-appearance';
import { MusicBackdrop } from './MusicBackdrop';
import { useQueueDrag } from './useQueueDrag';
import { useWallDrag } from './useWallDrag';
import '../../styles/radio.css';
import '../../styles/music-scene.css';
import '../../styles/folia-player.css';

const modes = {
  loop: { name: '列表循环', icon: Repeat2, next: 'single' },
  single: { name: '单曲循环', icon: Repeat1, next: 'shuffle' },
  shuffle: { name: '随机播放', icon: Shuffle, next: 'loop' },
} as const;

// A cold page can paint both tab controls before the application bundle arrives.
// Record the final view only. Never replay a media action after hydration.
const rememberEarlyTab = `(() => {
  const root = document.documentElement;
  document.currentScript.parentElement.onclick = event => {
    const tab = event.target.closest('[data-music-tab]')?.dataset.musicTab;
    if (!tab) return;
    event.stopPropagation();
    root.toggleAttribute('data-opening-playlist',
      tab === 'playlist' || (tab === 'toggle' && !root.hasAttribute('data-opening-playlist')));
  };
})();`;

function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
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

function MusicProgress() {
  const model = usePlayer();
  const { track, duration } = model;
  const time = usePlaybackTime();
  const [preview, setPreview] = useState<number | null>(null);
  const dragging = useRef(false);
  const dragValue = useRef(0);
  const commit = (value: number) => {
    model.seek(value);
    setPreview(null);
  };
  const previewPointer = (input: HTMLInputElement, x: number) => {
    const box = input.getBoundingClientRect();
    dragValue.current =
      Math.max(0, Math.min(1, (x - box.left - 5.5) / Math.max(1, box.width - 11))) * duration;
    setPreview(dragValue.current);
  };
  useEffect(() => {
    dragging.current = false;
    setPreview(null);
  }, [track?.id]);
  const position = preview ?? time;
  return (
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
        value={Math.min(position, duration || 0)}
        disabled={!duration}
        aria-valuetext={clock(position)}
        style={{ '--progress': (duration ? (position / duration) * 100 : 0) + '%' } as CSSProperties}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          dragging.current = true;
          event.currentTarget.setPointerCapture(event.pointerId);
          previewPointer(event.currentTarget, event.clientX);
        }}
        onPointerMove={(event) => {
          if (dragging.current) previewPointer(event.currentTarget, event.clientX);
        }}
        onChange={(event) => {
          if (!dragging.current) commit(Number(event.currentTarget.value));
        }}
        onPointerUp={() => {
          if (dragging.current) {
            dragging.current = false;
            commit(dragValue.current);
          }
        }}
        onPointerCancel={() => {
          dragging.current = false;
          setPreview(null);
        }}
        onBlur={() => {
          if (dragging.current) {
            dragging.current = false;
            commit(dragValue.current);
          }
        }}
      />
      <div>
        <span>{clock(position)}</span>
        <span>{clock(duration || (track?.durationMs || 0) / 1000)}</span>
      </div>
    </div>
  );
}

function TrackControls({
  artwork,
  switchTab,
  ownBackground,
  fullscreen,
  toggleFullscreen,
  appearance,
  setAppearance,
  background,
  setBackground,
  tuning,
  setTuning,
}: {
  artwork: HTMLImageElement | null;
  switchTab: () => void;
  ownBackground: boolean;
  fullscreen: boolean;
  toggleFullscreen: () => void;
  appearance: LyricStyle;
  setAppearance: (value: LyricStyle) => void;
  background: MusicBackground;
  setBackground: (value: MusicBackground) => void;
  tuning: BackgroundTuning;
  setTuning: (value: BackgroundTuning) => void;
}) {
  const model = usePlayer();
  const { track, phase } = model;
  const disabled = !track || phase === 'loading-playlist';
  const mode = modes[model.mode];
  const [settingsTab, setSettingsTab] = useState<'lyrics' | 'background'>('lyrics');
  const swatch = useRef<HTMLCanvasElement>(null);
  const cover = coverImage(track);
  // Reopening the picker used to re-request an unavailable or uncached cover.
  // Reuse the background image even for CDNs that disallow pixel readback.
  useLayoutEffect(() => {
    const surface = swatch.current;
    if (!surface || !artwork || settingsTab !== 'background') return;
    surface.getContext('2d')?.drawImage(artwork, 0, 0, surface.width, surface.height);
  }, [artwork, settingsTab]);
  return (
    <>
      <div className="music-controls">
        <FloatingPlayerControls
          slots={
            <>
              <button
                type="button"
                disabled={disabled}
                title={mode.name}
                aria-label={mode.name}
                onClick={() => model.changeMode(mode.next)}
              >
                <mode.icon size={18} />
              </button>
              <button type="button" data-music-tab="toggle" aria-label="切换歌单与歌词" onClick={switchTab}>
                <ListMusic size={21} />
              </button>
            </>
          }
        >
          <MusicProgress />
        </FloatingPlayerControls>
        <div className="music-secondary-controls">
          <div className="music-volume">
            <button type="button" onClick={model.toggleMute} aria-label={model.muted ? '取消静音' : '静音'}>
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
            aria-label={fullscreen ? '退出全屏' : '全屏播放'}
            title={fullscreen ? '退出全屏（Esc）' : '全屏播放'}
            onClick={toggleFullscreen}
          >
            {fullscreen ? <Minimize size={19} /> : <Maximize size={19} />}
          </button>
        </div>
      </div>
      <div
        id="music-settings"
        className="music-settings"
        popover="auto"
        role="dialog"
        aria-label="播放设置"
      >
        <header>
          <div>
            <small>{phase === 'playing' ? '正在聆听' : '当前曲目'}{model.bitrate && phase !== 'error' && ' · ' + model.bitrate}</small>
            <strong title={track?.title}>{track?.title || '播放设置'}</strong>
          </div>
          <button
            type="button"
            popoverTarget="music-settings"
            popoverTargetAction="hide"
            aria-label="关闭播放设置"
          >
            <X size={18} />
          </button>
        </header>
        <div className="music-setting-actions">
          <button type="button" onClick={() => model.changeMode(mode.next)}>
            <mode.icon size={18} />
            {mode.name}
          </button>
          <button
            type="button"
            disabled={disabled || phase === 'resolving-track'}
            onClick={model.refreshSource}
          >
            <RefreshCw size={18} />
            刷新音源
          </button>
        </div>
        <div className="music-settings-tabs" role="tablist" aria-label="播放外观" onKeyDown={navigateTabs}>
          <button
            type="button"
            role="tab"
            tabIndex={settingsTab === 'lyrics' ? 0 : -1}
            aria-selected={settingsTab === 'lyrics'}
            onClick={() => setSettingsTab('lyrics')}
          >
            歌词样式
          </button>
          <button
            type="button"
            role="tab"
            tabIndex={settingsTab === 'background' ? 0 : -1}
            aria-selected={settingsTab === 'background'}
            onClick={() => setSettingsTab('background')}
          >
            背景类型
          </button>
        </div>
        {settingsTab === 'lyrics' ? (
          <div className="music-appearance" role="group" aria-label="歌词外观">
            {lyricStyles.map(([value, label, description]) => (
              <button
                type="button"
                key={value}
                aria-label={label}
                title={description}
                aria-pressed={appearance === value}
                onClick={() => setAppearance(value)}
              >
                <span className={'music-style-preview ' + value} aria-hidden="true">
                  <b>窗外</b>
                  <b>雪落</b>
                  <b>无声</b>
                </span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="music-appearance" role="group" aria-label="背景类型">
            {musicBackgrounds.map(([value, label]) => (
              <button
                type="button"
                key={value}
                aria-label={label}
                aria-pressed={background === value}
                onClick={() => setBackground(value)}
              >
                <span className={'music-background-preview ' + value} aria-hidden="true">
                  {value === 'latent' && cover && <canvas key={cover} ref={swatch} width={16} height={10} />}
                </span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        )}
        {settingsTab === 'background' && (
          <div className="music-background-tuning">
            {ownBackground && <small>当前歌词自带背景。所选背景将在歌单或其他歌词样式中显示。</small>}
            <label>
              背景浓度 <output>{Math.round(tuning.opacity * 100)}%</output>
              <input
                type="range"
                aria-label="背景浓度"
                min={10}
                max={60}
                value={Math.round(tuning.opacity * 100)}
                style={{ '--progress': (Math.round(tuning.opacity * 100) - 10) * 2 + '%' } as CSSProperties}
                onChange={(event) => setTuning({ ...tuning, opacity: Number(event.target.value) / 100 })}
              />
            </label>
            <label>
              柔焦 <output>{tuning.blur}</output>
              <input
                type="range"
                aria-label="背景柔焦"
                min={4}
                max={64}
                step={2}
                value={tuning.blur}
                style={{ '--progress': (tuning.blur - 4) / 60 * 100 + '%' } as CSSProperties}
                onChange={(event) => setTuning({ ...tuning, blur: Number(event.target.value) })}
              />
            </label>
            <button type="button" onClick={() => setTuning(backgroundDefaults[background])}>
              恢复此背景默认值
            </button>
          </div>
        )}
      </div>
      {phase === 'error' && (
        <div className="music-error radio-state" role="status">
          <p>{model.message}</p>
          <div className="music-recovery">
            <button type="button" onClick={() => model.play()}>
              <RefreshCw size={14} />
              重试播放
            </button>
          </div>
        </div>
      )}
    </>
  );
}

// An audio timeupdate must not rebuild or remeasure every cover in the wall.
const Playlist = memo(function Playlist(model: Pick<ReturnType<typeof usePlayer>,
  'order' | 'tracks' | 'track' | 'phase' | 'moveTrack' | 'saveOrder' | 'play' | 'toggle' | 'prepareTrack'
>) {
  const [query, setQuery] = useState('');
  const [layout, setLayout] = useState<'covers' | 'list'>('covers');
  const wall = useRef<HTMLOListElement>(null);
  const [sorting, setSorting] = useState(false);
  const previousOrder = useRef<string[]>([]);
  const toggleSort = () => {
    if (!sorting) {
      previousOrder.current = model.order;
      setQuery('');
    }
    setSorting(!sorting);
  };
  useWallDrag(wall, layout === 'covers' && !sorting);
  useQueueDrag(wall, sorting, model.moveTrack);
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
    <div className="music-playlist-panel" data-layout={layout}>
      <label className="music-playlist-search">
        查找歌单
        <input
          aria-label="查找歌单"
          type="search"
          disabled={sorting}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder="歌曲或歌手"
        />
      </label>
      <div className="music-library-heading">
        <span className="manor-playlist"><Disc3 aria-hidden="true" size={16} />私人歌单 · {entries.length} 首</span>
        <div role="group" aria-label="歌单视图">
          <button
            type="button"
            aria-label="封面视图"
            aria-pressed={layout === 'covers'}
            onClick={() => setLayout('covers')}
          >
            <LayoutGrid size={17} />
          </button>
          <button
            type="button"
            aria-label="列表视图"
            aria-pressed={layout === 'list'}
            onClick={() => setLayout('list')}
          >
            <List size={19} />
          </button>
          <button
            type="button"
            className="queue-sort-toggle"
            aria-label="调整顺序"
            aria-pressed={sorting}
            onClick={toggleSort}
          >
            <ArrowDownUp size={15} />
            {sorting ? '完成' : '调整顺序'}
          </button>
        </div>
      </div>
      {sorting && (
        <div className="queue-sort-hint">
          <span>拖动歌曲调整顺序，也可聚焦歌曲后使用方向键。</span>
          <button type="button" onClick={() => model.saveOrder([])}>
            恢复站点顺序
          </button>
          <button
            type="button"
            onClick={() => {
              model.saveOrder(previousOrder.current);
              setSorting(false);
            }}
          >
            取消
          </button>
        </div>
      )}
      <div className="music-wall-viewport">
        <ol
          ref={wall}
          data-sorting={sorting || undefined}
          className="playlist-list"
          aria-label="歌曲卡片"
          tabIndex={0}
        >
          {entries.map(({ track, index }) => {
            const current = track.id === model.track?.id;
            return (
              <li key={track.id} data-track-id={track.id} className="music-playlist-row">
                <button
                  type="button"
                  className="music-playlist-track"
                  title={[track.title, track.artist].filter(Boolean).join(' · ')}
                  aria-current={current ? 'true' : undefined}
                  onPointerEnter={(e) => {
                    if (!sorting && e.pointerType === 'mouse' && !e.buttons) model.prepareTrack(track.id);
                  }}
                  onPointerLeave={() => model.prepareTrack()}
                  onPointerDown={(e) => {
                    if (!sorting && e.pointerType === 'mouse' && e.button === 0)
                      model.prepareTrack(track.id, true);
                  }}
                  onFocus={(e) => {
                    if (!sorting && e.currentTarget.matches(':focus-visible')) model.prepareTrack(track.id);
                  }}
                  onBlur={() => model.prepareTrack()}
                  onKeyDown={(e) => {
                    if (!sorting || !['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight'].includes(e.key))
                      return;
                    e.preventDefault();
                    const offset = ['ArrowUp', 'ArrowLeft'].includes(e.key) ? -1 : 1;
                    const target =
                      entries[entries.findIndex((entry) => entry.track.id === track.id) + offset];
                    if (target) model.moveTrack(track.id, target.track.id);
                  }}
                  onClick={() => {
                    if (sorting) return;
                    if (current) model.toggle();
                    else model.play(track.id);
                  }}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <Cover
                    track={track}
                    small={layout === 'list'}
                    thumbnail={layout === 'list'}
                    size={256}
                    lazy
                  />
                  <span className="music-tile-copy">
                    <strong>{track.title}</strong>
                    <small>{track.artist}</small>
                  </span>
                  <span className="music-row-tail">
                    {current ? (
                      model.phase === 'resolving-track' ? (
                        <LoaderCircle size={16} className="radio-loading-icon" />
                      ) : model.phase === 'playing' ? (
                        <Pause size={16} />
                      ) : (
                        <Play size={16} />
                      )
                    ) : track.durationMs ? (
                      clock(track.durationMs / 1000)
                    ) : (
                      <Play size={16} />
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {!entries.length && <p className="music-empty">没有匹配的歌曲</p>}
    </div>
  );
});

export function MusicWorkspace() {
  const { track, phase, tracks, order, moveTrack, saveOrder, play, toggle, prepareTrack } = usePlayer();
  const [tab, setTab] = useState<'lyrics' | 'playlist'>('lyrics');
  const stage = useRef<HTMLElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const disc = useRef<HTMLDivElement>(null);
  const previousRect = useRef<DOMRect | undefined>(undefined);
  const changeTab = (next: typeof tab) => {
    if (next === tab) return;
    previousRect.current = disc.current?.getBoundingClientRect();
    setTab(next);
  };
  useLayoutEffect(() => {
    const from = previousRect.current,
      node = disc.current;
    previousRect.current = undefined;
    if (!from || !node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = node.getBoundingClientRect();
    if (!to.width || !from.width) return;
    const dx = from.left - to.left,
      dy = from.top - to.top;
    const compact = matchMedia('(max-width: 760px)').matches;
    const animation = node.animate(
      compact
        ? [{ opacity: 0.3 }, { opacity: 1 }]
        : [
            {
              transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + from.width / to.width + ')',
              transformOrigin: 'top left',
            },
            { transform: 'none', transformOrigin: 'top left' },
          ],
      { duration: compact ? 180 : tab === 'lyrics' ? 340 : 250, easing: 'cubic-bezier(.22,1,.36,1)' },
    );
    return () => animation.cancel();
  }, [tab]);
  const [fullscreen, setFullscreen] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [appearance, selectAppearance] = useState<LyricStyle>('monet');
  const [background, selectBackground] = useState<MusicBackground>('latent');
  const [tuningByMode, selectTuning] = useState(backgroundDefaults);
  const [idle, setIdle] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const wake = () => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    if (fullscreen && phase === 'playing') idleTimer.current = setTimeout(() => setIdle(true), 3000);
  };
  useEffect(() => {
    wake();
    return () => clearTimeout(idleTimer.current);
  }, [fullscreen, phase]);
  useLayoutEffect(() => {
    if (stage.current) stage.current.onclick = null;
    if (document.documentElement.hasAttribute('data-opening-playlist')) {
      delete document.documentElement.dataset.openingPlaylist;
      setTab('playlist');
    }
    delete document.documentElement.dataset.mistBoot;
    try {
      const style = localStorage.getItem('yunyue:lyric-style'),
        backdrop = localStorage.getItem('yunyue:music-background');
      const found = lyricStyles.find(([value]) => value === style);
      if (found) selectAppearance(found[0]);
      const bg = musicBackgrounds.find(([value]) => value === backdrop);
      if (bg) selectBackground(bg[0]);
      const saved = JSON.parse(localStorage.getItem('yunyue:background-tuning') || '{}');
      selectTuning(
        Object.fromEntries(
          musicBackgrounds.map(([mode]) => [mode, boundedBackground(saved?.[mode] || {}, mode)]),
        ) as typeof backgroundDefaults,
      );
    } catch {}
  }, []);
  const setAppearance = (value: LyricStyle) => {
    selectAppearance(value);
    try {
      localStorage.setItem('yunyue:lyric-style', value);
    } catch {}
  };
  useEffect(() => {
    // Esc and browser controls can exit without clicking our button.
    const changed = () => {
      setFullscreen(document.fullscreenElement === stage.current);
      setFullscreenError('');
    };
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, []);
  useEffect(() => {
    if (!immersive) return;
    const leave = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !stage.current?.querySelector(':popover-open')) {
        setImmersive(false);
        setFullscreen(false);
      }
    };
    document.addEventListener('keydown', leave);
    return () => document.removeEventListener('keydown', leave);
  }, [immersive]);
  const toggleFullscreen = async () => {
    if (immersive) {
      setFullscreen(false);
      setImmersive(false);
      return;
    }
    setFullscreenError('');
    try {
      if (document.fullscreenElement === stage.current) await document.exitFullscreen();
      else if (document.fullscreenEnabled) await stage.current!.requestFullscreen();
      else {
        setFullscreen(true);
        setImmersive(true);
      }
    } catch {
      // The browser can refuse fullscreen after a permission or active-tab change.
      setFullscreenError('暂时无法切换全屏，请重试。');
    }
  };
  const setBackground = (value: MusicBackground) => {
    selectBackground(value);
    try {
      localStorage.setItem('yunyue:music-background', value);
    } catch {}
  };
  const setTuning = (value: BackgroundTuning) => {
    const next = { ...tuningByMode, [background]: boundedBackground(value, background) };
    selectTuning(next);
    try {
      localStorage.setItem('yunyue:background-tuning', JSON.stringify(next));
    } catch {}
  };
  const cover = coverImage(track);
  const artwork = image?.getAttribute('src') === cover ? image : null;
  const scene =
    tab === 'lyrics' && (appearance === 'still' || appearance === 'nebbia') ? appearance : background;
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
      <h1 className="shell-sr">云端旋律</h1>
      <section
        ref={stage}
        className="music-page-stage"
        aria-label="播放器"
        data-immersive={immersive || undefined}
        data-tab={tab}
        data-appearance={appearance}
        data-idle={idle}
        onPointerMove={wake}
        onPointerDown={wake}
        onKeyDown={wake}
        onFocusCapture={wake}
      >
        <script dangerouslySetInnerHTML={{ __html: rememberEarlyTab }} />
        <MusicBackdrop
          spectrum={tab === 'lyrics' && appearance === 'monet'}
          source={artwork}
          mode={background}
          tuning={tuningByMode[background]}
          seed={track?.id || 'music'}
          scene={scene}
          playing={phase === 'playing'}
        />
        <header className="radio-masthead">
          <div className="music-tabs" role="tablist" aria-label="音乐详情" onKeyDown={navigateTabs}>
            {(['lyrics', 'playlist'] as const).map((key) => (
              <button
                key={key}
                type="button"
                id={'music-' + key + '-tab'}
                data-music-tab={key}
                role="tab"
                aria-selected={tab === key}
                tabIndex={tab === key ? 0 : -1}
                aria-controls={'music-' + key + '-panel'}
                onClick={() => changeTab(key)}
              >
                {key === 'lyrics' ? '歌词' : '歌单'}
              </button>
            ))}
          </div>
          <button type="button" popoverTarget="music-settings" aria-label="播放设置" title="播放设置">
            <SlidersHorizontal size={18} />
            <span>播放设置</span>
          </button>
        </header>
        <div className="music-page-grid">
          <div className="music-page-console">
            {tab === 'playlist' && (
              <button
                className="music-open-lyrics"
                aria-label="展开当前歌曲歌词"
                onClick={() => changeTab('lyrics')}
              />
            )}
            <div ref={disc} className="music-disc" data-playing={phase === 'playing'}>
              {cover ? <Cover track={track} onArtwork={setImage} /> : <Disc3 aria-hidden="true" />}
              {tab === 'lyrics' && appearance === 'monet' && <PortraitHanger />}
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
                {tab === 'lyrics' && appearance === 'monet'
                  ? track?.album
                  : [track?.artist, track?.album].filter(Boolean).join(' · ') || '选择一首歌开始聆听'}
              </p>
            </div>
          </div>
          <section className="music-page-reading" aria-label="音乐详情">
            <div
              className="music-detail-panel"
              id="music-lyrics-panel"
              role="tabpanel"
              aria-labelledby="music-lyrics-tab"
              hidden={tab !== 'lyrics'}
            >
              <RadioLyrics shown={tab === 'lyrics'} appearance={appearance} />
            </div>
            <div
              className="music-detail-panel"
              id="music-playlist-panel"
              role="tabpanel"
              aria-labelledby="music-playlist-tab"
              hidden={tab !== 'playlist'}
            >
              <Playlist {...{ track, phase, tracks, order, moveTrack, saveOrder, play, toggle, prepareTrack }} />
            </div>
          </section>
        </div>
        <div className="music-transport">
          <TrackControls
            artwork={artwork}
            ownBackground={scene !== background}
            switchTab={() => changeTab(tab === 'lyrics' ? 'playlist' : 'lyrics')}
            fullscreen={fullscreen}
            toggleFullscreen={toggleFullscreen}
            appearance={appearance}
            setAppearance={setAppearance}
            background={background}
            setBackground={setBackground}
            tuning={tuningByMode[background]}
            setTuning={setTuning}
          />
          {fullscreenError && (
            <p className="music-fullscreen-error" role="status">
              {fullscreenError}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
