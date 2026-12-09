'use client';
import { useUnsavedNavigation } from './useUnsavedNavigation';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef, useState } from 'react';
import { savePost } from '@/actions/posts';
import { MediaPicker } from './MediaPicker';
import { MarkdownTools } from './MarkdownTools';
import { CodeCopy } from '@/components/content/CodeCopy';
import { fieldLabels, type PostFields } from './PostFields';
import { readDraft, removeDraft, writeDraft, type LocalDraft } from './drafts';
const MarkdownPreview = dynamic(() => import('./MarkdownPreview'), { loading: () => <p>正在准备阅读预览…</p> });

type Props = {
  options: Awaited<ReturnType<typeof import('./editor-options').editorOptions>>;
  id: string | null;
  version: string;
  fields: PostFields;
};
export function PostEditor({ id, version, fields, options }: Props) {
  const router = useRouter(),
    key = 'post:' + (id || 'new');
  const [draft, setDraft] = useState(fields),
    [serverFields, setServerFields] = useState(fields),
    [base, setBase] = useState(version),
    [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(''),
    [busy, setBusy] = useState(false),
    [local, setLocal] = useState<LocalDraft<PostFields>>(),
    [ready, setReady] = useState(false),
    [localStatus, setLocalStatus] = useState('');
  const [html, setHtml] = useState(''),
    [previewStatus, setPreviewStatus] = useState(''),
    [tab, setTab] = useState('edit'),
    [verifiedSource, setVerifiedSource] = useState<string | null>(null);
  const [remote, setRemote] = useState<{ fields: PostFields; version: string } | null>(null);
  const lastStored = useRef<PostFields | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
  const body = useRef<HTMLTextAreaElement>(null),
    snapshot = useRef(draft);
  const [uploading, setUploading] = useState(false);
  const originalDirty = useRef(false);
  function openSettings() {
    snapshot.current = draft;
    originalDirty.current = dirty;
    drawer.current?.showModal();
  }
  function cancel() {
    setDraft(snapshot.current);
    setDirty(originalDirty.current);
    drawer.current?.close();
  }
  const [slash, setSlash] = useState(false);
  function insert(prefix: string, suffix = '') {
    const el = body.current;
    if (!el) return;
    const start = el.selectionStart,
      end = el.selectionEnd;
    const value =
      el.value.slice(0, start) + prefix + el.value.slice(start, end) + suffix + el.value.slice(end);
    change('content', value);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + prefix.length, end + prefix.length);
    });
  }
  async function upload(file: File, cover = false) {
    setUploading(true);
    try {
      const form = new FormData();
      form.set('file', file);
      const r = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await r.json();
      if (!r.ok) throw Error(data.error || '上传失败');
      if (cover) {
        if (drawer.current?.open) change('coverImage', data.url);
      } else insert('![](' + data.url + ')');
    } catch (e) {
      setSaved(e instanceof Error ? e.message : '上传失败，请重试。');
    } finally {
      setUploading(false);
    }
  }
  const initialFields = useRef(fields);
  useEffect(() => {
    let alive = true;
    readDraft<PostFields>(key)
      .then((value) => {
        if (alive && value && JSON.stringify(value.fields) !== JSON.stringify(initialFields.current))
          setLocal(value);
      })
      .catch(() => {
        if (alive) setLocalStatus('此浏览器无法读取离线草稿，请及时保存。');
      })
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, [key]);
  const persist = useCallback(async () => {
    if (!dirty || !ready || local || lastStored.current === draft || drawer.current?.open) return;
    try {
      await writeDraft({ key, fields: draft, baseVersion: base, savedAt: Date.now() });
      lastStored.current = draft;
      setLocalStatus('本机已备份');
    } catch {
      setLocalStatus('本机备份失败，请及时保存或复制正文。');
    }
  }, [key, draft, base, dirty, ready, local]);
  const latest = useRef(persist);
  latest.current = persist;
  useEffect(() => {
    const timer = setInterval(() => void latest.current(), 3000);
    const backup = () => void latest.current();
    window.addEventListener('pagehide', backup);
    window.addEventListener('offline', backup);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pagehide', backup);
      window.removeEventListener('offline', backup);
      backup();
    };
  }, []);
  useUnsavedNavigation(dirty, persist, true);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        document.querySelector<HTMLFormElement>('#post-editor')?.requestSubmit();
      }
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, []);
  async function verifyPreview() {
    const source = draft.content;
    setPreviewStatus('正在核对发布效果…');
      try {
        const res = await fetch('/api/admin/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source }),
        });
        if (!res.ok) throw new Error();
        const preview = await res.json();
        setHtml(preview.html); setVerifiedSource(source);
        setPreviewStatus('已核对服务器渲染效果');
      } catch {
        setPreviewStatus('发布效果暂时无法核对，可重试。正文仍可编辑。');
      }
  }
  function change<K extends keyof PostFields>(name: K, value: PostFields[K]) {
    setDraft((v) => ({ ...v, [name]: value }));
    setDirty(true);
    setSaved('');
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || uploading || local) return;
    if (!draft.title.trim()) {
      setSaved('请填写标题。');
      drawer.current?.showModal();
      return;
    }
    setBusy(true);
    try {
      const result = await savePost(id, base, draft);
      setSaved(result.message);
      if (!result.ok) {
        await persist();
        if (id && result.message.startsWith('版本冲突')) {
          const response = await fetch('/api/admin/version?id=' + encodeURIComponent(id), {
            cache: 'no-store',
          });
          if (response.ok) setRemote(await response.json());
        }
        return;
      }
      latest.current = async () => {};
      setDirty(false);
      setServerFields(draft);
      setBase(result.version);
      setLocalStatus('已与服务器同步');
      await removeDraft(key).catch(() => {});
      if (!id) router.replace('/admin/posts/' + result.id);
    } catch {
      setSaved('保存未确认，请检查连接。修改仍保存在编辑器中。');
      await persist();
    } finally {
      setBusy(false);
    }
  }
  function text(name: keyof PostFields, label: string, placeholder?: string) {
    return (
      <label>
        {label}
        <input
          disabled={busy}
          value={String(draft[name])}
          onChange={(e) => change(name, e.target.value)}
          placeholder={placeholder}
        />
      </label>
    );
  }
  function check(name: 'featured' | 'pinned' | 'hideCoverInDetail' | 'published', label: string) {
    return (
      <label className="studio-check">
        <input
          disabled={busy}
          type="checkbox"
          checked={draft[name]}
          onChange={(e) => change(name, e.target.checked)}
        />
        {label}
      </label>
    );
  }
  return (
    <div className="studio-editor">
      <header className="studio-heading">
        <div>
          <Link prefetch={false} href="/admin/posts">
            ← 文稿管理
          </Link>
          <label>
            <span className="studio-visually-hidden">文章标题</span>
            <input
              form="post-editor"
              className="studio-title-input"
              value={draft.title}
              disabled={busy || !!local}
              onChange={(e) => change('title', e.target.value)}
              placeholder="给这篇文章起个名字"
              required
              maxLength={300}
            />
          </label>
        </div>
        <div className="studio-actions">
          <button onClick={openSettings}>发布设置</button>
          <button disabled={busy || uploading || !!local} form="post-editor" className="studio-primary">
            {busy ? '正在保存…' : draft.published ? serverFields.published ? '更新文章' : '保存并公开' : serverFields.published ? '撤回为草稿' : '保存草稿'}
          </button>
        </div>
      </header>
      {local && (
        <div className="studio-banner" role="status">
          <strong>检测到尚未同步的本机草稿</strong>
          <p>
            {new Date(local.savedAt).toLocaleString('zh-CN')}
            {local.baseVersion !== version ? ' · 服务器已有其他版本，恢复后请比对再保存。' : ''}
          </p>
          <button
            onClick={() => {
              setDraft(local.fields);
              setBase(local.baseVersion);
              setLocal(undefined);
              setDirty(true);
            }}
          >
            恢复编辑
          </button>
          <button
            onClick={async () => {
              await removeDraft(key);
              setLocal(undefined);
            }}
          >
            使用服务器版本
          </button>
        </div>
      )}
      {remote && (
        <div className="studio-banner">
          <strong>服务器上已有更新</strong>
          <details>
            <summary>比对与本机不同的字段</summary>
            {(Object.keys(fieldLabels) as (keyof PostFields)[])
              .filter((key) => remote.fields[key] !== draft[key])
              .map((key) => (
                <section key={key}>
                  <b>{fieldLabels[key]} · 服务器版本</b>
                  <pre>{String(remote.fields[key])}</pre>
                  <b>本机内容</b>
                  <pre>{String(draft[key])}</pre>
                  <button onClick={() => change(key, remote.fields[key])}>
                    使用服务器的{fieldLabels[key]}
                  </button>
                </section>
              ))}
          </details>
          <button
            onClick={() => {
              setBase(remote.version);
              setRemote(null);
              lastStored.current = null;
              setSaved('可继续合并正文，然后保存当前编辑。');
            }}
          >
            已完成比对，以最新版本继续编辑
          </button>
        </div>
      )}
      <form id="post-editor" onSubmit={submit} className="studio-stack">
        <div className="studio-mobile-tabs" role="group" aria-label="编辑区">
          <button type="button" aria-pressed={tab === 'edit'} onClick={() => setTab('edit')}>
            写作
          </button>
          <button type="button" aria-pressed={tab === 'split'} onClick={() => setTab('split')}>
            双栏
          </button>
          <button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>
            预览
          </button>
        </div>
        {tab !== 'preview' && <MarkdownTools insert={insert} disabled={!!local || busy || uploading}/>}
        {slash && (
          <div className="studio-actions">
            {[
              ['标题', '## '],
              ['引用', '> '],
              ['列表', '- '],
            ].map(([k, v]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  const el = body.current;
                  if (el && el.value[el.selectionStart - 1] === '/')
                    el.setSelectionRange(el.selectionStart - 1, el.selectionStart);
                  insert(v);
                  setSlash(false);
                }}
              >
                {k}
              </button>
            ))}
            <button type="button" onClick={() => setSlash(false)}>
              关闭提示
            </button>
          </div>
        )}
        <div className={'studio-split show-' + tab}>
          <label className="studio-source">
            Markdown 正文
            <textarea
              disabled={busy || !!local}
              value={draft.content}
              onChange={(e) => change('content', e.target.value)}
              ref={body}
              onKeyDown={(e) => {
                if (e.key === '/' && !e.nativeEvent.isComposing) {
                  setSlash(true);
                } else if (e.key === 'Escape') {
                  setSlash(false);
                }
              }}
              onPaste={(e) => {
                const f = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'));
                if (f) {
                  e.preventDefault();
                  void upload(f);
                }
              }}
              spellCheck={false}
            />
          </label>
          {tab !== 'edit' && <section className="studio-preview">
            <div className="preview-heading"><h2>阅读预览</h2><button type="button" onClick={verifyPreview}>核对发布效果</button></div>
            {previewStatus && <p role="status">{previewStatus}</p>}
            {verifiedSource === draft.content ? <CodeCopy>
              <article className="reader-prose prose" dangerouslySetInnerHTML={{ __html: html }} />
            </CodeCopy> : <MarkdownPreview source={draft.content}/>}
          </section>}
        </div>
      </form>
      <div className="studio-editor-status" role="status">
        {saved || localStatus || (dirty ? '有未保存的修改' : '已载入')}
      </div>
      <dialog className="studio-drawer" ref={drawer} onCancel={cancel}>
        <header>
          <h2>发布设置</h2>
          <button onClick={cancel} aria-label="关闭发布设置">
            关闭
          </button>
        </header>
        <div className="studio-stack">
          <details>
            <summary>高级选项（地址 / 摘要）</summary>
            {text('slug', '文章地址标识', '例如 agent-day-7')}
            {serverFields.published && draft.slug !== serverFields.slug && <p className="studio-banner">原地址 /posts/{serverFields.slug} 将自动跳转到新地址。收藏与外部链接继续有效；撤回文章后两处地址均停止公开。</p>}
            <label>
              摘要
              <textarea
                placeholder={
                  draft.content
                    .replace(/[#*_>]/g, '')
                    .replace(/\s+/g, ' ')
                    .trim()
                    .slice(0, 120) || '自动提取正文前 120 字'
                }
                value={draft.excerpt}
                disabled={busy}
                onChange={(e) => change('excerpt', e.target.value)}
              />
            </label>
          </details>
          <label>
            系列名称
            <input
              list="studio-series"
              value={draft.seriesName}
              onChange={(e) => {
                change('seriesName', e.target.value);
                const series = options.series.find((s) => s.name === e.target.value);
                if (series) change('seriesOrder', String(series.next));
              }}
            />
          </label>
          <datalist id="studio-series">
            {options.series.map((s) => (
              <option key={s.name} value={s.name} />
            ))}
          </datalist>
          {text('seriesOrder', '系列顺序')}
          <label>
            分类
            <input
              list="studio-category"
              value={draft.category}
              onChange={(e) => change('category', e.target.value)}
            />
          </label>
          <datalist id="studio-category">
            {options.categories.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </datalist>
          {text('tags', '标签（用逗号分隔）')}
          <div className="tech-tags">
            {options.tags.map((tag) => {
              const tags = draft.tags
                .split(/[,，、]/)
                .map((t) => t.trim())
                .filter(Boolean);
              return (
                <button
                  type="button"
                  key={tag}
                  aria-pressed={tags.includes(tag)}
                  onClick={() =>
                    change(
                      'tags',
                      (tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag]).join('，'),
                    )
                  }
                >
                  {tag}
                </button>
              );
            })}
          </div>
          <div className="studio-actions"><MediaPicker label="从素材库选封面" onSelect={url => change('coverImage', url)}/>{draft.coverImage && <button type="button" onClick={()=>change('coverImage','')}>移除封面</button>}</div>
          {draft.coverImage && <img alt="封面预览" className="studio-photo" src={draft.coverImage} />}
          {text('coverImage', '封面地址', 'HTTPS 或站内素材路径')}
          {check('hideCoverInDetail', '详情页隐藏封面')}
          {check('pinned', '置顶文章')}
          {check('featured', '设为精选')}
          {check('published', '公开到博客')}
        </div>
        <footer>
          <button onClick={cancel}>取消</button>
          <button onClick={() => drawer.current?.close()}>完成设置</button>
          <button
            disabled={uploading || busy || !!local}
            className="studio-primary"
            onClick={() => {
              drawer.current?.close();
              document.querySelector<HTMLFormElement>('#post-editor')?.requestSubmit();
            }}
          >
            应用并保存
          </button>
        </footer>
      </dialog>
    </div>
  );
}
