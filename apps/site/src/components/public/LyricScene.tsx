'use client';
import '@/styles/reading-fonts.css';
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { compileLyricCharacters, type LyricLine } from './lyrics';
import { sampleCurve, useLyricMotion } from './lyric-motion';
import { measureCladdaghRing } from './folia/claddaghLayout';
import { classicPlacement, glowStyle, partitaRows } from './folia/glowLayout';
import { positionMonetRail, resolveMonetLargeScreenScale } from './folia/monetRailLayout';
import type { LyricStyle } from './music-appearance';
import type { MistWriter } from './mist-writing';

export type SceneRow = { line: LyricLine; end: number; translation?: string };
type Props = {
  row: SceneRow;
  verse: ReturnType<typeof prepareVerse>;
  cue: ReturnType<typeof useLyricMotion>['cue'];
  style: LyricStyle;
  mistWriter?: MistWriter;
  moving: boolean;
  motion: boolean;
  position: number;
  getPosition: () => number;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const smooth = (t: number) => t * t * (3 - 2 * t);

// Place the emphasis first. Measured fragments can be much wider than the number
// of words suggests (long Latin titles or punctuation), so pack their real boxes.
function arrangeCloud(root: HTMLElement, words: HTMLElement[]) {
  type Box = { x: number; y: number; w: number; h: number };
  const width = root.clientWidth;
  const boxes: Box[] = [];
  const center = words.findIndex((w) => w.dataset.hero);
  const order = words
    .map((node, i) => ({ node, i, w: node.offsetWidth, h: node.offsetHeight }))
    .sort((a, b) => Math.abs(a.i - center) - Math.abs(b.i - center));
  for (const { node, i, w, h } of order) {
    const side = i < center ? -1 : 1;
    const minX = -(width - w) / 2,
      maxX = -minX;
    const free = (x: number, y: number) =>
      boxes.every((b) => Math.abs(b.x - x) > (w + b.w) / 2 + 12 || Math.abs(b.y - y) > (h + b.h) / 2 + 12);
    let x = 0,
      y = 0;
    if (i !== center) {
      for (let n = 0; n < 140; n++) {
        const angle = n * 2.4 + i;
        const radius = 18 * Math.sqrt(n + 1);
        x = Math.max(minX, Math.min(maxX, side * Math.min(width * 0.22, 158) + radius * Math.cos(angle)));
        y = Math.sin(angle) * radius * 0.78;
        if (free(x, y)) break;
        if (n === 139) y = Math.max(...boxes.map((b) => b.y + b.h / 2)) + h / 2 + 16;
      }
    }
    boxes.push({ x, y, w, h });
    node.style.left = (width - w) / 2 + x + 'px';
  }
  const top = Math.min(...boxes.map((b) => b.y - b.h / 2));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h / 2));
  root.style.height = bottom - top + 14 + 'px';
  order.forEach(({ node, h }, i) => {
    node.style.top = boxes[i].y - top - h / 2 + 7 + 'px';
  });
}

// Keep whole words together, reserving one per remaining column. The source
// offset is also the index into the media timestamps after punctuation is joined.
function splitWords(words: { offset: number }[], length: number, count: number) {
  const cuts = [0];
  for (let i = 1; i < words.length && cuts.length < count; i++) {
    const nextOffset = words[i + 1]?.offset ?? length;
    if (
      (words[i].offset + nextOffset) / 2 >= (length * cuts.length) / count ||
      words.length - i === count - cuts.length
    )
      cuts.push(i);
  }
  return cuts;
}

function prepareVerse(row: SceneRow, style: LyricStyle) {
  const characters = Array.from(row.line.text);
  const timings =
    row.line.words?.length || style === 'nebbia'
      ? compileLyricCharacters(row.line, row.end)
      : characters.map(() => ({ start: row.line.time, duration: 0.001, word: -1 }));
  const words: { text: string; offset: number; start: number; end: number }[] = [];
  let offset = 0;
  const segments: string[] = [];
  // The glow follows recorded syllables. Handwriting and vertical layouts
  // still group the same characters into legible phrases.
  if (row.line.words?.length && ['monet', 'classic', 'partita'].includes(style)) {
    characters.forEach((char, i) => {
      if (!i || timings[i].word !== timings[i - 1].word) segments.push(char);
      else segments[segments.length - 1] += char;
    });
  } else {
    const locale = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(row.line.text) ? 'ja' : 'zh';
    for (const {segment} of new Intl.Segmenter(locale, { granularity: 'word' }).segment(row.line.text))
      segments.push(segment);
  }
  for (const segment of segments) {
    const count = Array.from(segment).length,
      first = timings[offset],
      last = timings[offset + count - 1];
    if ((!segment.trim() || /^[\p{P}\p{S}]+$/u.test(segment)) && words.length)
      words[words.length - 1].text += segment;
    else words.push({ text: segment, offset, start: first.start, end: last.start + last.duration });
    offset += count;
  }
  const middle = (words.length - 1) / 2;
  const weight = (index: number) => {
    const text = words[index].text.trim();
    // The browser tokenizer separates Japanese particles into individual words.
    const particle = /^(は|の|に|へ|で|が|を|と|も|的|了|着|和|地)$/u.test(text);
    const emphasis = /\p{Script=Han}/u.test(text) ? 0.2 : Math.min(0.36, text.length * 0.08);
    return emphasis - (0.18 * Math.abs(index - middle)) / words.length - (particle ? 0.36 : 0);
  };
  const hero = words.reduce((at, _, i) => (weight(i) > weight(at) ? i : at), 0);
  const length = characters.length;
  const columns =
    (style === 'nebbia' || style === 'lumiere') &&
    characters.filter((ch) =>
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(ch),
    ).length >=
      length * 0.65 &&
    length <= 32 &&
    words.every((w) => w.text.length <= 8);
  return { characters, timings, words, hero, columns };
}

/** Layout is prepared once; playback frames only paint the active line's existing nodes. */
const SceneWords = memo(function SceneWords({ row, verse, cue, style, mistWriter, moving, motion, position, getPosition }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const timed = Boolean(row.line.words?.length);
  const writing = useRef<((cursor: number) => void) | undefined>(undefined);
  const seekPosition = moving ? null : position;
  // Partita reserves 65% of the scene, 100px per step. Measure the visible
  // panel, not the window. Motion preferences must not reflow the lyric.
  const [stepsAvailable, setStepsAvailable] = useState(1);
  useLayoutEffect(() => {
    if (style !== 'partita') return;
    const scene = root.current!.closest<HTMLElement>('.lyric-scene')!;
    const measure = () => setStepsAvailable(Math.max(1, Math.floor(scene.clientHeight * .65 / 100)));
    const observer = new ResizeObserver(measure);
    observer.observe(scene);
    measure();
    return () => observer.disconnect();
  }, [style]);
  const prepared = useMemo(() => {
    const { characters, words } = verse;
    const length = characters.length;
    const steps = style === 'partita' ? partitaRows(words, row.line.time, stepsAvailable) : undefined;
    const groups = cue?.groups ?? (style === 'nebbia'
      ? Math.min(6, 1 + Math.ceil((length - 1) / 3))
      : Math.ceil(length / 6));
    let cursor = 0;
    const cuts = steps ? steps.map(step => {
      const start = cursor;
      cursor += step.count;
      return start;
    }) : splitWords(words, length, Math.min(words.length, groups));
    const rows = cuts.map((start, i) => {
      const end = cuts[i + 1] ?? words.length;
      return { start, end, size: (words[end]?.offset ?? length) - words[start].offset };
    });
    const placements = style === 'classic'
      ? words.map((_, i) => classicPlacement(row.line.time, i))
      : steps?.flatMap(step => step.placements);
    return { ...verse, rows, steps, placements };
  }, [verse, style, cue?.groups, stepsAvailable, row.line.time]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !mistWriter) return;
    const abort = new AbortController();
    writing.current = mistWriter(el, prepared.characters, abort.signal);
    return () => {
      abort.abort();
      writing.current = undefined;
    };
  }, [mistWriter, prepared]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || style !== 'cadenza') return;
    const spans = Array.from(el.querySelectorAll<HTMLElement>('[data-word]'));
    if (!spans.length) return;
    const layout = () => arrangeCloud(el, spans);
    const resize = new ResizeObserver(layout);
    resize.observe(el);
    for (const span of spans) resize.observe(span);
    layout();
    return () => resize.disconnect();
  }, [style, prepared]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // Plain LRC highlights the whole line. The fog scene can still draw it over its duration.
    if (!timed && !cue?.light && style !== 'claddagh' && style !== 'nebbia') return;
    const chars = [...el.querySelectorAll<HTMLElement>('[data-character]')];
    const words = [...el.querySelectorAll<HTMLElement>('[data-word]')];
    const steps =
      style === 'partita' || style === 'tilt'
        ? Array.from(el.querySelectorAll<HTMLElement>('.scene-word-row'), (node, i) => {
            const { start, end } = prepared.rows[i];
            return {
              node,
              begin: prepared.words[start].start,
              finish: prepared.words[end - 1].end,
              last: '',
            };
          })
        : [];
    const light = cue?.light;
    const lifts = new Float64Array(chars.length).fill(-1);
    const subtitle = el.nextElementSibling as HTMLElement | null;
    let trailing: number[] = [];
    let lastStep = -1;
    const measureSteps = () => {
      const edges = steps.map(({ node }) => node.offsetTop + node.offsetHeight);
      trailing = edges.map(edge => edges[edges.length - 1] - edge);
      lastStep = -1;
    };
    if (steps.length && subtitle) measureSteps();
    const lastPaint = new Float64Array(chars.length).fill(-1);
    const lastEnter = new Float64Array(words.length).fill(-1);
    const lastPulse = new Float64Array(words.length).fill(-1);
    const lastLight = new Float64Array(words.length).fill(-1);
    let frame = 0, lastTime = -Infinity, lastLightPhase = -1;
    const measureRing = () => style === 'claddagh' && motion
      ? measureCladdaghRing(el, chars, subtitle) : undefined;
    let ring = measureRing();
    const paint = () => {
      const time = getPosition();
      // A fixed 16 ms gate misses alternating frames on high-refresh displays.
      // Skip only identical media samples, including stalls and paused seeks.
      if (time !== lastTime) {
        lastTime = time;
        // Following the audio clock keeps a paused seek and a live frame identical.
        // When browsing a future line, show the composition without waiting for playback.
        const preview = !motion || (!moving && (time < row.line.time || time === 0));
        if (light) {
          const at = preview ? 1 : clamp((time - row.line.time) / light.duration);
          if (at !== lastLightPhase) {
            lastLightPhase = at;
            const index = at * (light.frames.length - 1);
            const left = Math.floor(index);
            const a = light.frames[left], b = light.frames[left + 1] ?? a;
            const mix = (x: number, y: number) => x + (y - x) * (index - left);
            // Keep the moving glyph readable and reuse the same quarter-pixel
            // blur radius between adjacent high-refresh frames.
            const blur = Math.round(mix(a.blur, b.blur) * 2) / 4, scale = mix(a.scale, b.scale);
            el.style.opacity = String(mix(a.alpha, b.alpha));
            el.style.filter = blur ? 'blur(' + blur + 'px)' : '';
            el.style.transform = scale === 1 ? '' : 'scale(' + scale + ')';
          }
        }
        let arrived = 0;
        for (const step of steps) {
          const elapsed = time - step.begin + (style === 'tilt' ? 0.25 : 0.18);
          const phase = preview ? 1 : clamp(elapsed / (style === 'tilt' ? 0.55 : 0.4));
          if (phase > 0) arrived++;
          const passed = time > step.finish;
          const key = phase.toFixed(3) + passed;
          if (step.last === key) continue;
          step.last = key;
          const t = phase * 4;
          const spring = phase === 1 ? 1 : 1 - Math.exp(-t) * (Math.cos(t) + Math.sin(t));
          step.node.style.setProperty('--arrival', String(spring));
          step.node.style.setProperty('--guide', String(1 - (1 - phase) ** 3));
          step.node.style.setProperty('--step-opacity', String(Math.min(1, phase * 4)));
          step.node.style.setProperty('--guide-alpha', passed ? '0.22' : '0.78');
        }
        if (subtitle && trailing.length && arrived !== lastStep) {
          // Reserve layout for the next steps, but keep the translation beside the last visible one.
          lastStep = arrived;
          subtitle.style.translate = '0 ' + -trailing[Math.max(0, arrived - 1)] + 'px';
        }
        let sung = 0;
        prepared.timings.forEach((mark, i) => {
          const amount = clamp((time - mark.start) / mark.duration);
          // A single pen follows the latest onset. Overlapping marks must not
          // add their fractions together or carry a partial letter into a rest.
          if (amount > 0) sung = i + amount;
          const progress = timed ? Math.round(amount * 1000) / 10 : 100;
          if (!writing.current && chars[i] && progress !== lastPaint[i]) {
            chars[i].style.setProperty('--character-progress', progress + '%');
            if (style === 'lumiere') {
              chars[i].style.setProperty('--lit', motion ? Math.sin(amount * Math.PI).toFixed(3) : '0');
            }
            lastPaint[i] = progress;
          }
          if (style === 'tilt' && chars[i]) {
            const curve = cue?.lifts?.[i];
            const lift = curve && !preview ? sampleCurve(curve, time) : 0;
            if (lifts[i] !== lift) {
              chars[i].style.setProperty('--lit', lift.toFixed(3));
              lifts[i] = lift;
            }
          }
        });
        writing.current?.(preview ? chars.length : sung);
        if (style !== 'claddagh' && !(style === 'nebbia' && writing.current))
          words.forEach((word, i) => {
            const mark = prepared.words[i];
            const curve = cue?.pulses?.[i];
            const pulse = curve && !preview ? sampleCurve(curve, time) : 0;
            if (lastPulse[i] !== pulse) {
              word.style.setProperty('--pulse', pulse.toFixed(3));
              lastPulse[i] = pulse;
            }
            if (style === 'monet') return;
            const enter = preview ? 1 : 1 - Math.pow(1 - clamp((time - mark.start + 0.16) / 0.5), 3);
            if (lastEnter[i] !== enter) {
              word.style.setProperty('--word-enter', enter.toFixed(3));
              lastEnter[i] = enter;
            }
            const rise = Math.min(.09, Math.max(.001, mark.end - mark.start));
            const intensity = .79 + .21 * smooth(clamp((time - mark.start) / rise))
              - (1 - (cue?.rest ?? .9)) * smooth(clamp((time - mark.end) / .2));
            if (lastLight[i] !== intensity) {
              word.style.setProperty('--word-light', intensity.toFixed(3));
              lastLight[i] = intensity;
            }
          });
        if (ring) {
          const index = cue?.orbit ? sampleCurve(cue.orbit, time) : Math.min(sung, chars.length - 1);
          ring(timed && !preview ? index : null);
        }
      }
      if (moving && (timed || style === 'nebbia' || (light && time < row.line.time + light.duration))) frame = requestAnimationFrame(paint);
    };
    const resize = new ResizeObserver(() => {
      if (steps.length) measureSteps();
      else ring = measureRing();
      if (!moving || !timed) {
        cancelAnimationFrame(frame);
        lastTime = -Infinity;
        paint();
      }
    });
    if ((style === 'claddagh' && motion) || (steps.length && subtitle)) resize.observe(el);
    paint();
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      if (subtitle && steps.length) subtitle.style.translate = '';
      if (light) {
        el.style.opacity = '';
        el.style.filter = '';
        el.style.transform = '';
      }
    };
  }, [prepared, cue, style, mistWriter, moving, motion, seekPosition, getPosition, timed]);
  const glow = timed && (style === 'monet' || style === 'classic' || style === 'partita' || style === 'cadenza');
  const character = (text: string, index: number) => (
    <span key={index} data-character={index} data-glow={style === 'lumiere' && timed ? text : undefined}
      className="lyric-karaoke-character sung-word" aria-hidden="true">
      {text === ' ' ? '\u00a0' : text}
    </span>
  );
  const word = (item: (typeof prepared.words)[number], index: number) => (
    <span
      key={index}
      data-word={index}
      data-glow={glow ? item.text : undefined}
      data-hero={index === prepared.hero || undefined}
      className="scene-word"
      style={prepared.placements ? glowStyle(prepared.placements[index]) :
        { '--word-order': index, '--word-angle': ((index % 3) - 1) * 2 + 'deg' } as CSSProperties}
    >
      {Array.from(item.text).map((text, i) => character(text, item.offset + i))}
    </span>
  );
  const { columns, rows } = prepared;
  const group = ({ start, end }: (typeof rows)[number], i: number) => (
    <span className="scene-word-row"
      style={prepared.steps && { '--stagger': 'min(10cqw, ' + prepared.steps[i].staggerMagnitude + 'px)' } as CSSProperties}
      data-emphasis={i === Math.floor(rows.length / 2) || undefined} key={i}>
      {prepared.words.slice(start, end).map((item, j) => word(item, start + j))}
    </span>
  );
  return (
    <div
      ref={root}
      className={'scene-words' + (!timed ? ' line-timed' : '')}
      data-motion-source={cue ? 'folia' : undefined}
      data-timing={timed ? 'word' : 'line'}
      data-long={prepared.characters.length > 28 || undefined}
      data-columns={columns || undefined}
      style={
        columns
          ? ({
              '--columns': rows.length,
              '--tallest': Math.max(...rows.map((r) => r.size)),
            } as CSSProperties)
          : ({ '--word-growth': cue?.growth } as CSSProperties)
      }
      aria-label={row.line.text}
    >
      {style === 'claddagh' ? (
        prepared.characters.map(character)
      ) : columns && style === 'nebbia' ? (
        <>
          {group(rows[0], 0)}
          {rows.length > 1 && <span className="mist-columns">{rows.slice(1).map(group)}</span>}
        </>
      ) : columns || style === 'partita' || style === 'tilt' ? (
        rows.map(group)
      ) : (
        prepared.words.map(word)
      )}
    </div>
  );
});

// Very long translations cannot fit on the near arc even at the largest radius.
const RingTranslation = memo(function RingTranslation({text}: {text: string}) {
  if (text.length > 64) return <p className="scene-translation">{text}</p>;
  const graphemes = new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(text);
  return (
    <p className="scene-translation" aria-label={text}>
      {Array.from(graphemes, ({segment, index}) => <span aria-hidden="true" key={index}>{segment}</span>)}
    </p>
  );
});

export function LyricScene({
  rows,
  active,
  style,
  mistWriter,
  moving,
  motion,
  position,
  getPosition,
  seek,
}: {
  rows: SceneRow[];
  active: number;
  style: LyricStyle;
  mistWriter?: MistWriter;
  moving: boolean;
  motion: boolean;
  position: number;
  getPosition: () => number;
  seek: (time: number) => void;
}) {
  const focusIndex = Math.min(rows.length - 1, Math.max(0, active));
  const current = rows[focusIndex];
  const verse = useMemo(() => prepareVerse(current, style), [current, style]);
  const { cue, rail: profile } = useLyricMotion(
    style, focusIndex, current.line.time, current.end, verse, motion, Boolean(current.line.words?.length),
  );
  const root = useRef<HTMLDivElement>(null);
  // Long translated lines and small landscape windows can exceed a scene's canvas.
  // Fit once on content/viewport changes; playback frames never measure layout.
  useLayoutEffect(() => {
    const scene = root.current!;
    const content = scene.querySelector<HTMLElement>('.scene-current, .scene-neighbor[aria-current]');
    if (!content) return;
    const rail = Array.from(scene.querySelectorAll<HTMLElement>('.scene-neighbor'));
    const fit = () => {
      if (style === 'monet') {
        const width = scene.closest('.music-page-stage')?.clientWidth || scene.clientWidth;
        const large = resolveMonetLargeScreenScale(width);
        scene.style.setProperty('--inactive-px', Math.min(23.68, Math.max(17.28, width * .02)) * large + 'px');
        scene.style.setProperty('--lyric-px', Math.min(36.48, Math.max(21.44, width * .0275)) * large + 'px');
        scene.style.setProperty('--subtitle-px', Math.min(18.24, Math.max(15.04, width * .0128)) * large + 'px');
      }
      const scale = Math.min(
        1,
        Math.max(0, scene.clientHeight - 12) / content.scrollHeight,
        (scene.clientWidth - 12) / content.scrollWidth,
      );
      content.style.setProperty('--scene-scale', String(scale));
      // A wrapped translation changes the distance to both adjacent lines.
      const focus = rail.indexOf(content);
      if (focus < 0) return;
      if (style === 'monet') {
        // Keep long translations clear of the rail's top/bottom mask.
        const fitHeight = (scene.clientHeight * .88) / content.scrollHeight;
        positionMonetRail(rail, focus, scene.clientHeight, Math.min(scale, fitHeight));
        return;
      }
      const heights = rail.map(node => node.offsetHeight);
      const gap = Math.min(32, scene.clientHeight * 0.07);
      rail[focus].style.setProperty('--line-shift', '0px');
      for (const direction of [-1, 1]) {
        let edge = (heights[focus] * scale) / 2;
        for (let i = focus + direction; i >= 0 && i < rail.length; i += direction) {
          rail[i].style.setProperty('--line-shift', direction * (edge + gap + heights[i] / 2) + 'px');
          edge += gap + heights[i];
        }
      }
    };
    const next = rows[focusIndex + 1];
    const duration = next ? (next.line.time - current.line.time) * 1000 : 1000;
    scene.style.setProperty('--line-duration', Math.max(0, Math.min(340, duration * 0.6)) + 'ms');
    const resize = new ResizeObserver(fit);
    const stage = scene.closest('.music-page-stage');
    if (stage && style === 'monet') resize.observe(stage);
    for (const node of new Set([scene, content.parentElement!, content, ...rail])) resize.observe(node);
    fit();
    return () => resize.disconnect();
  }, [current, focusIndex, style, rows, profile]);
  const neighbors = style === 'still' || style === 'monet';
  return (
    <div ref={root} className="lyric-scene" data-style={style} data-moving={moving} data-motion={motion}
      style={profile ? ({ '--rail-scroll': profile.scroll, '--rail-scale': profile.scale } as CSSProperties) : undefined}>
      {style === 'lumiere' && (
        <>
          <div className="scene-echo" aria-hidden="true">
            <span>{rows[focusIndex - 1]?.line.text}</span>
            <span>{current.line.text}</span>
          </div>
          <div className="scene-light" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>
        </>
      )}
      {style === 'claddagh' && <div className="scene-orbit" aria-hidden="true" />}
      {neighbors ? (
        <div className="scene-neighbors">
          {rows.slice(Math.max(0, focusIndex - 2), focusIndex + 3).map((row, i) => {
            const delta = i - Math.min(focusIndex, 2),
              selected = row === current;
            if (style === 'still' && Math.abs(delta) > 1) return null;
            return (
              <button
                key={row.line.time + ':' + row.line.text}
                type="button"
                aria-current={selected || undefined}
                aria-label={[row.line.text, row.translation].filter(Boolean).join(' ')}
                className="scene-neighbor"
                data-distance={Math.abs(delta)}
                data-upcoming={delta > 0 || undefined}
                onClick={() => seek(row.line.time)}
              >
                {selected && style === 'still' ? (
                  <span className="scene-words">{row.line.text}</span>
                ) : selected ? (
                  <SceneWords
                    row={row}
                    verse={verse}
                    cue={cue}
                    style={style}
                    moving={moving}
                    motion={motion && style !== 'still'}
                    position={position}
                    getPosition={getPosition}
                  />
                ) : (
                  <span>{row.line.text}</span>
                )}
                {row.translation && <small>{row.translation}</small>}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          <div key={current.line.time + current.line.text} className="scene-current" aria-current="true">
            <div className="scene-fit">
              <SceneWords
                key={style}
                row={current}
                mistWriter={mistWriter}
                verse={verse}
                cue={cue}
                style={style}
                moving={moving}
                motion={motion}
                position={position}
                getPosition={getPosition}
              />
              {current.translation && (style === 'claddagh' && motion
                ? <RingTranslation text={current.translation} />
                : <p className="scene-translation">{current.translation}</p>)}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
