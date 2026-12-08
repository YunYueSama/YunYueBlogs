'use client';
import { useRef, useState } from 'react';
export function TrackAudition({ id, children }: { id: string; children: React.ReactNode }) {
  const [tab, setTab] = useState('basic');
  const audio = useRef<HTMLAudioElement>(null),
    root = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState(''),
    [busy, setBusy] = useState(false);
  async function play() {
    setBusy(true);
    setStatus('取址中…');
    try {
      const r = await fetch('/api/music/' + encodeURIComponent(id) + '?studio=1');
      const d = await r.json();
      if (!r.ok || !d.url) throw Error(d.error || '未取得播放地址');
      if (audio.current) {
        audio.current.src = d.url;
        await audio.current.play();
      }
    } catch (e) {
      setStatus(e instanceof Error ? e.message : '试播失败');
    } finally {
      setBusy(false);
    }
  }
  function stamp() {
    const input = root.current?.querySelector<HTMLTextAreaElement>('textarea[name="' + tab + '"]');
    if (!input || !audio.current) return;
    const t = audio.current.currentTime,
      mark =
        '[' +
        String(Math.floor(t / 60)).padStart(2, '0') +
        ':' +
        (t % 60).toFixed(2).padStart(5, '0') +
        ']';
    input.setRangeText(mark, input.selectionStart, input.selectionEnd, 'end');
    input.focus();
  }
  return (
    <div ref={root} className="studio-stack track-tabs" data-tab={tab}>
      <audio
        ref={audio}
        controls
        preload="none"
        onPlaying={() => setStatus('试播中')}
        onError={() => setStatus('音频加载失败，可重新试播。')}
      />
      <div className="studio-actions">
        <button disabled={busy} onClick={play}>
          试播曲目
        </button>
        <button disabled={tab === 'basic'} onClick={stamp}>
          插入时间轴
        </button>
      </div>
      <small role="status">{status}</small>
      <nav className="studio-actions">
        {[
          ['basic', '基础信息'],
          ['lrcText', '原文 LRC'],
          ['translationText', '译文'],
          ['romajiText', '罗马音'],
        ].map(([v, l]) => (
          <button key={v} aria-pressed={v === tab} onClick={() => setTab(v)}>
            {l}
          </button>
        ))}
      </nav>
      {children}
    </div>
  );
}
