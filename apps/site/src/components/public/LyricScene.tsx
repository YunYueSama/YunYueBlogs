'use client';
import { memo, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { compileLyricCharacters, type LyricLine } from './lyrics';
import { sampleCurve, useLyricMotion } from './lyric-motion';
import type { LyricStyle } from './music-appearance';

export type SceneRow = { line: LyricLine; end: number; translation?: string };
type Props = {
  row: SceneRow;
  verse: ReturnType<typeof prepareVerse>;
  cue: ReturnType<typeof useLyricMotion>['cue'];
  style: LyricStyle;
  moving: boolean;
  motion: boolean;
  position: number;
  getPosition: () => number;
};
const clamp = (value: number) => Math.max(0, Math.min(1, value));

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
      : characters.map(() => ({ start: row.line.time, duration: 0.001 }));
  const words: { text: string; offset: number; start: number; end: number }[] = [];
  let offset = 0;
  const locale = /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(row.line.text) ? 'ja' : 'zh';
  for (const { segment } of new Intl.Segmenter(locale, { granularity: 'word' }).segment(row.line.text)) {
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
const SceneWords = memo(function SceneWords({ row, verse, cue, style, moving, motion, position, getPosition }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const timed = Boolean(row.line.words?.length);
  const writing = useRef<((cursor: number) => void) | undefined>(undefined);
  const written = useRef(0);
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
    const groups = style === 'partita' ? stepsAvailable : cue?.groups ?? (style === 'nebbia'
      ? Math.min(6, 1 + Math.ceil((length - 1) / 3))
      : Math.ceil(length / 6));
    const cuts = splitWords(words, length, Math.min(words.length, groups));
    const rows = cuts.map((start, i) => {
      const end = cuts[i + 1] ?? words.length;
      return { start, end, size: (words[end]?.offset ?? length) - words[start].offset };
    });
    return { ...verse, rows };
  }, [verse, style, cue?.groups, stepsAvailable]);

  useLayoutEffect(() => {
    const el = root.current;
    if (!el || style !== 'nebbia' || !motion) return;
    const abort = new AbortController();
    // Defer the dictionary until the reader actually chooses the fog scene.
    void import('./mist-writing')
      .then(async ({ mistWriter }) => {
        if (abort.signal.aborted) return;
        const paint = await mistWriter(el, prepared.characters, abort.signal);
        if (abort.signal.aborted) return;
        writing.current = paint;
        paint?.(written.current);
      })
      .catch(() => {
        /* The normal text remains available if the lazy chunk fails offline. */
      });
    return () => {
      abort.abort();
      writing.current = undefined;
    };
  }, [style, prepared, motion]);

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
    let frame = 0,
      width = el.clientWidth,
      height = el.clientHeight,
      lastFrame = -Infinity;
    let advances: number[] = [],
      glyphHeight = 0;
    const measureRing = () => {
      const widths = chars.map((c) => c.offsetWidth);
      glyphHeight = chars[0]?.offsetHeight || 0;
      let cursor = 0;
      advances = widths.map((w) => {
        const center = cursor + w / 2;
        cursor += w;
        return center;
      });
    };
    if (style === 'claddagh') measureRing();
    const paint = (stamp: number) => {
      if (stamp - lastFrame >= 1000 / 60 - 1) {
        lastFrame = stamp;
        const time = getPosition();
        // Following the audio clock keeps a paused seek and a live frame identical.
        // When browsing a future line, show the composition without waiting for playback.
        const preview = !motion || time < row.line.time || (time === 0 && !moving);
        if (light) {
          const at = preview ? 1 : clamp((time - row.line.time) / light.duration);
          const frame = light.frames[Math.round(at * (light.frames.length - 1))];
          el.style.opacity = String(frame.alpha);
          el.style.filter = frame.blur ? 'blur(' + frame.blur + 'px)' : '';
          el.style.transform = frame.scale === 1 ? '' : 'scale(' + frame.scale + ')';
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
          sung += amount;
          const progress = timed ? Math.round(amount * 1000) / 10 : 100;
          if (!writing.current && chars[i] && progress !== lastPaint[i]) {
            chars[i].style.setProperty('--character-progress', progress + '%');
            // Only the syllable being sung needs clipped gradient text.
            chars[i].style.color =
              progress === 0 ? 'var(--waiting-ink, var(--music-ink))' : progress === 100 ? 'var(--accent-ink)' : '';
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
        if (style === 'nebbia') {
          written.current = preview ? chars.length : Math.min(chars.length, sung);
          writing.current?.(written.current);
        }
        if (style !== 'claddagh' && !(style === 'nebbia' && writing.current))
          words.forEach((word, i) => {
            const mark = prepared.words[i];
            const enter = preview ? 1 : 1 - Math.pow(1 - clamp((time - mark.start + 0.16) / 0.5), 3);
            const light = time < mark.start ? 0.79 : time <= mark.end ? 1 : cue?.rest ?? 0.9;
            const curve = cue?.pulses?.[i];
            const pulse = curve && !preview ? sampleCurve(curve, time) : 0;
            if (lastPulse[i] !== pulse) {
              word.style.setProperty('--pulse', pulse.toFixed(3));
              lastPulse[i] = pulse;
            }
            if (style === 'monet') return;
            if (lastEnter[i] !== enter) {
              word.style.setProperty('--word-enter', enter.toFixed(3));
              lastEnter[i] = enter;
            }
            if (lastLight[i] !== light) {
              word.style.setProperty('--word-light', String(light));
              lastLight[i] = light;
            }
          });
        if (style === 'claddagh' && motion && advances.length) {
          // Leave space for the largest focused glyph and for the translation below.
          const travel = Math.max(0, (height - glyphHeight * 1.65) / 2);
          const radius = Math.max(1, Math.min(width * 0.59, travel * 1.46));
          const index = cue?.orbit ? sampleCurve(cue.orbit, time) : Math.min(sung, chars.length - 1);
          const left = Math.min(Math.floor(index), Math.max(0, advances.length - 2));
          const center = (advances[0] + advances[advances.length - 1]) / 2;
          const current = advances[left] + (index - left) * ((advances[left + 1] ?? advances[left]) - advances[left]);
          const focus =
            timed && !preview
              ? center + (current - center) * clamp(1 + (time - row.line.time) / 0.42)
              : center;
          const span = Math.max(1, advances[advances.length - 1]);
          const scale = Math.min(1.32, ((timed && !preview ? 4.2 : 1.95) * radius) / span);
          const arcHeight = radius * 0.16;
          const tilt = -Math.PI / 4;
          chars.forEach((node, i) => {
            const angle = ((advances[i] - focus) * scale) / Math.max(1, radius);
            const depth = (1 + Math.cos(angle)) / 2;
            const u = radius * Math.sin(angle * 0.88);
            const v = arcHeight * (Math.cos(angle) - 0.7);
            const x = u * Math.cos(tilt) - v * Math.sin(tilt);
            const y = Math.max(-travel, Math.min(travel, u * Math.sin(tilt) + v * Math.cos(tilt)));
            const rotation =
              tilt -
              Math.atan(
                (arcHeight * Math.sin(angle)) / Math.max(1, radius * Math.max(0.18, Math.cos(angle))),
              );
            node.style.transform =
              'translate(' +
              x.toFixed(1) +
              'px,' +
              y.toFixed(1) +
              'px) rotate(' +
              Math.max(-0.663, Math.min(0.663, rotation)).toFixed(3) +
              'rad) scale(' +
              (
                Math.min(1, Math.max(0.45, scale)) *
                (0.28 + 0.72 * depth ** 1.5) *
                (1 + 0.28 * clamp(1 - Math.abs(angle) / 0.46) ** 2)
              ).toFixed(3) +
              ')';
            node.style.opacity = String(clamp((1.32 - Math.abs(angle)) / 0.48) * (0.38 + 0.62 * depth));
          });
        }
      }
      if (moving && (timed || style === 'nebbia' || (light && getPosition() < row.line.time + light.duration))) frame = requestAnimationFrame(paint);
    };
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      if (steps.length) measureSteps();
      else measureRing();
      if (!moving || !timed) {
        lastFrame = -Infinity;
        paint(performance.now());
      }
    });
    if ((style === 'claddagh' && motion) || (steps.length && subtitle)) resize.observe(el);
    paint(performance.now());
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
  }, [prepared, cue, style, moving, motion, seekPosition, getPosition, timed]);
  const character = (text: string, index: number) => (
    <span key={index} data-character={index} className="lyric-karaoke-character sung-word" aria-hidden="true">
      {text === ' ' ? '\u00a0' : text}
    </span>
  );
  const word = (item: (typeof prepared.words)[number], index: number) => (
    <span
      key={index}
      data-word={index}
      data-hero={index === prepared.hero || undefined}
      className="scene-word"
      style={{ '--word-order': index, '--word-angle': ((index % 3) - 1) * 2 + 'deg' } as CSSProperties}
    >
      {Array.from(item.text).map((text, i) => character(text, item.offset + i))}
    </span>
  );
  const { columns, rows } = prepared;
  const group = ({ start, end }: (typeof rows)[number], i: number) => (
    <span className="scene-word-row" data-emphasis={i === Math.floor(rows.length / 2) || undefined} key={i}>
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

export function LyricScene({
  rows,
  active,
  style,
  moving,
  motion,
  position,
  getPosition,
  seek,
}: {
  rows: SceneRow[];
  active: number;
  style: LyricStyle;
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
      const scale = Math.min(
        1,
        Math.max(0, scene.clientHeight - 12) / content.scrollHeight,
        (scene.clientWidth - 12) / content.scrollWidth,
      );
      content.style.setProperty('--scene-scale', String(scale));
      // A wrapped translation changes the distance to both adjacent lines.
      const focus = rail.indexOf(content);
      if (focus < 0) return;
      const heights = rail.map((node, i) =>
        node.offsetHeight * Math.max(scene.clientWidth <= 400 ? .83 : 0, profile?.tones[i - focus + 2]?.scale ?? 1),
      );
      const gap =
        style === 'still'
          ? Math.min(32, scene.clientHeight * 0.07)
          : Math.min(22, scene.clientHeight * 0.028);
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
            const tone = profile?.tones[delta + 2];
            return (
              <button
                key={row.line.time + ':' + row.line.text}
                type="button"
                aria-current={selected || undefined}
                aria-label={[row.line.text, row.translation].filter(Boolean).join(' ')}
                className="scene-neighbor"
                style={tone ? ({
                  '--tone-scale':tone.scale, '--tone-alpha':tone.alpha, '--tone-blur':tone.blur+'px',
                } as CSSProperties) : undefined}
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
                verse={verse}
                cue={cue}
                style={style}
                moving={moving}
                motion={motion}
                position={position}
                getPosition={getPosition}
              />
              {current.translation && <p className="scene-translation">{current.translation}</p>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
