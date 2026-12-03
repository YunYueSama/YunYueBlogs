'use client';

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LocateFixed, Music2 } from 'lucide-react';
import { usePlayer } from './PlayerProvider';
import { lineAt, parseLyrics, type LyricLine } from './lyrics';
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

function segments(line: LyricLine, lineEnd: number) {
  if (line.words?.length)
    return line.words.map((word, index, words) => ({
      text: word.text,
      start: word.time,
      end: word.duration !== undefined ? word.time + word.duration : words[index + 1]?.time ?? lineEnd,
    }));
  // Plain LRC supplies only line starts. Reproduce the original visual sweep for this interval.
  const characters = Array.from(line.text);
  const weights = characters.map((char) => /\s/u.test(char) ? 0.12 : /[，、；：,;:。！？!?…]/u.test(char) ? 0.18 : 1);
  const length = Math.max(0.5, lineEnd - line.time);
  const lead = Math.min(0.1, Math.max(0.03, length * 0.02));
  const unit = Math.max(0.2, length - lead) / weights.reduce((sum, n) => sum + n, 0);
  let start = line.time + lead;
  return characters.map((text, i) => {
    const end = start + weights[i] * unit;
    const part = { text, start, end };
    start = end;
    return part;
  });
}

const SungLine = memo(function SungLine({ line, end, moving, position, getPosition }: {
  line: LyricLine; end: number; moving: boolean; position?: number; getPosition: () => number;
}) {
  const root = useRef<HTMLElement>(null);
  const parts = useMemo(() => segments(line, end), [line, end]);
  useLayoutEffect(() => {
    const nodes = root.current?.children;
    if (!nodes) return;
    const prior: number[] = [];
    let frame = 0;
    const paint = () => {
      const now = position ?? getPosition();
      parts.forEach(({ start, end }, i) => {
        const progress = now < start ? 0 : now >= end ? 100 : Math.round((now - start) / (end - start) * 100);
        if (progress === prior[i]) return;
        prior[i] = progress;
        (nodes[i] as HTMLElement).style.setProperty('--sung', progress + '%');
      });
      if (moving) frame = requestAnimationFrame(paint);
    };
    paint();
    return () => cancelAnimationFrame(frame);
  }, [parts, moving, position, getPosition]);
  return <strong ref={root} className="sung-line" aria-label={line.text}>
    {parts.map((part, i) => <span className="sung-word" aria-hidden="true" key={i}>{part.text}</span>)}
  </strong>;
});

export function RadioLyrics() {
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
  const active = lineAt(lines, time);
  const instrumental = lines.some(line => /^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text)) &&
    lines.every(line => /^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text) || /^(?:作曲|编曲|制作人|演奏)\s*[:：]/.test(line.text));
  const exact = lines.some((line) => line.words?.length);

  useEffect(() => {
    setLyricsVisible(true);
    return () => setLyricsVisible(false);
  }, [setLyricsVisible]);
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
  useLayoutEffect(() => {
    const box = list.current;
    if (!box || !visible || !follow || instrumental) return;
    const el = box.querySelector<HTMLElement>('[aria-current="true"], [data-upcoming="true"]');
    const center = (behavior: ScrollBehavior) => {
      box.style.setProperty('--lyric-center-padding', `${Math.max(0, box.clientHeight / 2 - 38)}px`);
      if (el) box.scrollTo({
        top: Math.max(0, box.scrollTop + el.getBoundingClientRect().top - box.getBoundingClientRect().top - (box.clientHeight - el.clientHeight) / 2),
        behavior,
      });
    };
    center(motion && active > 0 ? 'smooth' : 'instant');
    // Font swaps, active-line enlargement and viewport changes alter the center independently.
    const observer = new ResizeObserver(() => center('instant'));
    observer.observe(box);
    if (el) observer.observe(el);
    return () => observer.disconnect();
  }, [active, visible, follow, motion, lines, instrumental]);
  const browse = () => {
    setFollow(false);
    clearTimeout(manualAt.current);
    manualAt.current = window.setTimeout(() => setFollow(true), 5500);
  };
  return <section className="synced-lyrics" aria-label="同步歌词">
    {!!lines.length && !instrumental && <span className="shell-sr">{exact ? '逐词同步' : '按行估时'}</span>}
    {!instrumental && !follow && active >= 0 && <button type="button" className="lyric-follow" onClick={() => setFollow(true)}>
      <LocateFixed size={14} aria-hidden="true"/>跟随播放
    </button>}
    {lyricState === 'loading' && <div role="status" className="lyric-empty"><Music2 size={28} aria-hidden="true"/><span>正在读取歌词…</span></div>}
    {lyricState === 'error'
      ? <div role="status" className="lyric-empty"><Music2 size={28} aria-hidden="true"/><span>歌词暂时无法加载。</span> <button type="button" className="radio-text-action" onClick={refreshLyrics}>重试</button></div>
      : !lines.length && lyricState !== 'loading' &&
        <div className="lyric-empty"><Music2 size={28} aria-hidden="true"/><strong>暂时没有同步歌词</strong></div>}
    {instrumental && lyricState === 'ready' && <div className="lyric-empty"><Music2 size={28} aria-hidden="true"/><strong>纯音乐</strong></div>}
    <div ref={list} hidden={instrumental || !rows.length} className="synced-verse-list" onWheel={browse} onTouchMove={browse} onKeyDown={(event) => {
      if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) browse();
    }}>
      {rows.map(({ line, end, translation }, i) => {
        const current = i <= active && (line.duration !== undefined ? time < end : line.time === lines[active]?.time);
        return <button type="button" key={line.time + ':' + line.text} aria-current={current || undefined}
          aria-label={translation ? line.text + ' ' + translation : line.text}
          data-upcoming={active === -1 && i === 0 || undefined}
          data-past={i < active && !current || undefined}
          onClick={() => { setFollow(true); seek(line.time); }}>
          <span className="synced-copy">{current && motion && visible
            ? <SungLine line={line} end={end} moving={phase === 'playing'} position={phase === 'playing' ? undefined : time} getPosition={getPlaybackPosition}/>
            : <strong>{line.text}</strong>}
            {translation && <small>{translation}</small>}
          </span>
        </button>;
      })}
    </div>
  </section>;
}
