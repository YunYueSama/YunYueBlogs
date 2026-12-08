'use client';
import { useRef, useState } from 'react';
import { StudioForm, Save } from './Form';
import { saveItem } from '@/actions/content';
import { ThemeSelect } from '../ThemeSelect';
export function QuickJournal() {
  const [essay, setEssay] = useState(false),
    [msg, setMsg] = useState(''),
    [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    images = useRef<HTMLTextAreaElement>(null);
  async function upload(files: FileList | null) {
    if (!files || busy) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        const form = new FormData();
        form.set('file', file);
        const r = await fetch('/api/upload', { method: 'POST', body: form });
        const data = await r.json();
        if (!r.ok) throw Error(data.error || '上传失败');
        if (images.current) images.current.value += '\n' + data.url;
      }
      setMsg('已添加图片');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '上传失败');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="studio-panel"
      ref={root}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void upload(e.dataTransfer.files);
      }}
      onKeyDown={(e) => {
        if (!busy && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
          e.preventDefault();
          root.current?.querySelector<HTMLButtonElement>('button[name=published]')?.click();
        }
      }}
    >
      <StudioForm action={saveItem.bind(null, 'journal')}>
        <input type="hidden" name="id" value="" />
        <input type="hidden" name="type" value={essay ? 'essay' : 'moment'} />
        <textarea required name="content" aria-label="手记正文" placeholder="写下此刻的想法…" rows={3} />
        <div className="studio-actions">
          <ThemeSelect
            name="mood"
            label="心情"
            options={[
              ['', '选择心情'],
              ['平静', '平静'],
              ['开心', '开心'],
              ['期待', '期待'],
              ['疲惫', '疲惫'],
            ]}
          />
          <button type="button" aria-pressed={essay} onClick={() => setEssay(!essay)}>
            长随笔
          </button>
          <label>
            添加图片
            <input
              type="file"
              multiple
              accept="image/*"
              disabled={busy}
              onChange={(e) => upload(e.target.files)}
            />
          </label>
        </div>
        {essay && (
          <>
            <label>
              标题
              <input name="title" required />
            </label>
            <label>
              地址标识
              <input name="slug" />
            </label>
          </>
        )}
        <textarea hidden ref={images} name="images" />
        {msg && <small role="status">{msg}</small>}
        <fieldset disabled={busy} className="studio-actions">
          <Save>存草稿</Save>
          <Save name="published" value="on">
            立即发布
          </Save>
        </fieldset>
      </StudioForm>
    </div>
  );
}
