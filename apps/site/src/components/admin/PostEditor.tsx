'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { savePost } from '@/actions/posts';
import { CodeCopy } from '@/components/content/CodeCopy';
import { fieldLabels, type PostFields } from './PostFields';
import { readDraft, removeDraft, writeDraft, type LocalDraft } from './drafts';

type Props = { id: string | null; version: string; fields: PostFields };
export function PostEditor({ id, version, fields }: Props) {
  const router = useRouter(),
    key = 'post:' + (id || 'new');
  const [draft, setDraft] = useState(fields),
    [base, setBase] = useState(version),
    [dirty, setDirty] = useState(false);
  const [saved, setSaved] = useState(''),
    [busy, setBusy] = useState(false),
    [local, setLocal] = useState<LocalDraft<PostFields>>(),
    [ready, setReady] = useState(false),
    [localStatus, setLocalStatus] = useState('');
  const [html, setHtml] = useState(''),
    [previewStatus, setPreviewStatus] = useState(''),
    [tab, setTab] = useState('edit');
  const [remote, setRemote] = useState<{ fields: PostFields; version: string } | null>(null);
  const lastStored = useRef<PostFields | null>(null);
  const drawer = useRef<HTMLDialogElement>(null);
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
    if (!dirty || !ready || local || lastStored.current === draft) return;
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
  useEffect(() => {
    if (!dirty) return;
    const leave = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', leave);
    return () => window.removeEventListener('beforeunload', leave);
  }, [dirty]);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch('/api/admin/preview', {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: draft.content }),
        });
        if (!res.ok) throw new Error();
        const preview = await res.json();
        if (!controller.signal.aborted) {
          setHtml(preview.html);
          setPreviewStatus('');
        }
      } catch {
        if (!controller.signal.aborted) setPreviewStatus('预览暂时无法更新，正文仍可编辑。');
      }
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [draft.content]);
  function change<K extends keyof PostFields>(name: K, value: PostFields[K]) {
    setDraft((v) => ({ ...v, [name]: value }));
    setDirty(true);
    setSaved('');
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || !draft.slug.trim()) {
      setSaved('请填写标题和地址标识。');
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
          <h1>{id ? '编辑文稿' : '写新文章'}</h1>
        </div>
        <div className="studio-actions">
          <button onClick={() => drawer.current?.showModal()}>发布设置</button>
          <button disabled={busy || !!local} form="post-editor" className="studio-primary">
            {busy ? '正在保存…' : draft.published ? '保存并公开' : '保存草稿'}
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
        <label>
          文章标题
          <input
            className="studio-title-input"
            value={draft.title}
            disabled={busy || !!local}
            onChange={(e) => change('title', e.target.value)}
            placeholder="给这篇文章起个名字"
            required
            maxLength={300}
          />
        </label>
        <div className="studio-mobile-tabs" role="group" aria-label="编辑区">
          <button type="button" aria-pressed={tab === 'edit'} onClick={() => setTab('edit')}>
            正文
          </button>
          <button type="button" aria-pressed={tab === 'preview'} onClick={() => setTab('preview')}>
            预览
          </button>
        </div>
        <div className={'studio-split show-' + tab}>
          <label className="studio-source">
            Markdown 正文
            <textarea
              disabled={busy || !!local}
              value={draft.content}
              onChange={(e) => change('content', e.target.value)}
              spellCheck={false}
            />
          </label>
          <section className="studio-preview">
            <h2>阅读预览</h2>
            {previewStatus && <p role="status">{previewStatus}</p>}
            <CodeCopy>
              <article className="reader-prose prose" dangerouslySetInnerHTML={{ __html: html }} />
            </CodeCopy>
          </section>
        </div>
      </form>
      <div className="studio-editor-status" role="status">
        {saved || localStatus || (dirty ? '有未保存的修改' : '已载入')}
      </div>
      <dialog className="studio-drawer" ref={drawer}>
        <header>
          <h2>发布设置</h2>
          <button onClick={() => drawer.current?.close()} aria-label="关闭发布设置">
            关闭
          </button>
        </header>
        <div className="studio-stack">
          {text('slug', '文章地址标识', '例如 agent-day-7')}
          <label>
            摘要
            <textarea
              value={draft.excerpt}
              disabled={busy}
              onChange={(e) => change('excerpt', e.target.value)}
            />
          </label>
          {text('seriesName', '系列名称')}
          {text('seriesOrder', '系列顺序')}
          {text('category', '分类')}
          {text('tags', '标签（用逗号分隔）')}
          {text('coverImage', '封面地址', 'HTTPS 或站内素材路径')}
          {check('hideCoverInDetail', '详情页隐藏封面')}
          {check('pinned', '置顶文章')}
          {check('featured', '设为精选')}
          {check('published', '公开到博客')}
          <button onClick={() => drawer.current?.close()} className="studio-primary">
            完成设置
          </button>
        </div>
      </dialog>
    </div>
  );
}
