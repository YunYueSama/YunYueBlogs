'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Music2 } from 'lucide-react';
import { usePlayer } from './PlayerProvider';
import { lineAt, parseLyrics, compileLyricCharacters, type LyricLine } from './lyrics';
import '../../styles/radio-lyrics.css';

function alignTranslations(lines: LyricLine[], translated: LyricLine[]) {
  const byLine = new Map<LyricLine, string>();
  for (const entry of translated) {
    const i = lineAt(lines, entry.time);
    const before = lines[i];
    const after = lines[i + 1];
    const row = before && (!after || entry.time - before.time <= after.time - entry.time) ? before : after;
    if (!row || Math.abs(row.time - entry.time) > 0.4) continue;
    const previous = byLine.get(row);
    byLine.set(row, previous ? previous + '\n' + entry.text : entry.text);
  }
  return byLine;
}

const SungLine = memo(function SungLine({ line, end, moving, position, getPosition }: {
  line: LyricLine; end: number; moving: boolean; position?: number; getPosition: () => number;
}) {
  const root = useRef<HTMLElement>(null);
  const spans = useMemo(() => compileLyricCharacters(line, end), [line, end]);
  useLayoutEffect(() => {
    const nodes = root.current?.children;
    if (!nodes) return;
    let frame = 0;
    const previous = new Float64Array(spans.length).fill(-1);
    const paint = () => {
      const time = getPosition();
      spans.forEach((span, i) => {
        const progress = Math.round(Math.min(1, Math.max(0, (time - span.start) / span.duration)) * 1000) / 10;
        if (progress === previous[i]) return;
        previous[i] = progress;
        (nodes[i] as HTMLElement).style.setProperty('--character-progress', progress + '%');
      });
      if (moving) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [spans, moving, position, getPosition]);
  return <span ref={root} className="lyric-karaoke sung-line" aria-label={line.text}>
    {Array.from(line.text).map((character, i) => <span className="lyric-karaoke-character sung-word" aria-hidden="true" key={i}>{character===' '?'\u00a0':character}</span>)}
  </span>;
});

export function RadioLyrics({ shown = true }: { shown?: boolean }) {
  const { lyrics, time, getPlaybackPosition, phase, duration, lyricState, seek, refreshLyrics, setLyricsVisible, track } = usePlayer();
  const [follow, setFollow] = useState(true);
  const [motion, setMotion] = useState(false);
  const [visible, setVisible] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const manualAt = useRef<number | undefined>(undefined);
  const { lines, translations } = useMemo(() => {
    // The published correction delays lyrics, whereas an embedded LRC offset advances them.
    const advance = -(lyrics.offsetMs || 0);
    const original = parseLyrics(lyrics.original, advance);
    const translated = parseLyrics(lyrics.translation, advance);
    return { lines: original.length ? original : translated, translations: alignTranslations(original, translated) };
  }, [lyrics]);
  const rows = useMemo(() => lines.map((line, i) => {
    let next = i + 1;
    while (next < lines.length && lines[next].time === line.time) next++;
    const lastWord = line.words?.at(-1);
    const end = line.duration !== undefined ? line.time + line.duration
      : lines[next]?.time ?? (duration || (lastWord ? lastWord.time + (lastWord.duration ?? 0) : line.time + Math.max(2, Array.from(line.text).length * 0.24)));
    return { line, end, translation: translations.get(line) };
  }), [lines, duration, translations]);
  const [active, setActive] = useState(-1);
  // Native timeupdate is throttled. Like the old player, switch verses on the media clock.
  useLayoutEffect(() => {
    let frame = 0;
    const sample = () => {
      const next = lineAt(lines, getPlaybackPosition());
      setActive(previous => previous === next ? previous : next);
      if (phase === 'playing' && visible) frame = requestAnimationFrame(sample);
    };
    sample();
    return () => cancelAnimationFrame(frame);
  }, [lines, phase, visible, time, getPlaybackPosition]);
  const instrumental = lines.some(line => /^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text)) &&
    lines.every(line => /^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text) || /^(?:作曲|编曲|制作人|演奏)\s*[:：]/.test(line.text));
  const exact = lines.some((line) => line.words?.length);

  useEffect(() => {
    setLyricsVisible(shown);
    return () => setLyricsVisible(false);
  }, [setLyricsVisible, shown]);
  useEffect(() => {
    const box = list.current;
    if (!box) return;
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const contrast = matchMedia('(forced-colors: active)');
    const updateMotion = () => setMotion(!media.matches && !contrast.matches);
    let intersecting = false;
    const updateVisibility = () => setVisible(intersecting && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      intersecting = entry.isIntersecting;
      updateVisibility();
    });
    observer.observe(box);
    media.addEventListener('change', updateMotion);
    contrast.addEventListener('change', updateMotion);
    document.addEventListener('visibilitychange', updateVisibility);
    updateMotion();
    return () => {
      observer.disconnect();
      media.removeEventListener('change', updateMotion);
      contrast.removeEventListener('change', updateMotion);
      document.removeEventListener('visibilitychange', updateVisibility);
    };
  }, []);
  useEffect(() => {
    list.current?.scrollTo({ top: 0, behavior: 'instant' });
    setFollow(true);
    clearTimeout(manualAt.current);
    return () => clearTimeout(manualAt.current);
  }, [track?.id]);
  const positioned = useRef<{lines: LyricLine[]; active: number} | undefined>(undefined);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || !visible || !follow || instrumental) return;
    const el = box.querySelector<HTMLElement>('[aria-current="true"], [data-upcoming="true"]');
    if (!el) return;
    const target = () => {
      const row = el.getBoundingClientRect();
      // Use the visual center on both sides: mixing a scaled top with layout height
      // shifts the destination while the current line grows into emphasis.
      return Math.max(0, box.scrollTop + row.top + row.height / 2 - box.getBoundingClientRect().top - box.clientHeight / 2);
    };
    box.style.setProperty('--lyric-center-padding', `${Math.max(0, box.clientHeight / 2 - 38)}px`);
    const previous = positioned.current;
    positioned.current = {lines, active};
    let frame = 0;
    let animating = motion && !!previous && previous.lines === lines && previous.active >= 0;
    let from = box.scrollTop, began = performance.now();
    const lineDuration = rows[Math.max(0, active)]?.end - (lines[Math.max(0, active)]?.time || 0);
    const transition = Math.min(420, Math.max(180, lineDuration * 340));
    let destination = target();
    // Line emphasis uses transform, so its layout stays still during the transition.
    // Read the destination once; font loading or a viewport resize can update it below.
    const animate = (now: number) => {
      const progress = Math.min(1, (now - began) / transition);
      box.scrollTop = from + (destination - from) * (1 - Math.pow(1 - progress, 3));
      if (progress < 1) frame = requestAnimationFrame(animate);
      else animating = false;
    };
    if (animating) frame = requestAnimationFrame(animate);
    else box.scrollTop = destination;
    const observer = new ResizeObserver(() => {
      box.style.setProperty('--lyric-center-padding', `${Math.max(0, box.clientHeight / 2 - 38)}px`);
      destination = target();
      if (animating) { from = box.scrollTop; began = performance.now(); }
      if (!animating) box.scrollTop = destination;
    });
    observer.observe(box); observer.observe(el);
    return () => { cancelAnimationFrame(frame); observer.disconnect(); };
  }, [active, visible, follow, motion, lines, rows, instrumental]);
  const browse = () => {
    setFollow(false);
    clearTimeout(manualAt.current);
    manualAt.current = window.setTimeout(() => setFollow(true), 3000);
  };
  return <section className="synced-lyrics" aria-label="同步歌词">
    {!!lines.length && !instrumental && <span className="shell-sr">{exact ? '逐词同步' : '按行估时'}</span>}
    {lyricState === 'loading' && <div role="status" className="lyric-empty"><Music2 size={28} aria-hidden="true"/><span>正在读取歌词…</span></div>}
    {lyricState === 'error'
      ? <div role="status" className="lyric-empty"><Music2 size={28} aria-hidden="true"/><span>歌词暂时无法加载。</span> <button type="button" className="radio-text-action" onClick={refreshLyrics}>重试</button></div>
      : !lines.length && lyricState !== 'loading' &&
        <div className="lyric-empty"><Music2 size={28} aria-hidden="true"/><strong>暂时没有同步歌词</strong></div>}
    {instrumental && lyricState === 'ready' && <div className="lyric-empty"><Music2 size={28} aria-hidden="true"/><strong>纯音乐</strong></div>}
    <div ref={list} hidden={instrumental || !rows.length} className="synced-verse-list lyric-list" onWheel={browse} onTouchMove={browse} onKeyDown={(event) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) browse();
    }}>
      {rows.map(({ line, end, translation }, i) => {
        const current = i === active;
        return <button type="button" key={line.time + ':' + i} className={current ? 'is-active' : i < active ? 'is-past' : ''} aria-current={current || undefined}
          style={{ '--lyric-motion': Math.min(420, Math.max(180, (end - line.time) * 340)) + 'ms' } as CSSProperties}
          aria-label={translation ? line.text + ' ' + translation : line.text}
          data-upcoming={active === -1 && i === 0 || undefined}
          data-past={i < active && !current || undefined}
          onClick={() => { setFollow(true); seek(line.time); }}>
          <span className="synced-copy">{current && motion && visible
            ? <SungLine line={line} end={end} moving={phase === 'playing'} position={phase === 'playing' ? undefined : time} getPosition={getPlaybackPosition}/>
            : <span>{line.text}</span>}
            {translation && <small>{translation}</small>}
          </span>
        </button>;
      })}
    </div>
  </section>;
}
