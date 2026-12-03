'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { ExternalLink, MessageCircle, Quote, RefreshCw } from 'lucide-react';
import { ThemeSelect } from '@/components/ThemeSelect';
import { usePlayer } from './PlayerProvider';
import type { ListenerComment } from './MusicCommentCards';

const MusicCommentCards = dynamic(() => import('./MusicCommentCards'));
type Result = {
  source: 'netease' | 'kugou';
  total: number;
  hot: ListenerComment[];
  latest: ListenerComment[];
  more: boolean;
  link: string;
};
const sources = [
  ['', '自动选择'],
  ['netease', '网易云音乐'],
  ['kugou', '酷狗音乐'],
] as const;
const names = { netease: '网易云音乐', kugou: '酷狗音乐' };
type Outcome = { key: string; result?: Result; error?: string };

function TrackComments({ id, title, source, setSource, sort, setSort }: {
  id: string; title: string; source: string; setSource: (value: string) => void;
  sort: string; setSort: (value: string) => void;
}) {
  const container = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [page, setPage] = useState(1);
  const [attempt, retry] = useState(0);
  const [entry, setEntry] = useState<Outcome>();
  const params = new URLSearchParams({ track: id, page: String(page) });
  if (source) params.set('source', source);
  const path = '/api/music-comments?' + params;
  const key = path + '@' + attempt;
  const current = entry?.key === key ? entry : undefined;
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const observer = new IntersectionObserver(([state]) => setVisible(state.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || current) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(path, { signal: controller.signal });
        const data = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setEntry({ key, error: data.message || '当前来源的评论暂时无法加载。' });
          return;
        }
        setEntry({ key, result: data });
      } catch {
        if (!controller.signal.aborted)
          setEntry({ key, error: '评论暂时无法加载，可以重试或更换来源。' });
      }
    }
    void load();
    return () => controller.abort();
  }, [key, path, visible, current]);

  const result = current?.result;
  const rows = result?.[sort === 'hot' ? 'hot' : 'latest'] ?? [];
  return (
    <section
      ref={container}
      className="listening-comments"
      aria-label="歌曲评论"
      aria-busy={visible && !current}
    >
      <header className="listening-comments-header">
        <div>
          <p className="eyebrow">VOICES BEHIND THE MELODY</p>
          <h2>
            <MessageCircle size={24} />
            旋律里的共鸣
          </h2>
          <p>听见「{title}」的另一种回声。</p>
        </div>
        <div className="comment-selectors">
          <div className="comment-filter">
            <span>评论来源</span>
            <ThemeSelect
              label="评论来源"
              value={source}
              options={sources}
              onValueChange={(value) => {
                setPage(1);
                setSource(value);
              }}
            />
          </div>
          <div className="comment-filter">
            <span>评论排序</span>
            <ThemeSelect
              label="评论排序"
              value={sort}
              options={[
                ['hot', '热门评论'],
                ['latest', '最新评论'],
              ]}
              onValueChange={(value) => {
                setPage(1);
                setSort(value);
              }}
            />
          </div>
        </div>
      </header>
      {!current ? (
        <p className="comment-skeleton" role="status">
          {visible ? '正在收集听友的回声…' : '滚动到这里即可查看评论。'}
        </p>
      ) : current.error ? (
        <div className="comment-empty" role="status">
          <p>{current.error}</p>
          <button type="button" onClick={() => retry((value) => value + 1)}>
            <RefreshCw size={15} />
            重新加载
          </button>
        </div>
      ) : (
        result && (
          <>
            <div className="comment-source-line">
              <span>
                {names[result.source]} · {result.total.toLocaleString('zh-CN')} 条评论
              </span>
              {result.link && (
                <a href={result.link} target="_blank" rel="noreferrer">
                  前往原曲
                  <ExternalLink size={13} />
                </a>
              )}
            </div>
            <div className="comment-featured">
              <div className="comment-section-title">
                <Quote size={18} />
                <h3>{sort === 'hot' ? '被许多人记住的话' : '最新的共鸣'}</h3>
              </div>
              {rows.length ? (
                <MusicCommentCards
                  comments={rows}
                  source={result.source}
                  featured={sort === 'hot'}
                />
              ) : (
                <p className="comment-empty" role="status">
                  {result.total
                    ? '这个来源暂无' + (sort === 'hot' ? '热门' : '最新') + '评论。'
                    : '暂时没有公开评论。'}
                </p>
              )}
            </div>
            <footer className="comment-footer">
              <span>公开评论来自音乐平台。</span>
              {sort === 'latest' && (page > 1 || result.more) && (
                <nav className="comment-pagination" aria-label="评论分页">
                  <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)}>
                    上一页
                  </button>
                  <span aria-live="polite">第 {page} 页</span>
                  <button
                    type="button"
                    disabled={!result.more || page >= 20}
                    onClick={() => setPage(page + 1)}
                  >
                    下一页
                  </button>
                </nav>
              )}
            </footer>
          </>
        )
      )}
    </section>
  );
}
export function MusicComments() {
  const { track } = usePlayer();
  const [source, setSource] = useState('');
  const [sort, setSort] = useState('hot');
  if (!track?.legacyKey) return null;
  return <TrackComments key={track.id} id={track.id} title={track.title}
    source={source} setSource={setSource} sort={sort} setSort={setSort}/>;
}
