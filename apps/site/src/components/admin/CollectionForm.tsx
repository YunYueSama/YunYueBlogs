'use client';
import { useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { saveItem, removeItem, type CollectionKind } from '@/actions/content';
import { StudioForm, Save } from './Form';
import { ThemeSelect } from '../ThemeSelect';
import { ImageChoice } from './SettingFields';
import { MediaPicker } from './MediaPicker';
import { RepoImport } from './RepoImport';
import { MarkdownTools, formatShortcut } from './MarkdownTools';
import { imageVariant } from '@/lib/image-variants';
const MarkdownPreview = dynamic(() => import('./MarkdownPreview'), { loading: () => <p role="status">正在准备阅读预览…</p> });

const array = (value: unknown): string[] => {
  if (typeof value !== 'string' || !value) return [];
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed.filter(item=>typeof item==='string') : []; } catch { return []; }
};
export default function CollectionForm({ kind, item, saved, changed, dirty, reset, albums }: {
  kind: Exclude<CollectionKind, 'music'>; item: Record<string, unknown>; saved: () => void;
  changed: () => void; dirty: boolean; reset: () => void; albums?: [string,string][];
}) {
  const [type, setType] = useState(String(item.type || 'moment'));
  const [images, setImages] = useState(array(item.images));
  const [content, setContent] = useState(String(item.content || ''));
  const [preview, setPreview] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  const id = String(item.id || '');
  function updateImages(update: (images: string[]) => string[]) { setImages(update); changed(); }
  function moveImage(from: number, to: number) {
    if (!Number.isInteger(from) || from < 0 || from >= images.length || from === to) return;
    updateImages(list => { const next = [...list]; next.splice(to, 0, next.splice(from, 1)[0]); return next; });
  }
  function insert(prefix: string, suffix = '') {
    const input = body.current;
    if (!input) return;
    const { selectionStart: start, selectionEnd: end } = input;
    setContent(content.slice(0, start) + prefix + content.slice(start, end) + suffix + content.slice(end));
    changed();
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(start + prefix.length, end + prefix.length); });
  }
  const value = (name: string) => String(item[name] ?? '');
  const input = (name: string, label: string, required = false) => <label>{label}<input name={name} defaultValue={value(name)} required={required}/></label>;
  const text = (name: string, label: string, rows = 4, required = false) => <label className="studio-wide">{label}<textarea name={name} defaultValue={value(name)} rows={rows} required={required}/></label>;
  const check = (name: string, label: string) => <label className="studio-check"><input name={name} type="checkbox" defaultChecked={Boolean(item[name])}/>{label}</label>;
  return <div className="studio-stack">
    <StudioForm action={saveItem.bind(null, kind)} onSaved={saved} onChange={changed}
      editor={{dirty, reset, label:id?'保存修改':'添加',hint:!id?'填写后保存':undefined}}>
      <input type="hidden" name="id" value={id}/><input type="hidden" name="order" value={String(item.order ?? 0)}/>
      {kind === 'journal' && <>
        <ThemeSelect name="type" label="手记类型" value={type} onValueChange={value=>{setType(value);changed();}} options={[["moment","短动态"],["essay","长随笔"]]}/>
        {type==='essay' && input('title','标题',true)}
        {type==='essay' && <><div className="studio-segments"><button type="button" aria-pressed={!preview} onClick={()=>setPreview(false)}>写作</button><button type="button" aria-pressed={preview} onClick={()=>setPreview(true)}>预览</button></div>{!preview && <MarkdownTools insert={insert}/>}</>}
        <label className="studio-wide" hidden={type==='essay' && preview}>手记正文<textarea ref={body} name="content" aria-label="手记正文" value={content}
          onKeyDown={e=>{if(type==='essay')formatShortcut(e,insert);}}
          onInvalid={()=>setPreview(false)} onChange={event=>setContent(event.target.value)} rows={type==='essay'?16:6} required/></label>
        {type==='essay' && preview && <div className="studio-preview"><MarkdownPreview source={content}/></div>}{input('mood','心情')}
        <input type="hidden" name="images" value={images.join('\n')}/>
        <div className="editor-image-strip">{images.map((url,i)=><figure key={url+':'+i} onDragOver={event=>{if(event.dataTransfer.types.includes('text/journal-image'))event.preventDefault();}} onDrop={event=>{if(!event.dataTransfer.types.includes('text/journal-image'))return;event.preventDefault();moveImage(Number(event.dataTransfer.getData('text/journal-image')),i);}}><img draggable onDragStart={event=>event.dataTransfer.setData('text/journal-image',String(i))} title="拖动调整图片顺序" src={imageVariant(url,480)} alt={'图片 '+(i+1)} width={96} height={96}/><div><button type="button" aria-label={'图片 '+(i+1)+' 上移'} disabled={!i} onClick={()=>moveImage(i,i-1)}>←</button><button type="button" aria-label={'图片 '+(i+1)+' 下移'} disabled={i===images.length-1} onClick={()=>moveImage(i,i+1)}>→</button><button type="button" aria-label={'移除图片 '+(i+1)} onClick={()=>updateImages(list=>list.filter((_,n)=>n!==i))}>×</button></div></figure>)}</div>
        <MediaPicker label="添加图片" onSelect={url=>updateImages(list=>[...list,url])}/>
        <details><summary>摘要与地址</summary>{input('slug','地址标识')}{text('excerpt','摘要')}</details>{check('published','公开到生活页')}
      </>}
      {kind === 'projects' && <>
        {input('name','项目名',true)}{text('description','介绍')}
        <label>技术栈<input name="techStack" defaultValue={array(item.techStack).join('，')} placeholder="例如 React，TypeScript"/></label>
        <RepoImport initial={value('repoUrl')} changed={changed}/>
        {input('demoUrl','演示链接')}{check('featured','设为精选')}
      </>}
      {kind === 'albums' && <>
        {input('title','相册名',true)}{text('description','相册简介')}
        <ImageChoice name="coverUrl" label="相册封面" initial={value('coverUrl')} onChange={changed}/>
        <details><summary>相册地址</summary>{input('slug','地址标识')}</details>{check('featured','首页精选相册')}
      </>}
      {kind === 'photos' && <>
        {albums ? <label>所在相册<ThemeSelect name="albumId" label="所在相册" defaultValue={value('albumId')} options={albums} onValueChange={changed}/></label>
          : <input type="hidden" name="albumId" value={value('albumId')}/>}
        <ImageChoice name="imageUrl" label="照片" initial={value('imageUrl')} required onChange={changed}/>
        {input('title','照片标题')}{text('caption','说明')}
      </>}
      {kind === 'friends' && <>
        {input('name','站点名称',true)}{input('url','站点 HTTPS 地址',true)}{text('description','站点介绍')}
        <ImageChoice name="avatar" label="站点头像" initial={value('avatar')} onChange={changed}/>{check('active','审核通过并展示')}
      </>}
    </StudioForm>
    {id && <details className="editor-danger"><summary>{kind==='photos'?'移出相册':'删除记录'}</summary>
      <StudioForm action={removeItem.bind(null,kind)} onSaved={saved} confirm={kind==='albums'?'永久删除此空相册？相册记录无法恢复。含照片的相册须先移出照片，素材文件保留。':kind==='photos'?'将这张照片移出相册？照片说明无法恢复，素材文件保留。':'永久删除此记录？相关公开内容将移除，无法恢复。'}>
        <input type="hidden" name="id" value={id}/><Save danger>{kind==='photos'?'移出相册':'删除此项'}</Save>
      </StudioForm>
    </details>}
  </div>;
}
