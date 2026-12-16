'use client';

import dynamic from 'next/dynamic';
import { useLayoutEffect, useRef, useState } from 'react';
import { preload } from 'react-dom';
import {
  ArrowDown, ArrowUpRight, BookOpen, ChevronRight, Feather, MessageCircle,
  RotateCcw, Send, SlidersHorizontal, Square, Trash2,
} from 'lucide-react';
import Link from '@/components/SiteLink';
import { ThemeSelect } from '@/components/ThemeSelect';
import { Dialog } from './Dialog';
import { RobinScene } from './RobinScene';
import { useRobinChat, type ChatTurn } from './useRobinChat';
import smallPortrait from './robin-chat-small.webp';

export function prepareRobinPortrait() {
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
  preload(smallPortrait.src, { as: 'image' });
}

const Quiz = dynamic(() => import('./RobinQuiz'), {
  loading: () => <p className="robin-loading" role="status">正在打开题库…</p>,
});

export type RobinTab = 'chat' | 'quiz';

function Message({ turn, streaming, close }: { turn: ChatTurn; streaming?: boolean; close: () => void }) {
  return (
    <div className={'robin-bubble ' + turn.role} data-streaming={streaming || undefined}>
      {turn.role === 'assistant' && <small>
        <Feather size={14} />{turn.mode === 'knowledge' ? '罗宾 · 站内知识' : '罗宾'}
      </small>}
      {turn.content ? (turn.role === 'assistant' ? turn.content.split(/\n\s*\n/) : [turn.content])
        .map((paragraph, i) => <p key={i}>{paragraph}</p>) :
        <span className="robin-thinking" aria-label="正在思考"><i /><i /><i /></span>}
      {turn.link && (
        <Link href={turn.link.url} onClick={close}>{turn.link.title}<ArrowUpRight size={15} /></Link>
      )}
    </div>
  );
}

export function Robin({
  open, tab, setTab, close,
}: {
  open: boolean;
  tab: RobinTab;
  setTab: (tab: RobinTab) => void;
  close: () => void;
}) {
  const { history, exchange, busy, input, setInput, preferences, savePreferences, submit, stop, clear } = useRobinChat(open);
  const messages = useRef<HTMLDivElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const follow = useRef(true);
  const [scrolledUp, setScrolledUp] = useState(false);
  const [settings, showSettings] = useState(false);
  const empty = !history.length && !exchange;

  function jumpToEnd() {
    follow.current = true;
    setScrolledUp(false);
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }

  useLayoutEffect(() => {
    if (!open) showSettings(false);
    if (open && tab === 'chat') jumpToEnd();
  }, [open, tab]);
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const dialog = editor.current?.closest('dialog');
    if (!open || tab !== 'chat' || !viewport || !dialog) return;
    // Some mobile keyboards pan and shrink only the visual viewport. Leave pinch zoom alone.
    const fit = () => {
      const keyboard = viewport.scale === 1 && viewport.height < innerHeight - 1;
      dialog.toggleAttribute('data-keyboard', keyboard);
      if (keyboard) {
        dialog.style.setProperty('--robin-top', viewport.offsetTop + 'px');
        dialog.style.setProperty('--robin-height', viewport.height + 'px');
      }
      if (follow.current && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
      dialog.removeAttribute('data-keyboard');
    };
  }, [open, tab]);
  useLayoutEffect(() => {
    if (follow.current && messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [history, exchange, settings, input]);

  function send(retry = false) {
    if (busy || (!retry && !input.trim())) return;
    jumpToEnd();
    showSettings(false);
    void submit(retry);
  }

  return (
    <Dialog
      title="知更鸟罗宾" open={open} close={close} className="robin-dialog" dragKey="robin-window-position-v1"
      heading={
        <span className="robin-title">
          <span className="robin-character-art">
            <img src={smallPortrait.src} width={128} height={212} alt="" draggable={false} />
          </span>
          <span><strong>Robin</strong><small>{busy ? '正在回信…' : '洋馆的知更鸟 · AI'}</small></span>
        </span>
      }
      actions={tab === 'chat' && !empty && (
        <button className="shell-icon" type="button" disabled={busy} onClick={clear} aria-label="清空对话" title="清空对话">
          <Trash2 size={17} />
        </button>
      )}
    >
      <div className="robin-tabs" data-tab={tab}>
        <button type="button" aria-pressed={tab === 'chat'} onClick={() => setTab('chat')}>
          <MessageCircle size={16} />聊一会儿
        </button>
        <button type="button" aria-pressed={tab === 'quiz'} onClick={() => setTab('quiz')}>
          <BookOpen size={16} />五题小考
        </button>
      </div>
      {tab === 'quiz' ? <Quiz /> : (
        <section className="robin-chat" aria-label="聊天窗口">
          <div className="robin-history">
            <div
              ref={messages} className="robin-messages" role="log" aria-label="与罗宾的对话" aria-busy={busy}
              onScroll={event => {
                const el = event.currentTarget;
                follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 36;
                setScrolledUp(!follow.current);
              }}
            >
              {empty && (
                <div className="robin-intro">
                  <RobinScene />
                  <h3>今天想聊点什么？</h3>
                  <p>洋馆里的新鲜事，我可比谁都清楚。</p>
                  <div className="robin-suggestions">
                    {['有珠小姐是个怎样的人？', '带我去文章归档'].map((text, i) => (
                      <button type="button" key={text} onClick={() => {
                        setInput(text);
                        editor.current?.focus({ preventScroll: true });
                      }}>
                        {i === 0 ? <Feather size={16} /> : <BookOpen size={16} />}
                        {text}<ChevronRight size={15} />
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {history.map((turn, i) => <Message key={i} turn={turn} close={close} />)}
              {exchange && <>
                <Message turn={{ role: 'user', content: exchange.question }} close={close} />
                {(busy || exchange.reply) && (
                  <Message turn={{ role: 'assistant', content: exchange.reply }} streaming={busy} close={close} />
                )}
                {exchange.interruption && (
                  <div role="status" className="robin-retry">
                    {exchange.interruption}
                    <button type="button" onClick={() => send(true)}><RotateCcw size={14} />重新发送</button>
                  </div>
                )}
              </>}
            </div>
            {!empty && scrolledUp && (
              <button type="button" className="robin-latest" onClick={jumpToEnd} aria-label="回到最新消息">
                <ArrowDown size={17} />
              </button>
            )}
          </div>
          <div className="robin-footer">
            {settings && (
              <div className="robin-preferences">
                <div>
                  <ThemeSelect label="说话风格" value={preferences.tone} options={[['lively', '轻松吐槽'], ['clear', '简洁讲解']]}
                    onValueChange={tone => savePreferences({ ...preferences, tone })} />
                  <label>
                    <input type="checkbox" checked={preferences.spoilers}
                      onChange={e => savePreferences({ ...preferences, spoilers: e.target.checked })} />
                    允许剧透
                  </label>
                </div>
                <small>消息会发送至模型服务，偏好保存在此浏览器。</small>
              </div>
            )}
            <form className="robin-compose" onSubmit={e => { e.preventDefault(); send(); }}>
              <textarea
                ref={editor} rows={1} value={input} maxLength={1000} aria-label="给罗宾的消息"
                placeholder={busy ? '可以先写下一条…' : '写给罗宾…'} enterKeyHint="send"
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
                  e.preventDefault();
                  if (!e.repeat) send();
                }}
              />
              {busy ? (
                <button key="stop" type="button" onClick={stop} aria-label="停止回复" title="停止回复">
                  <Square size={14} fill="currentColor" />
                </button>
              ) : (
                <button key="send" type="submit" disabled={!input.trim()} aria-label="发送消息" title="发送消息">
                  <Send size={18} />
                </button>
              )}
            </form>
            <div className="robin-tools">
              <button type="button" aria-expanded={settings} onClick={() => showSettings(!settings)}>
                <SlidersHorizontal size={14} />聊天偏好
              </button>
              <small>{input.length > 800 ? input.length + ' / 1000' : 'AI 回复仅供参考'}</small>
            </div>
          </div>
        </section>
      )}
    </Dialog>
  );
}
