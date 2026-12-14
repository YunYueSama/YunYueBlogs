'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
const stamp = (time: number) => `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}`;
export function StudioAudio({
  url,
  startedAt,
  title = '曲目试听',
  onTime,
  autoPlay = false,
  onClock,
  onPlayingChange,
  onTrial,
  quality,
}: {
  url: string;
  startedAt?: number;
  title?: string;
  onTime?: (time: number) => void;
  autoPlay?: boolean;
  onClock?: (read: () => number, seek: (time: number) => void) => void;
  quality?: string;
  onTrial?: (result: string) => void;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const [readyAt] = useState(() => performance.now());
  const [timing, setTiming] = useState<{ firstByte?: number; playing?: number; advanced?: number }>({});
  const clockStart = useRef<number | null>(null);
  function firstPlaying(el: HTMLAudioElement) {
    setPlaying(true);
    if (clockStart.current !== null) return;
    clockStart.current = el.currentTime;
    if (startedAt) {
      const playing = performance.now();
      setTiming({ playing });
    }
    setMessage('播放器已就绪，等待进度推进。');
  }
  function checkProgress(el: HTMLAudioElement) {
    setTime(el.currentTime);
    onTime?.(el.currentTime);
    if (clockStart.current === null || el.paused || el.seeking || el.currentTime <= clockStart.current)
      return;
    clockStart.current = Infinity;
    setMessage('已实际播放');
    onTrial?.('已起播');
    if (startedAt) {
      // Cross-origin media can hide responseStart, or still be transferring at first sound.
      const resource = performance
        .getEntriesByName(el.currentSrc, 'resource')
        .find((entry) => entry.startTime >= startedAt) as PerformanceResourceTiming | undefined;
      const advanced = performance.now();
      setTiming((prev) => ({ ...prev, advanced, firstByte: resource?.responseStart || undefined }));
    }
  }
  const elapsed = (at?: number) => (at && startedAt ? ((at - startedAt) / 1000).toFixed(2) + ' 秒' : '—');
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false),
    [time, setTime] = useState(0),
    [duration, setDuration] = useState(0),
    [message, setMessage] = useState('');
  useEffect(() => {
    const pause = (event: Event) => {
      if ((event as CustomEvent).detail !== audio.current) audio.current?.pause();
    };
    window.addEventListener('studio-audition', pause);
    const el = audio.current;
    return () => {
      window.removeEventListener('studio-audition', pause);
      // Switching file or track unmounts this attempt while its media may still be streaming.
      el?.pause();
    };
  }, []);
  useEffect(() => {
    clockStart.current = null;
    setTime(0);
    setDuration(0);
    setPlaying(false);
    setMessage('');
    onTime?.(0);
    if (url && autoPlay) void audio.current?.play().catch(() => setMessage('音源已就绪，点击播放开始试听。'));
  }, [url, autoPlay, onTime]);
  useEffect(() => {
    onClock?.(
      () => audio.current?.currentTime || 0,
      (time) => {
        if (audio.current?.readyState) audio.current.currentTime = time;
      },
    );
  }, [onClock]);
  useEffect(() => {
    onPlayingChange?.(playing);
  }, [playing, onPlayingChange]);
  async function toggle() {
    const el = audio.current;
    if (!el) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setMessage('暂时无法播放，请重新取址或更换音源。');
      }
    } else el.pause();
  }
  return (
    <div className="studio-audio" aria-label={title}>
      <audio
        ref={audio}
        src={url || undefined}
        preload="none"
        onPlay={() => window.dispatchEvent(new CustomEvent('studio-audition', { detail: audio.current }))}
        onPlaying={(e) => firstPlaying(e.currentTarget)}
        onPause={() => setPlaying(false)}
        onError={() => {
          if (url) {
            onTrial?.('加载失败');
            setMessage('音频无法加载，请重新取址或更换音源。');
          }
        }}
        onLoadedMetadata={(e) =>
          setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
        }
        onTimeUpdate={(e) => checkProgress(e.currentTarget)}
      />
      <button
        type="button"
        className="studio-audio-play"
        disabled={!url}
        aria-label={playing ? '暂停试听' : '播放试听'}
        onClick={toggle}
      >
        {playing ? <Pause size={18} /> : <Play size={18} />}
      </button>
      <div className="studio-audio-progress">
        <div>
          <strong>{title}</strong>
          <span>
            {stamp(time)} / {stamp(duration)}
          </span>
        </div>
        <input
          aria-label="试听进度"
          type="range"
          min={0}
          max={duration || 1}
          step={0.1}
          value={time}
          disabled={!url || !duration}
          onChange={(e) => {
            if (audio.current) {
              const t = Number(e.target.value);
              audio.current.currentTime = t;
              setTime(t);
              onTime?.(t);
            }
          }}
        />
      </div>
      <label className="studio-audio-volume">
        <Volume2 size={16} />
        <input
          aria-label="试听音量"
          type="range"
          min={0}
          max={1}
          step={0.05}
          defaultValue={1}
          onChange={(e) => {
            if (audio.current) audio.current.volume = Number(e.target.value);
          }}
        />
      </label>
      {startedAt && (
        <dl className="trial-metrics" aria-label="本次试播耗时">
          <div>
            <dt>取址完成</dt>
            <dd>{elapsed(readyAt)}</dd>
          </div>
          <div>
            <dt>媒体首包</dt>
            <dd>{timing.firstByte ? elapsed(timing.firstByte) : '暂无可用计时'}</dd>
          </div>
          <div>
            <dt>开始播放</dt>
            <dd>{elapsed(timing.playing)}</dd>
          </div>
          <div>
            <dt>进度推进</dt>
            <dd>{elapsed(timing.advanced)}</dd>
          </div>
          <div>
            <dt>{onTrial ? '音质与时长' : '媒体时长'}</dt>
            <dd>
              {quality && quality + ' · '}
              {duration ? stamp(duration) : '—'}
            </dd>
          </div>
        </dl>
      )}
      {message && <small role="status">{message}</small>}
    </div>
  );
}
