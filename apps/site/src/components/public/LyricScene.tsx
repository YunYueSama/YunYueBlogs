'use client';
import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { compileLyricCharacters, type LyricLine } from './lyrics';
import type { LyricStyle } from './music-appearance';

export type SceneRow = { line: LyricLine; end: number; translation?: string };
type Props = {
  row: SceneRow;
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
        x = Math.max(minX, Math.min(maxX, side * width * 0.22 + radius * Math.cos(angle)));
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

/** Layout is prepared once; playback frames only paint the active line's existing nodes. */
const SceneWords = memo(function SceneWords({ row, style, moving, motion, position, getPosition }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const timed = Boolean(row.line.words?.length);
  const seekPosition = moving ? null : position;
  const prepared = useMemo(() => {
    const characters = Array.from(row.line.text);
    const timings = row.line.words?.length
      ? compileLyricCharacters(row.line, row.end)
      : characters.map(() => ({ start: row.line.time, duration: 0.001 }));
    const words: { text: string; offset: number; start: number; end: number }[] = [];
    let offset = 0;
    for (const { segment } of new Intl.Segmenter('zh', { granularity: 'word' }).segment(row.line.text)) {
      const count = Array.from(segment).length,
        first = timings[offset],
        last = timings[offset + count - 1];
      if ((!segment.trim() || /^[\p{P}\p{S}]+$/u.test(segment)) && words.length)
        words[words.length - 1].text += segment;
      else words.push({ text: segment, offset, start: first.start, end: last.start + last.duration });
      offset += count;
    }
    const middle = (words.length - 1) / 2;
    const weight = (index: number) =>
      Math.min(4, words[index].text.trim().length) * 0.04 - Math.abs(index - middle) / words.length;
    const hero = words.reduce((at, _, i) => (weight(i) > weight(at) ? i : at), 0);
    return { characters, timings, words, hero };
  }, [row]);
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
    // Plain LRC has no word boundaries. Highlight the whole line without inventing timings.
    if (!timed && style !== 'claddagh') return;
    const chars = [...el.querySelectorAll<HTMLElement>('[data-character]')];
    const words = [...el.querySelectorAll<HTMLElement>('[data-word]')];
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
        let sung = 0;
        prepared.timings.forEach((mark, i) => {
          const amount = clamp((time - mark.start) / mark.duration);
          sung += amount;
          const progress = timed ? Math.round(amount * 1000) / 10 : 100;
          if (chars[i] && progress !== lastPaint[i]) {
            chars[i].style.setProperty('--character-progress', progress + '%');
            // Only the syllable being sung needs clipped gradient text.
            chars[i].style.color =
              progress === 0 ? 'var(--music-ink)' : progress === 100 ? 'var(--accent-ink)' : '';
            lastPaint[i] = progress;
          }
        });
        words.forEach((word, i) => {
          const mark = prepared.words[i];
          const enter = motion ? 1 - Math.pow(1 - clamp((time - mark.start + 0.16) / 0.5), 3) : 1;
          const light = time < mark.start ? 0.79 : time <= mark.end ? 1 : 0.9;
          if (motion && style !== 'monet') {
            const t = Math.max(0, time - mark.start);
            const pulse =
              Math.min(1.06, 1 - Math.exp(-10 * t) * (Math.cos(10 * t) + Math.sin(10 * t))) *
              (1 - clamp((time - mark.end) / 0.48)) ** 2;
            if (pulse !== lastPulse[i]) {
              word.style.setProperty('--pulse', pulse.toFixed(3));
              lastPulse[i] = pulse;
            }
          }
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
          const radius = width * 0.54;
          const index = Math.min(sung, chars.length - 1);
          const left = Math.floor(index);
          const center = (advances[0] + advances[advances.length - 1]) / 2;
          const current = advances[left] + (index - left) * (advances[Math.ceil(index)] - advances[left]);
          const focus = timed
            ? center + (current - center) * clamp(1 + (time - row.line.time) / 0.42)
            : center;
          const span = Math.max(1, advances[advances.length - 1]);
          const scale = Math.min(1, ((timed ? 3.9 : 1.84) * radius) / span);
          // Tilt and curvature share the vertical space left above the paired translation.
          const travel = Math.max(0, (height - glyphHeight * 1.2) / 2);
          const arcHeight = Math.min(radius * 0.09, travel * 0.53);
          const tilt = -Math.min(0.25, (travel - arcHeight) / Math.max(1, radius));
          chars.forEach((node, i) => {
            const angle = ((advances[i] - focus) * scale) / Math.max(1, radius);
            const depth = (1 + Math.cos(angle)) / 2;
            const u = radius * Math.sin(angle) * (0.48 + 0.52 * depth);
            const v = arcHeight * Math.cos(angle);
            const x = u * Math.cos(tilt) - v * Math.sin(tilt);
            const y = u * Math.sin(tilt) + v * Math.cos(tilt);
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
              rotation.toFixed(3) +
              'rad) scale(' +
              (Math.max(0.6, scale) * (0.55 + 0.45 * depth)).toFixed(3) +
              ')';
            node.style.opacity = String(clamp((1.64 - Math.abs(angle)) / 0.65) * (0.38 + 0.62 * depth));
          });
        }
      }
      if (moving && timed) frame = requestAnimationFrame(paint);
    };
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      measureRing();
      if (!moving || !timed) {
        lastFrame = -Infinity;
        paint(performance.now());
      }
    });
    if (style === 'claddagh' && motion) resize.observe(el);
    paint(performance.now());
    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
    };
  }, [prepared, style, moving, motion, seekPosition, getPosition, timed]);
  const character = (text: string, index: number) => (
    <span
      key={index}
      data-character={index}
      className="lyric-karaoke-character sung-word"
      aria-hidden="true"
    >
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
  const length = prepared.characters.length;
  const count = Math.min(
    prepared.words.length,
    style === 'tilt' ? (length < 6 ? 1 : length < 17 ? 2 : length < 30 ? 3 : 4) : length < 10 ? 2 : 3,
  );
  const cuts = [0];
  let cursor = 0;
  for (let i = 0; i < prepared.words.length; i++) {
    cursor += Array.from(prepared.words[i].text).length;
    const remaining = prepared.words.length - i - 1,
      needed = count - cuts.length;
    const nextLength = Array.from(prepared.words[i + 1]?.text || '').length;
    if (needed > 0 && (cursor + nextLength / 2 >= (length * cuts.length) / count || remaining === needed))
      cuts.push(i + 1);
  }
  return (
    <div
      ref={root}
      className={'scene-words' + (!timed ? ' line-timed' : '')}
      data-timing={timed ? 'word' : 'line'}
      data-long={prepared.characters.length > 28 || undefined}
      aria-label={row.line.text}
    >
      {style === 'claddagh'
        ? prepared.characters.map(character)
        : style === 'partita' || style === 'tilt'
          ? cuts.map((start, i) => (
              <span
                className="scene-word-row"
                data-emphasis={i === Math.floor(count / 2) || undefined}
                key={i}
              >
                {prepared.words.slice(start, cuts[i + 1]).map((item, j) => word(item, start + j))}
              </span>
            ))
          : prepared.words.map(word)}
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
      const heights = rail.map((node) => node.offsetHeight);
      const gap = Math.min(22, scene.clientHeight * 0.028);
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
  }, [current, focusIndex, style, rows]);
  const neighbors = style === 'still' || style === 'monet';
  return (
    <div ref={root} className="lyric-scene" data-style={style} data-moving={moving} data-motion={motion}>
      {style === 'lumiere' && (
        <div className="scene-echo" aria-hidden="true">
          <span>{rows[focusIndex - 1]?.line.text}</span>
          <span>{rows[focusIndex + 1]?.line.text}</span>
        </div>
      )}
      {style === 'lumiere' && (
        <div className="scene-light" aria-hidden="true">
          <i />
          <i />
          <i />
        </div>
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
                onClick={() => seek(row.line.time)}
              >
                {selected && style === 'still' ? (
                  <span className="scene-words">{row.line.text}</span>
                ) : selected ? (
                  <SceneWords
                    row={row}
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
