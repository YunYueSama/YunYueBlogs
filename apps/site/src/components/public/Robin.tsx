'use client';

import Link from '@/components/SiteLink';
import { useEffect, useRef, useState } from 'react';
import { ThemeSelect } from '@/components/ThemeSelect';
import { Send, Trash2, Feather } from 'lucide-react';
import { Dialog } from './Dialog';
import dynamic from 'next/dynamic';
import { preload } from 'react-dom';
import smallPortrait from './robin-chat-small.webp';

const portrait = '/images/robin/normal-2f9e8e7e.webp';
const portraitSources = smallPortrait.src + ' 128w, ' + portrait + ' 420w';
const portraitSizes = '(max-width: 767px) 62px, 210px';
export function prepareRobinPortrait() {
  if ((navigator as Navigator & {connection?: {saveData?: boolean}}).connection?.saveData) return;
  preload(portrait, { as: 'image', imageSrcSet: portraitSources, imageSizes: portraitSizes });
}

const Quiz = dynamic(() => import('./RobinQuiz'), { loading: () => <p role="status">正在打开题库…</p> });

type ChatTurn = {
  role: 'user' | 'assistant';
  content: string;
  link?: { title: string; url: string };
  mode?: string;
};
export type RobinTab = 'chat' | 'quiz';

export function Robin({
  open,
  tab,
  setTab,
  close,
}: {
  open: boolean;
  tab: RobinTab;
  setTab: (tab: RobinTab) => void;
  close: () => void;
}) {
  const [history, update] = useState<ChatTurn[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState('');
  const [tone,setTone]=useState('lively');
  const [spoilers, allow] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const messages = useRef<HTMLDivElement>(null);
  const pendingText = useRef('');
  useEffect(() => {
    if (!open && controller.current) {
      controller.current.abort(); controller.current = null;
      setInput(pendingText.current); setBusy(false);
    }
  }, [open]);
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('robin-chat-v1') || '[]');
      if (Array.isArray(saved))
        update(
          saved
            .filter((t) => t && ['user', 'assistant'].includes(t.role) && typeof t.content === 'string')
            .slice(-12)
            .map((t) => ({ role: t.role, content: t.content })),
        );
      const preferences=JSON.parse(localStorage.getItem('robin-preferences-v1') || '{}');
      allow(preferences.spoilers === true);
      setTone(preferences.tone==='clear'?'clear':'lively');
    } catch {
      /* Chat works without local storage. */
    }
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    if (open && tab === 'chat' && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [history, open, tab]);
  function store(turns: ChatTurn[]) {
    const next = turns.slice(-12);
    update(next);
    try {
      sessionStorage.setItem('robin-chat-v1', JSON.stringify(next));
    } catch {
      /* Session-only fallback. */
    }
  }
  async function submit() {
    const text = input.trim();
    if (!text || controller.current) return;
    const abort = new AbortController();
    pendingText.current = text;
    controller.current = abort;
    setBusy(true);
    setFailure('');
    setInput('');
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: abort.signal,
        body: JSON.stringify({
          message: text,
          history: history.slice(-6).map(({ role, content }) => ({ role, content })),
          path: window.location.pathname,
          spoilers,
          tone,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '发送失败，请再试一次。');
      store([
        ...history,
        { role: 'user', content: text },
        { role: 'assistant', content: data.reply, link: data.link, mode: data.mode },
      ]);
    } catch (err) {
      if (!abort.signal.aborted) {
        setInput(text);
        setFailure(err instanceof Error ? err.message : '罗宾暂时无法回复，请重试。');
      }
    } finally {
      if (controller.current === abort) { controller.current = null; setBusy(false); }
    }
  }
  return (
    <Dialog title="知更鸟罗宾" open={open} close={close} className="robin-dialog" dragKey="robin-window-position-v1"
      heading={<span className="robin-title"><span className="robin-title-mark"><Feather size={19}/></span><span><strong>Robin</strong><small>一只爱插嘴的知更鸟 · AI</small></span></span>}
      actions={<button className="shell-icon robin-clear" type="button" disabled={busy || !history.length} onClick={()=>store([])} aria-label="清空对话"><Trash2 size={16}/></button>}>
      <div className="robin-restored-layout">
        <aside className="robin-character" aria-label="Robin 原作形象">
          <div className="robin-character-art">
            {tab==='chat'?<img src={portrait} srcSet={portraitSources} sizes={portraitSizes} decoding="async" width={420} height={695} alt="日常剧情中的 Robin"/>:<>
              <img className="robin-quiz-bird" src="/images/robin/quiz-7d9f8753.webp" width={418} height={493} alt="小考中的 Robin"/>
              <img className="robin-quiz-alice" src="/images/robin/alice-quiz-c0d64ce9.webp" width={240} height={503} alt="小考中的久远寺有珠"/>
            </>}
          </div>
          <div className="robin-character-caption"><strong>Robin</strong><p>{tab==='chat'?<>洋馆的见闻，<br/>知更鸟的闲话。</>:<>罗宾出题，<br/>有珠坐镇。</>}</p><small>知更鸟来信</small></div>
        </aside>
        <div className="robin-content">
      <div className="radio-tabs">
        <button type="button" aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}>
          聊一会儿
        </button>
        <button type="button" aria-pressed={tab === 'quiz'} onClick={() => setTab('quiz')}>
          五题小考
        </button>
      </div>
      {tab === 'quiz' ? (
        <Quiz />
      ) : (
        <section className="robin-chat" aria-label="聊天窗口">
          <div className="robin-history"><div className="robin-history-heading">对话记录</div>
          <div ref={messages} className="robin-messages" aria-live="polite">
            {!history.length && (
              <p className="robin-intro">Hello！Robin 到场！文章、技术，还是创作灵感？要聊 My 天使——有珠大人？那我可就精神了！</p>
            )}
            {history.map((turn, i) => (
              <div key={i} className={'robin-bubble ' + turn.role}>
                <small>
                  {turn.role === 'user' ? '你' : turn.mode === 'knowledge' ? '罗宾 · 站内知识' : '罗宾'}
                </small>
                <p>{turn.content}</p>
                {turn.link && (
                  <Link href={turn.link.url} onClick={close}>
                    {turn.link.title} ↗
                  </Link>
                )}
              </div>
            ))}
            {busy && <p role="status">罗宾正在翻笔记…</p>}
          </div></div>
          {!history.length && <div className="robin-suggestions">
            {['帮我找一篇文章','聊聊魔法使之夜'].map(text=><button type="button" key={text} disabled={busy} onClick={()=>setInput(text)}>{text}</button>)}
          </div>}
          <details className="robin-preferences"><summary>聊天偏好</summary>
            <ThemeSelect label="说话风格" value={tone} options={[["lively","轻松吐槽"],["clear","简洁讲解"]]} onValueChange={value=>{
              setTone(value);try{const prior=JSON.parse(localStorage.getItem('robin-preferences-v1')||'{}');localStorage.setItem('robin-preferences-v1',JSON.stringify({...prior,tone:value}));}catch{}
            }}/>
          <div className="robin-tools">
            <label>
              <input
                type="checkbox"
                checked={spoilers}
                onChange={(e) => {
                  const checked = e.target.checked;
                  allow(checked);
                  try {
                    const old = JSON.parse(localStorage.getItem('robin-preferences-v1') || '{}');
                    localStorage.setItem(
                      'robin-preferences-v1',
                      JSON.stringify({ ...old, spoilers: checked }),
                    );
                  } catch {}
                }}
              />{' '}
              允许剧透
            </label>
          </div>
          <small>AI 回复 · 消息发送至模型服务；偏好留在本浏览器。</small></details>
          <form
            className="robin-compose"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <textarea
              rows={2}
              value={input}
              maxLength={1000}
              disabled={busy}
              aria-label="给罗宾的消息"
              placeholder="写给罗宾…"
              onChange={(e) => setInput(e.target.value)}
            />
            <button type="submit" disabled={busy || !input.trim()} aria-label="发送消息">
              <Send size={19} />
            </button>
          </form>
          {failure && (
            <p role="alert" className="radio-state">
              {failure}
            </p>
          )}
        </section>
      )}
        </div>
      </div>
    </Dialog>
  );
}
