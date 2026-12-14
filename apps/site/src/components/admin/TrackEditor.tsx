'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Track } from '@prisma/client';
import { saveItem, removeItem } from '@/actions/content';
import { StudioForm, Save } from './Form';
import { ImageChoice } from './SettingFields';
import { ThemeSelect } from '../ThemeSelect';
import { StudioAudio } from './StudioAudio';
import { parseLyrics, lineAt, alignTranslations, isInstrumentalLyrics } from '../public/lyrics';
import { LyricScene } from '../public/LyricScene';
import { useReducedMotion } from 'framer-motion';
import '@/styles/radio-lyrics.css';
import { useUnsavedNavigation } from './useUnsavedNavigation';

type Props = {track:Track;options:[string,string][];provider:string;canChoose:boolean};
export function TrackEditor(props: Props) {
  const [revision, reset] = useState(0);
  return <TrackForm {...props} key={revision} reset={()=>reset(value=>value+1)}/>;
}
function TrackForm({track,options,provider,canChoose,reset}: Props & {reset:()=>void}) {
  const [tab,setTab]=useState('basic'),[url,setUrl]=useState(''),[busy,setBusy]=useState(false),[status,setStatus]=useState('');
  const [time,setTime]=useState(0),[original,setOriginal]=useState(track.lrcText),[translation,setTranslation]=useState(track.translationText),[romaji,setRomaji]=useState(track.romajiText);
  const [dirty,setDirty]=useState(false),[playing,setPlaying]=useState(false);
  const [previewActive,setPreviewActive]=useState(-1);
  const clock=useRef<()=>number>(()=>0), previewSeek=useRef<(time:number)=>void>(()=>{});
  const setClock=useCallback((read:()=>number,seek:(time:number)=>void)=>{clock.current=read;previewSeek.current=seek;},[]);
  const getPosition=useCallback(()=>clock.current(),[]);
  const reduced=useReducedMotion();
  useUnsavedNavigation(dirty);
  const lyricInput=useRef<HTMLTextAreaElement>(null);
  const lines=useMemo(()=>parseLyrics(original),[original]),translated=useMemo(()=>parseLyrics(translation),[translation]);
  const rows=useMemo(()=>{const paired=alignTranslations(lines,translated);return lines.map((line,index)=>({line,end:line.duration ? line.time+line.duration : lines[index+1]?.time || line.time+8,translation:paired.get(line)}));},[lines,translated]);
  useEffect(()=>{
    let timer:ReturnType<typeof setTimeout>;
    const sample=()=>{clearTimeout(timer);setPreviewActive(lineAt(lines,getPosition()));if(playing&&tab==='lyrics'&&!document.hidden)timer=setTimeout(sample,32);};
    sample(); document.addEventListener('visibilitychange',sample);
    return()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',sample);};
  },[lines,getPosition,playing,tab,time]);
  async function preview() {
    setBusy(true);setUrl('');setStatus('正在取得播放地址…');
    try{const res=await fetch('/api/music/'+encodeURIComponent(track.id)+'?studio=1');const data=await res.json();if(!res.ok||!data.url)throw new Error(data.error||'未取得播放地址');setUrl(data.url);setStatus('音源已就绪');}
    catch(error){setStatus(error instanceof Error?error.message:'无法试听，请重试。');}finally{setBusy(false);}
  }
  function mark(){const el=lyricInput.current;if(!el)return;const value=`[${String(Math.floor(time/60)).padStart(2,'0')}:${(time%60).toFixed(2).padStart(5,'0')}]`;const at=el.selectionStart;setOriginal(original.slice(0,at)+value+original.slice(el.selectionEnd));setDirty(true);requestAnimationFrame(()=>{el.focus();el.setSelectionRange(at+value.length,at+value.length);});}
  return <div className="track-editor">
    <nav className="studio-segments" aria-label="曲目编辑"><button type="button" aria-pressed={tab==='basic'} onClick={()=>setTab('basic')}>基础资料</button><button type="button" aria-pressed={tab==='lyrics'} onClick={()=>setTab('lyrics')}>歌词</button></nav>
    <StudioForm action={saveItem.bind(null,'music')} onSaved={()=>setDirty(false)} onChange={()=>setDirty(true)}>
      <input type="hidden" name="id" value={track.id}/><input type="hidden" name="order" value={track.order}/>
      <input type="hidden" name="lrcText" value={original}/><input type="hidden" name="translationText" value={translation}/><input type="hidden" name="romajiText" value={romaji}/>
      <div hidden={tab!=='basic'} className="studio-stack">
        <div className="studio-field-grid"><label>曲名<input name="title" defaultValue={track.title} required/></label><label>歌手<input name="artist" defaultValue={track.artist}/></label><label className="studio-wide">专辑<input name="album" defaultValue={track.album}/></label></div>
        <ImageChoice music label="歌曲封面" name="coverUrl" initial={track.coverUrl} onChange={()=>setDirty(true)}/>
        {canChoose&&<><input type="hidden" name="catalogVersion" value={track.catalogRecording||''}/><label>播放音源<ThemeSelect name="provider" label="曲目首选音源" defaultValue={provider} onValueChange={()=>setDirty(true)} options={[["","跟随站点"],...options]}/></label></>}
        <label className="studio-check"><input type="checkbox" name="active" defaultChecked={track.active}/>上架到歌单</label>
        <details><summary>音质与曲目资料来源</summary><div className="studio-stack">
          <ThemeSelect name="quality" label="曲目音质" defaultValue={track.quality} onValueChange={()=>setDirty(true)} options={[["high","极高"],["standard","标准"],["lossless","无损"]]}/>
          <small>下方平台标识用于匹配录音资料，实际播放来源以当前音源策略和试听结果为准。</small>
          <label>曲目资料平台<input name="sourcePlatform" defaultValue={track.sourcePlatform||''}/></label><label>曲目编号<input name="sourceId" defaultValue={track.sourceId||''}/></label><label>自有音频地址<input name="audioUrl" defaultValue={track.audioUrl}/></label>
        </div></details>
      </div>
      {tab==='lyrics'&&<div className="studio-lyrics-editor">
        <div className="studio-actions"><button type="button" onClick={mark}>插入时间轴</button><label className="lyric-import">导入歌词<input type="file" accept=".lrc,.txt" onChange={async e=>{const file=e.target.files?.[0];if(file&&file.size<=512*1024){setOriginal(await file.text());setDirty(true);}}}/></label></div>
        <div className="studio-field-grid"><label>原文 LRC<textarea aria-label="原文 LRC" ref={lyricInput} value={original} onChange={e=>setOriginal(e.target.value)} rows={12}/></label><label>译文 LRC<textarea aria-label="译文 LRC" value={translation} onChange={e=>setTranslation(e.target.value)} rows={12}/></label></div>
        <div className="studio-lyric-preview" aria-label="歌词同步预览">{isInstrumentalLyrics(lines)?<p>纯音乐</p>:rows.length ? <LyricScene rows={rows} active={previewActive} style="monet" moving={playing&&!reduced} motion={!reduced} position={time} getPosition={getPosition} seek={at=>{previewSeek.current(at);setTime(at);}}/> : <p>暂时没有同步歌词</p>}</div>
        <small>{!lines.length?'暂无时间轴':isInstrumentalLyrics(lines)?'纯音乐':lines.some(line=>line.words?.length)?'逐词时间已导入':'逐行同步'} · 预览使用前台的时间配对和歌词样式</small>
        <details><summary>罗马音</summary><textarea aria-label="罗马音 LRC" value={romaji} onChange={e=>setRomaji(e.target.value)} rows={6}/></details>
      </div>}
      <div className="editor-save-row"><Save>保存修改</Save>{dirty&&<button type="button" onClick={()=>{if(window.confirm('放弃这次未保存的修改并恢复服务器版本？'))reset();}}>放弃修改</button>}<small>{dirty?'有未保存的修改':'音源、资料和歌词一并保存'}</small></div>
    </StudioForm>
    <div className="track-audition-bar"><div className="studio-actions"><button type="button" disabled={busy} onClick={preview}>{busy?'正在取址…':url?'重新取址':'试播曲目'}</button><small role="status">{status}</small></div><StudioAudio url={url} title={track.title} autoPlay onTime={setTime} onClock={setClock} onPlayingChange={setPlaying}/></div>
    <details className="editor-danger"><summary>删除曲目</summary><StudioForm action={removeItem.bind(null,'music')} confirm={'永久删除「'+track.title+'」及其歌词记录？公开歌单将移除这首歌，无法恢复。'} onSaved={()=>setDirty(false)}><input type="hidden" name="id" value={track.id}/><Save danger>删除此项</Save></StudioForm></details>
  </div>;
}
