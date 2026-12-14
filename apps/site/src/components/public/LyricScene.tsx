'use client';
import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties } from 'react';
import { compileLyricCharacters, type LyricLine } from './lyrics';
import type { LyricStyle } from './music-appearance';

export type SceneRow = { line: LyricLine; end: number; translation?: string };
type Props = { row: SceneRow; style: LyricStyle; moving: boolean; motion: boolean; position: number; getPosition: () => number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** Layout is prepared once; playback frames only paint the active line's existing nodes. */
const SceneWords = memo(function SceneWords({ row, style, moving, motion, position, getPosition }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const timed = Boolean(row.line.words?.length);
  const prepared = useMemo(() => {
    const characters = Array.from(row.line.text);
    const timings = row.line.words?.length ? compileLyricCharacters(row.line, row.end) : characters.map(() => ({ start: row.line.time, duration: .001 }));
    const words: {text:string; offset:number; start:number; end:number}[] = [];
    let offset = 0;
    for (const { segment } of new Intl.Segmenter('zh', {granularity:'word'}).segment(row.line.text)) {
      const count = Array.from(segment).length, first = timings[offset], last = timings[offset + count - 1];
      if ((!segment.trim() || /^[\p{P}\p{S}]+$/u.test(segment)) && words.length) words[words.length - 1].text += segment;
      else words.push({text:segment,offset,start:first.start,end:last.start+last.duration});
      offset += count;
    }
    const hero = words.reduce((at,word,i) => word.text.length > words[at].text.length ? i : at, 0);
    return {characters,timings,words,hero};
  }, [row]);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    // Plain LRC has no word boundaries. Highlight the whole line without inventing timings.
    if (!timed) return;
    const chars = [...el.querySelectorAll<HTMLElement>('[data-character]')];
    const words = [...el.querySelectorAll<HTMLElement>('[data-word]')];
    const lastPaint = new Float64Array(chars.length).fill(-1);
    const lastEnter = new Float64Array(words.length).fill(-1);
    const lastLight = new Float64Array(words.length).fill(-1);
    let frame = 0, width = el.clientWidth, height = el.clientHeight, lastFrame = -Infinity;
    let advance = style === 'claddagh' ? parseFloat(getComputedStyle(el).fontSize) * 1.06 : 0;
    const paint = (stamp: number) => {
      if (stamp - lastFrame >= 1000 / 60 - 1) {
        lastFrame = stamp;
        const time = getPosition();
        let sung = 0;
        prepared.timings.forEach((mark,i) => {
          const amount = clamp((time - mark.start) / mark.duration);
          sung += amount;
          const progress = Math.round(amount * 1000) / 10;
          if (chars[i] && progress !== lastPaint[i]) {
            chars[i].style.setProperty('--character-progress', progress + '%');
            lastPaint[i] = progress;
          }
        });
        words.forEach((word,i) => {
          const mark = prepared.words[i];
          const enter = motion ? 1 - Math.pow(1 - clamp((time - mark.start + .16) / .5), 3) : 1;
          const light = time < mark.start ? .74 : time <= mark.end ? 1 : .92;
          if (lastEnter[i] !== enter) {
            word.style.setProperty('--word-enter', enter.toFixed(3));
            lastEnter[i] = enter;
          }
          if (lastLight[i] !== light) {
            word.style.setProperty('--word-light', String(light));
            lastLight[i] = light;
          }
        });
        if (style === 'claddagh' && motion) {
          const radius = Math.max(1, width * .43), step = Math.min(.45, advance / radius);
          const focus = Math.min(sung, chars.length - 1);
          chars.forEach((node,i) => {
            const angle = (i - focus) * step;
            const front = Math.cos(angle), x = Math.sin(angle) * radius;
            const y = (1 - front) * Math.min(height * .3, 85);
            node.style.transform = `translate(${x.toFixed(2)}px,${(-y).toFixed(2)}px) rotate(${(angle * -13).toFixed(2)}deg) scale(${(.7 + .3 * Math.max(0,front)).toFixed(3)})`;
            node.style.opacity = Math.abs(angle) > Math.PI ? '0' : String(Math.max(0,front * .8 + .2));
          });
        }
      }
      if (moving) frame = requestAnimationFrame(paint);
    };
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      height = entry.contentRect.height;
      advance = parseFloat(getComputedStyle(el).fontSize) * 1.06;
      if (!moving) { lastFrame = -Infinity; paint(performance.now()); }
    });
    if (style === 'claddagh' && motion) resize.observe(el);
    paint(performance.now());
    return () => { cancelAnimationFrame(frame); resize.disconnect(); };
  }, [prepared, style, moving, motion, position, getPosition, timed]);
  const character = (text: string, index: number) => <span key={index} data-character={index} className="lyric-karaoke-character sung-word" aria-hidden="true">{text === ' ' ? '\u00a0' : text}</span>;
  const word = (item: typeof prepared.words[number], index: number) => <span key={index} data-word={index} data-hero={index === prepared.hero || undefined} className="scene-word"
    style={{'--word-order':index,'--word-angle':((index % 3) - 1) * 2 + 'deg'} as CSSProperties}>
    {Array.from(item.text).map((text,i)=>character(text,item.offset+i))}
  </span>;
  const groupSize = Math.max(1, Math.ceil(prepared.words.length / (prepared.characters.length < 8 ? 2 : 3)));
  return <div ref={root} className={'scene-words' + (!timed ? ' line-timed' : '')} data-timing={timed ? 'word' : 'line'} data-long={prepared.characters.length > 28 || undefined} aria-label={row.line.text}>
    {style === 'claddagh' ? prepared.characters.map(character)
      : style === 'partita' || style === 'tilt'
        ? Array.from({length:Math.ceil(prepared.words.length/groupSize)},(_,i)=><span className="scene-word-row" key={i}>{prepared.words.slice(i*groupSize,(i+1)*groupSize).map((item,j)=>word(item,i*groupSize+j))}</span>)
        : prepared.words.map(word)}
  </div>;
});

export function LyricScene({ rows, active, style, moving, motion, position, getPosition, seek }: {
  rows: SceneRow[]; active: number; style: LyricStyle; moving: boolean; motion: boolean;
  position: number; getPosition: () => number; seek: (time: number) => void;
}) {
  const current = rows[Math.max(0,active)];
  const root = useRef<HTMLDivElement>(null);
  // Long translated lines and small landscape windows can exceed a scene's canvas.
  // Fit once on content/viewport changes; playback frames never measure layout.
  useLayoutEffect(() => {
    const scene = root.current!;
    const content = scene.querySelector<HTMLElement>('.scene-current, .scene-neighbor[aria-current]');
    if (!content) return;
    const rail = Array.from(scene.querySelectorAll<HTMLElement>('.scene-neighbor'));
    const fit = () => {
      const scale = Math.min(1, Math.max(0,scene.clientHeight - 12) / content.scrollHeight,
        (scene.clientWidth - 12) / content.scrollWidth);
      content.style.setProperty('--scene-scale', String(scale));
      // A wrapped translation changes the distance to both adjacent lines.
      const focus = rail.indexOf(content);
      if (focus < 0) return;
      const heights = rail.map(node => node.offsetHeight);
      const gap = Math.min(22, scene.clientHeight * .028);
      rail[focus].style.setProperty('--line-shift', '0px');
      for (const direction of [-1, 1]) {
        let edge = heights[focus] * scale / 2;
        for (let i = focus + direction; i >= 0 && i < rail.length; i += direction) {
          rail[i].style.setProperty('--line-shift', direction * (edge + gap + heights[i] / 2) + 'px');
          edge += gap + heights[i];
        }
      }
    };
    const next = rows[Math.max(0, active) + 1];
    const duration = next ? (next.line.time - current.line.time) * 1000 : 1000;
    scene.style.setProperty('--line-duration', Math.max(0, Math.min(340, duration * .6)) + 'ms');
    const resize = new ResizeObserver(fit);
    for (const node of new Set([scene, content.parentElement!, content, ...rail])) resize.observe(node);
    fit();
    return () => resize.disconnect();
  }, [current,active,style,rows]);
  const neighbors = style === 'still' || style === 'monet';
  return <div ref={root} className="lyric-scene" data-style={style} data-moving={moving} data-motion={motion}>
    {style === 'nebbia' && <div className="scene-fog" aria-hidden="true"><i/><i/><i/><i/><i/><i/></div>}
    {style === 'lumiere' && <div className="scene-light" aria-hidden="true"><i/><i/><i/></div>}
    {style === 'claddagh' && <div className="scene-orbit" aria-hidden="true"/>}
    {neighbors ? <div className="scene-neighbors">{rows.slice(Math.max(0,active-2),Math.max(0,active)+3).map(row=>{
      const delta=rows.indexOf(row)-Math.max(0,active), selected=row===current;
      if(style==='still' && Math.abs(delta)>1)return null;
      return <button key={row.line.time+':'+row.line.text} type="button" aria-current={selected || undefined} aria-label={[row.line.text,row.translation].filter(Boolean).join(' ')}
        className="scene-neighbor" data-distance={Math.abs(delta)} onClick={()=>seek(row.line.time)}>
        {selected ? <SceneWords row={row} style={style} moving={moving} motion={motion && style!=='still'} position={position} getPosition={getPosition}/> : <span>{row.line.text}</span>}
        {row.translation && <small>{row.translation}</small>}
      </button>;
    })}</div> : <>
      <div key={current.line.time+current.line.text} className="scene-current" aria-current="true">
        <div className="scene-fit">
          <SceneWords key={style} row={current} style={style} moving={moving} motion={motion} position={position} getPosition={getPosition}/>
          {current.translation && <p className="scene-translation">{current.translation}</p>}
        </div>
      </div>
    </>}
  </div>;
}
