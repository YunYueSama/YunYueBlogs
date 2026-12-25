'use client';
import '@/styles/reading-fonts.css';
import '@/styles/article-font.css';
import { useUnsavedNavigation } from './useUnsavedNavigation';
import { StudioBar } from './AdminShell';
import {
  Expand,
  Minimize2,
  ListTree,
  ChevronRight,
  CloudCheck,
  FilePenLine,
  Save as SaveIcon,
  Keyboard,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { savePost } from '@/actions/posts';
import { MediaPicker } from './MediaPicker';
import { MarkdownTools, formatShortcut } from './MarkdownTools';
import { CodeCopy } from '@/components/content/CodeCopy';
import { fieldLabels, type PostFields } from './PostFields';
import { readDraft, removeDraft, writeDraft, type LocalDraft } from './drafts';
const MarkdownPreview = dynamic(() => import('./MarkdownPreview'), {
  loading: () => <p>正在准备阅读预览…</p>,
});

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
  const listParams = useSearchParams();
  const listQuery = listParams.size ? '?' + listParams : '';
  const [phonePreview, setPhonePreview] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeSection, setActiveSection] = useState(0);
  const { count, outline } = useMemo(() => {
    const outline: { title: string; start: number; level: number }[] = [];
    let start = 0,
      fence = '';
    for (const line of draft.content.split('\n')) {
      const marker = line.match(/^ {0,3}(`{3,}|~{3,})/);
      if (marker) {
        if (!fence) fence = marker[1];
        else if (marker[1].startsWith(fence) && !line.slice(marker[0].length).trim()) fence = '';
      } else if (!fence) {
        const h = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*$/);
        if (h) outline.push({ title: h[2], start, level: h[1].length });
      }
      start += line.length + 1;
    }
    return { count: draft.content.replace(/\s/g, '').length, outline };
  }, [draft.content]);
  function jump(start: number) {
    const el = body.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(start, start);
    // Measure the wrapped prefix with the editor's actual width and type, only on a jump.
    const copy = el.cloneNode(false) as HTMLTextAreaElement;
    copy.removeAttribute('form');
    copy.value = el.value.slice(0, start) + ' ';
    Object.assign(copy.style, {
      position: 'absolute',
      visibility: 'hidden',
      width: el.clientWidth + 'px',
      minHeight: '0',
      height: '0',
    });
    el.after(copy);
    el.scrollTop = Math.max(0, copy.scrollHeight - el.clientHeight * 0.3);
    copy.remove();
  }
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
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) setFocused(false);
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (event.repeat || event.isComposing || document.querySelector('dialog[open]')) return;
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
      setHtml(preview.html);
      setVerifiedSource(source);
      setPreviewStatus('已核对服务器渲染效果');
    } catch {
      setPreviewStatus('发布效果暂时无法核对，可重试。正文仍可编辑。');
    }
  }
  function change<K extends keyof PostFields>(name: K, value: PostFields[K]) {
    setDraft((v) => ({ ...v, [name]: value }));
    setDirty(true);
    setSaved('');
    setLocalStatus('');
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
      setServerFields({ ...draft, slug: result.slug });
      if (result.slug !== draft.slug) setDraft((value) => ({ ...value, slug: result.slug }));
      setBase(result.version);
      setLocalStatus('已与服务器同步');
      await removeDraft(key).catch(() => {});
      if (!id) router.replace('/admin/posts/' + result.id + listQuery);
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
    <div className="studio-editor" data-focus={focused || undefined} data-mode={tab}>
      <StudioBar>
        <div className="studio-editor-status" role="status">
          {!dirty && !busy && !local && <CloudCheck size={16} />}
          {saved || localStatus || (dirty ? '有未保存的修改' : '已载入')}
          {serverFields.published && serverFields.slug && (
            <a href={'/posts/' + encodeURIComponent(serverFields.slug)} target="_blank" rel="noreferrer">
              查看公开文章 ↗
            </a>
          )}
        </div>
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
        <button disabled={busy || uploading || !!local} form="post-editor" className="editor-save" title="保存 (Ctrl / ⌘ + S)">
          <SaveIcon size={15} />
          {busy
            ? '正在保存…'
            : draft.published
              ? serverFields.published
                ? '更新文章'
                : '保存并公开'
              : serverFields.published
                ? '撤回为草稿'
                : '保存草稿'}
        </button>
        <button className="studio-primary" onClick={openSettings}>
          发布设置
          <ChevronRight size={15} />
        </button>
      </StudioBar>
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
        <div className="editor-heading">
          <small>
            <FilePenLine size={16} />
            {serverFields.published ? '已公开' : '草稿'}
            {draft.seriesName && '　/　' + draft.seriesName}
          </small>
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
        {tab !== 'preview' && <MarkdownTools insert={insert} disabled={!!local || busy || uploading} />}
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
            <textarea
              aria-label="Markdown 正文"
              onSelect={(e) => {
                const position = e.currentTarget.selectionStart;
                setActiveSection(
                  Math.max(
                    0,
                    outline.findLastIndex((h) => h.start <= position),
                  ),
                );
              }}
              disabled={busy || !!local}
              value={draft.content}
              onChange={(e) => change('content', e.target.value)}
              ref={body}
              onKeyDown={(e) => {
                formatShortcut(e, insert);
                const at = e.currentTarget.selectionStart;
                if (e.key === '/' && !e.nativeEvent.isComposing && (!at || e.currentTarget.value[at-1] === '\n')) {
                  setSlash(true);
                } else if (slash) {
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
          {tab !== 'edit' && (
            <section className="studio-preview" data-phone={phonePreview || undefined}>
              <div className="preview-heading">
                <h2>阅读预览</h2>
                <button
                  type="button"
                  className="preview-width"
                  aria-pressed={phonePreview}
                  onClick={() => setPhonePreview((value) => !value)}
                >
                  手机宽度
                </button>
                <button type="button" onClick={verifyPreview}>
                  核对发布效果
                </button>
              </div>
              {draft.title && <h2 className="preview-title">{draft.title}</h2>}
              {previewStatus && <p role="status">{previewStatus}</p>}
              {verifiedSource === draft.content ? (
                <CodeCopy>
                  <article className="reader-prose prose" dangerouslySetInnerHTML={{ __html: html }} />
                </CodeCopy>
              ) : (
                <MarkdownPreview source={draft.content} />
              )}
            </section>
          )}
          {tab === 'edit' && !!outline.length && (
            <nav className="editor-outline" aria-label="文稿大纲">
              <strong>
                <ListTree size={17} />
                本文目录
              </strong>
              {outline.map((h, i) => (
                <button
                  type="button"
                  key={h.start}
                  aria-current={i === activeSection ? 'location' : undefined}
                  style={{ paddingLeft: Math.min(h.level, 4) * 9 }}
                  onClick={() => jump(h.start)}
                >
                  {h.title}
                </button>
              ))}
            </nav>
          )}
        </div>
      </form>
      <footer className="editor-bottom">
        <span>
          {count.toLocaleString('zh-CN')} 字　·　约 {Math.max(1, Math.ceil(count / 500))} 分钟阅读
        </span>
        <button type="button" popoverTarget="desk-keys">
          <Keyboard size={16} />
          快捷键
        </button>
        <div popover="auto" id="desk-keys">
          <p>
            保存文稿 <kbd>Ctrl / ⌘ + S</kbd>
          </p>
          <p>加粗 / 斜体 <kbd>Ctrl / ⌘ + B / I</kbd></p>
          <p>
            搜索创作间 <kbd>Ctrl / ⌘ + K</kbd>
          </p>
          <p>
            折叠侧栏 <kbd>Ctrl / ⌘ + \</kbd>
          </p>
          <p>
            退出专注 <kbd>Esc</kbd>
          </p>
        </div>
        <button type="button" aria-pressed={focused} onClick={() => setFocused(!focused)}>
          {focused ? <Minimize2 size={16} /> : <Expand size={16} />}
          {focused ? '退出专注' : '专注'}
        </button>
      </footer>
      <dialog className="studio-drawer publishing-drawer" aria-label="发布设置" ref={drawer} onCancel={cancel}>
        <header>
          <h2>发布设置</h2>
          <button onClick={cancel} aria-label="关闭发布设置">
            关闭
          </button>
        </header>
        <div className="studio-stack publication-fields">
          <section>
            <h3>发布与展示</h3>
            <div className="studio-actions">
              {check('published', '公开到博客')}
              {check('pinned', '置顶文章')}
              {check('featured', '设为精选')}
            </div>
            <small>{draft.published ? '保存后读者可查看这篇文章。' : serverFields.published ? '保存后将从公开站撤回。' : '保存为草稿，仅站长可见。'}</small>
          </section>
          <section>
          <h3>文章信息</h3>
          <details>
            <summary>高级选项（地址 / 摘要）</summary>
            {text('slug', '文章地址标识', '例如 agent-day-7')}
            {serverFields.published && draft.slug !== serverFields.slug && (
              <p className="studio-banner">
                原地址 /posts/{serverFields.slug}{' '}
                将自动跳转到新地址。收藏与外部链接继续有效；撤回文章后两处地址均停止公开。
              </p>
            )}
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
          <div className="studio-field-grid">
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
          </div>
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
          </section>
          <section>
          <h3>封面</h3>
          <div className="studio-actions">
            <MediaPicker label="从素材库选封面" onSelect={(url) => change('coverImage', url)} />
            {draft.coverImage && (
              <button type="button" onClick={() => change('coverImage', '')}>
                移除封面
              </button>
            )}
          </div>
          {draft.coverImage && <img alt="封面预览" className="studio-photo" src={draft.coverImage} />}
          {text('coverImage', '封面地址', 'HTTPS 或站内素材路径')}
          {check('hideCoverInDetail', '详情页隐藏封面')}
          </section>
        </div>
        <footer>
          <button onClick={cancel}>取消</button>
          <button onClick={() => drawer.current?.close()} title="返回正文，暂不提交">完成设置</button>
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
