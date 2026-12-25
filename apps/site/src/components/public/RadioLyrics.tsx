'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Music2 } from 'lucide-react';
import { usePlaybackTime, usePlayer } from './PlayerProvider';
import { lineAt, parseLyrics, alignTranslations, isInstrumentalLyrics } from './lyrics';
import { LyricScene } from './LyricScene';
import { staticMusicMedia, type LyricStyle } from './music-appearance';
import type { MistWriter } from './mist-writing';
import '../../styles/radio-lyrics.css';


export function RadioLyrics({shown=true,appearance='monet'}:{shown?:boolean;appearance?:LyricStyle}) {
  const {lyrics,clock,getPlaybackPosition,phase,duration,lyricState,seek,refreshLyrics,setLyricsVisible}=usePlayer();
  const root=useRef<HTMLElement>(null);
  const [visible,setVisible]=useState(false),[motion,setMotion]=useState(false),[active,setActive]=useState(-1);
  const [browsed,setBrowsed]=useState<number|null>(null);
  const moving=phase==='playing'&&motion&&browsed===null;
  // Moving glyphs read audio.currentTime themselves. A paused seek still needs a paint.
  const time=usePlaybackTime(shown&&visible&&!moving);
  const browseRef=useRef<number|null>(null), followTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function follow() { clearTimeout(followTimer.current);browseRef.current=null;setBrowsed(null); }
  const {lines,translations}=useMemo(()=>{
    const original=parseLyrics(lyrics.original,-(lyrics.offsetMs||0)), translated=parseLyrics(lyrics.translation,-(lyrics.offsetMs||0));
    return {lines:original.length?original:translated,translations:alignTranslations(original,translated)};
  },[lyrics]);
  const rows=useMemo(()=>lines.map((line,i)=>{
    let next=i+1;while(next<lines.length&&lines[next].time===line.time)next++;
    const last=line.words?.at(-1);
    return {line,end:line.duration!==undefined?line.time+line.duration:lines[next]?.time??(duration||(last?last.time+(last.duration??0):line.time+Math.max(2,Array.from(line.text).length*.24))),translation:translations.get(line)};
  }),[lines,duration,translations]);
  useEffect(()=>{follow();return()=>clearTimeout(followTimer.current);},[lines]);
  useEffect(()=>{
    const el=root.current;
    if(!el || !shown || !visible || !rows.length)return;
    let wheel=0,last=0,touchY=0;
    const browse=(direction:number)=>{
      const start=browseRef.current??Math.max(0,lineAt(lines,getPlaybackPosition()));
      browseRef.current=Math.max(0,Math.min(rows.length-1,start+direction));setBrowsed(browseRef.current);
      clearTimeout(followTimer.current);followTimer.current=setTimeout(follow,3000);
    };
    const onWheel=(event:WheelEvent)=>{
      if(event.ctrlKey || Math.abs(event.deltaX)>Math.abs(event.deltaY))return;
      event.preventDefault();wheel+=event.deltaY;
      if(Math.abs(wheel)>=25 && performance.now()-last>120){browse(Math.sign(wheel));wheel=0;last=performance.now();}
    };
    const onKey=(event:KeyboardEvent)=>{if(['ArrowUp','ArrowDown'].includes(event.key)){event.preventDefault();browse(event.key==='ArrowDown'?1:-1);}};
    const touchStart=(event:TouchEvent)=>{touchY=event.touches[0]?.clientY||0;};
    const touchMove=(event:TouchEvent)=>{const y=event.touches[0]?.clientY||touchY;if(Math.abs(touchY-y)>35){event.preventDefault();browse(touchY>y?1:-1);touchY=y;}};
    el.addEventListener('wheel',onWheel,{passive:false});el.addEventListener('keydown',onKey);
    el.addEventListener('touchstart',touchStart,{passive:true});el.addEventListener('touchmove',touchMove,{passive:false});
    return()=>{el.removeEventListener('wheel',onWheel);el.removeEventListener('keydown',onKey);el.removeEventListener('touchstart',touchStart);el.removeEventListener('touchmove',touchMove);};
  },[shown,visible,rows,lines,getPlaybackPosition]);
  useEffect(()=>{setLyricsVisible(shown);return()=>setLyricsVisible(false);},[shown,setLyricsVisible]);
  useLayoutEffect(()=>{
    const reduce=matchMedia(staticMusicMedia);
    const update=()=>setMotion(!reduce.matches);
    reduce.addEventListener('change',update);update();
    return()=>reduce.removeEventListener('change',update);
  },[]);
  useEffect(()=>{
    let intersecting=false;
    const update=()=>setVisible(intersecting&&!document.hidden);
    const observer=new IntersectionObserver(([entry])=>{intersecting=entry.isIntersecting;update();});
    if(root.current)observer.observe(root.current);
    document.addEventListener('visibilitychange',update);
    return()=>{observer.disconnect();document.removeEventListener('visibilitychange',update);};
  },[]);
  useLayoutEffect(()=>{
    if (!shown || !visible || !lines.length) return;
    let timer:ReturnType<typeof setTimeout> | undefined,lastActive=-2;
    const sample=()=>{
      clearTimeout(timer);
      const now=getPlaybackPosition(),next=lineAt(lines,now);
      if(next!==lastActive){lastActive=next;setActive(next);}
      // Native timeupdate and seeks correct this deadline. There is no 32 ms
      // polling loop during an instrumental introduction or between lines.
      if(phase==='playing' && lines[next+1])
        timer=setTimeout(sample,Math.max(8,(lines[next+1].time-now)*1000));
    };
    const unsubscribe=clock.subscribe(sample);
    sample();
    return()=>{unsubscribe();clearTimeout(timer);};
  },[lines,phase,visible,shown,clock,getPlaybackPosition]);
  const instrumental=isInstrumentalLyrics(lines);
  const showScene=shown&&visible&&lyricState==='ready'&&!instrumental&&!!rows.length;
  const needsMist=showScene&&appearance==='nebbia'&&motion;
  const [mist,setMist]=useState<{lines:typeof lines;writer?:MistWriter}>();
  useEffect(()=>{
    if(!needsMist){
      setMist(previous=>previous?.writer ? previous : undefined);
      return;
    }
    if(mist?.lines===lines)return;
    let cancelled=false;
    import('./mist-writing')
      .then(({prepareMistWriter})=>!cancelled ? prepareMistWriter(lines) : undefined)
      .catch(()=>undefined) // Keep synchronized DOM text when the offline cache is incomplete.
      .then(writer=>{if(!cancelled)setMist({lines,writer});});
    return ()=>{cancelled=true;};
  },[needsMist,lines,mist]);
  const preparingMist=needsMist&&mist?.lines!==lines;
  return <section ref={root} className="synced-lyrics" aria-label="同步歌词" tabIndex={0} data-following={browsed===null}>
    {!!lines.length&&!instrumental&&<span className="shell-sr">{lines.some(line=>line.words?.length)?'逐词同步':'逐行同步'}。方向键或滑动浏览歌词，三秒后自动跟随。</span>}
    {(lyricState==='loading'||preparingMist)&&<div role="status" className="lyric-empty"><Music2 size={28}/><span>{preparingMist?'正在准备笔画…':'正在读取歌词…'}</span></div>}
    {lyricState==='error'&&<div role="status" className="lyric-empty"><Music2 size={28}/><span>歌词暂时无法加载。</span><button type="button" className="radio-text-action" onClick={refreshLyrics}>重试</button></div>}
    {lyricState==='ready'&&(instrumental||!rows.length)&&<div className="lyric-empty">
      <Music2 size={28}/><strong>{instrumental?'纯音乐':'暂时没有同步歌词'}</strong>
      {!instrumental&&<button type="button" className="radio-text-action" onClick={refreshLyrics}>重试</button>}
    </div>}
    {showScene&&!preparingMist&&<LyricScene rows={rows} active={browsed??active} style={appearance} mistWriter={needsMist?mist?.writer:undefined} moving={moving} motion={motion} position={time} getPosition={getPlaybackPosition} seek={at=>{follow();seek(at);}}/>}
  </section>;
}
