'use client';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
const stamp = (time:number) => `${Math.floor(time/60)}:${String(Math.floor(time%60)).padStart(2,'0')}`;
export function StudioAudio({url,title='曲目试听',onTime,autoPlay=false,onClock,onPlayingChange}:{url:string;title?:string;onTime?:(time:number)=>void;autoPlay?:boolean;onClock?:(read:()=>number,seek:(time:number)=>void)=>void;onPlayingChange?:(playing:boolean)=>void}) {
  const audio=useRef<HTMLAudioElement>(null);
  const [playing,setPlaying]=useState(false),[time,setTime]=useState(0),[duration,setDuration]=useState(0),[message,setMessage]=useState('');
  useEffect(()=>{
    const pause=(event:Event)=>{if((event as CustomEvent).detail!==audio.current) audio.current?.pause();};
    window.addEventListener('studio-audition',pause);
    return()=>window.removeEventListener('studio-audition',pause);
  },[]);
  useEffect(()=>{
    setTime(0);setDuration(0);setPlaying(false);setMessage('');
    onTime?.(0);
    if(url && autoPlay) void audio.current?.play().catch(()=>setMessage('音源已就绪，点击播放开始试听。'));
  },[url,autoPlay,onTime]);
  useEffect(()=>{onClock?.(()=>audio.current?.currentTime||0,time=>{if(audio.current?.readyState)audio.current.currentTime=time;});},[onClock]);
  useEffect(()=>{onPlayingChange?.(playing);},[playing,onPlayingChange]);
  async function toggle(){const el=audio.current;if(!el)return;if(el.paused){try{await el.play();}catch{setMessage('暂时无法播放，请重新取址或更换音源。');}}else el.pause();}
  return <div className="studio-audio" aria-label={title}>
    <audio ref={audio} src={url||undefined} preload="none" onPlay={()=>window.dispatchEvent(new CustomEvent('studio-audition',{detail:audio.current}))} onPlaying={()=>{setPlaying(true);setMessage('已实际播放');}} onPause={()=>setPlaying(false)} onError={()=>{if(url)setMessage('音频无法加载，请重新取址或更换音源。');}}
      onLoadedMetadata={e=>setDuration(Number.isFinite(e.currentTarget.duration)?e.currentTarget.duration:0)} onTimeUpdate={e=>{setTime(e.currentTarget.currentTime);onTime?.(e.currentTarget.currentTime);}}/>
    <button type="button" className="studio-audio-play" disabled={!url} aria-label={playing?'暂停试听':'播放试听'} onClick={toggle}>{playing?<Pause size={18}/>:<Play size={18}/>}</button>
    <div className="studio-audio-progress"><div><strong>{title}</strong><span>{stamp(time)} / {stamp(duration)}</span></div><input aria-label="试听进度" type="range" min={0} max={duration||1} step={.1} value={time} disabled={!url||!duration} onChange={e=>{if(audio.current){const t=Number(e.target.value);audio.current.currentTime=t;setTime(t);onTime?.(t);}}}/></div>
    <label className="studio-audio-volume"><Volume2 size={16}/><input aria-label="试听音量" type="range" min={0} max={1} step={.05} defaultValue={1} onChange={e=>{if(audio.current)audio.current.volume=Number(e.target.value);}}/></label>
    {message&&<small role="status">{message}</small>}
  </div>;
}
