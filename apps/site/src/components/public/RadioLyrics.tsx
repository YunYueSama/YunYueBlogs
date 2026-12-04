'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Music2 } from 'lucide-react';
import { usePlayer } from './PlayerProvider';
import { lineAt, parseLyrics, type LyricLine } from './lyrics';
import { LyricScene } from './LyricScene';
import type { LyricStyle } from './music-appearance';
import '../../styles/radio-lyrics.css';

function alignTranslations(lines: LyricLine[], translated: LyricLine[]) {
  const byLine = new Map<LyricLine,string>();
  for (const entry of translated) {
    const i=lineAt(lines,entry.time), before=lines[i], after=lines[i+1];
    const row=before && (!after || entry.time-before.time<=after.time-entry.time) ? before : after;
    if(!row || Math.abs(row.time-entry.time)>.4)continue;
    byLine.set(row,[byLine.get(row),entry.text].filter(Boolean).join('\n'));
  }
  return byLine;
}

export function RadioLyrics({shown=true,appearance='monet'}:{shown?:boolean;appearance?:LyricStyle}) {
  const {lyrics,time,getPlaybackPosition,phase,duration,lyricState,seek,refreshLyrics,setLyricsVisible}=usePlayer();
  const root=useRef<HTMLElement>(null);
  const [visible,setVisible]=useState(false),[motion,setMotion]=useState(false),[active,setActive]=useState(-1);
  const {lines,translations}=useMemo(()=>{
    const original=parseLyrics(lyrics.original,-(lyrics.offsetMs||0)), translated=parseLyrics(lyrics.translation,-(lyrics.offsetMs||0));
    return {lines:original.length?original:translated,translations:alignTranslations(original,translated)};
  },[lyrics]);
  const rows=useMemo(()=>lines.map((line,i)=>{
    let next=i+1;while(next<lines.length&&lines[next].time===line.time)next++;
    const last=line.words?.at(-1);
    return {line,end:line.duration!==undefined?line.time+line.duration:lines[next]?.time??(duration||(last?last.time+(last.duration??0):line.time+Math.max(2,Array.from(line.text).length*.24))),translation:translations.get(line)};
  }),[lines,duration,translations]);
  useEffect(()=>{setLyricsVisible(shown);return()=>setLyricsVisible(false);},[shown,setLyricsVisible]);
  useEffect(()=>{
    const reduce=matchMedia('(prefers-reduced-motion: reduce)'),contrast=matchMedia('(forced-colors: active)');
    let intersecting=false;
    const update=()=>{setVisible(intersecting&&!document.hidden);setMotion(!reduce.matches&&!contrast.matches);};
    const observer=new IntersectionObserver(([entry])=>{intersecting=entry.isIntersecting;update();});
    if(root.current)observer.observe(root.current);
    reduce.addEventListener('change',update);contrast.addEventListener('change',update);document.addEventListener('visibilitychange',update);update();
    return()=>{observer.disconnect();reduce.removeEventListener('change',update);contrast.removeEventListener('change',update);document.removeEventListener('visibilitychange',update);};
  },[]);
  useLayoutEffect(()=>{
    let timer:ReturnType<typeof setTimeout> | undefined,lastActive=-2;
    const sample=()=>{
      const next=lineAt(lines,getPlaybackPosition());
      if(next!==lastActive){lastActive=next;setActive(next);}
      // Word paint follows the media clock independently; line lookup needs no 60 Hz render loop.
      if(phase==='playing'&&visible&&shown)timer=setTimeout(sample,appearance==='still'?100:32);
    };sample();return()=>clearTimeout(timer);
  },[lines,phase,visible,shown,time,getPlaybackPosition,appearance]);
  const instrumental=lines.some(line=>/^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text))&&lines.every(line=>/^纯音乐(?:[，,]\s*请欣赏)?[。！!.]?$/.test(line.text)||/^(?:作曲|编曲|制作人|演奏)\s*[:：]/.test(line.text));
  return <section ref={root} className="synced-lyrics" aria-label="同步歌词">
    {!!lines.length&&!instrumental&&<span className="shell-sr">{lines.some(line=>line.words?.length)?'逐词同步':'按行估时'}</span>}
    {lyricState==='loading'&&<div role="status" className="lyric-empty"><Music2 size={28}/><span>正在读取歌词…</span></div>}
    {lyricState==='error'&&<div role="status" className="lyric-empty"><Music2 size={28}/><span>歌词暂时无法加载。</span><button type="button" className="radio-text-action" onClick={refreshLyrics}>重试</button></div>}
    {lyricState==='ready'&&(instrumental||!rows.length)&&<div className="lyric-empty"><Music2 size={28}/><strong>{instrumental?'纯音乐':'暂时没有同步歌词'}</strong></div>}
    {shown&&visible&&lyricState==='ready'&&!instrumental&&!!rows.length&&<LyricScene rows={rows} active={active} style={appearance} moving={phase==='playing'&&visible&&shown&&motion} motion={motion} position={time} getPosition={getPlaybackPosition} seek={seek}/>}
  </section>;
}
