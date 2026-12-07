'use client';
import { previewCatalogTrack } from '@/actions/music-catalog';
import type { CatalogSource } from '@/lib/music-sources/catalog';

import { useActionState, useState } from 'react';
import { ThemeSelect } from '../ThemeSelect';
import { tryMusicSource } from '@/actions/music-sources';
type Option = [string, string];

export function SourceChoice({
  value,
  options,
  fallback,
  accountReady,
}: {
  value: string;
  options: Option[];
  fallback: boolean;
  accountReady: boolean;
}) {
  const [choice, setChoice] = useState(value);
  return (
    <>
      <label>
        首选音源
        <ThemeSelect
          name="provider"
          label="首选音源"
          value={choice}
          options={options}
          onValueChange={setChoice}
        />
      </label>
      {(choice === 'xinghai' || choice.startsWith('file:')) && (
        <label className="studio-check">
          <input
            type="checkbox"
            name="accountFallback"
            defaultChecked={fallback && accountReady}
            disabled={!accountReady}
          />
          使用酷狗账号备用
        </label>
      )}
    </>
  );
}

export function SourceUpload() {
  const [hosts, setHosts] = useState('');
  return (
    <>
      <label>
        洛雪音源文件
        <input
          type="file"
          name="file"
          accept=".js"
          required
          onChange={async (e) => {
            const input = e.currentTarget,
              file = input.files?.[0];
            if (!file || file.size > 512 * 1024) {
              setHosts('');
              return;
            }
            const text = await file.text();
            if (input.files?.[0] !== file) return;
            const matches = text.matchAll(
              /(?:https?:\/\/|["'])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|cn|net|org|top|cc|io|dev|app|xyz|vip|music))(?=[/'":?\s])/gi,
            );
            setHosts(
              [...new Set(Array.from(matches, (m) => m[1].toLowerCase()))].slice(0, 16).join('\n'),
            );
          }}
        />
      </label>
      <label>
        允许访问的 HTTPS 域名
        <textarea name="hosts" rows={3} value={hosts} onChange={(e) => setHosts(e.target.value)} />
      </label>
      <small>已从文件中提取可识别的域名，请只保留取址所需的服务。每行一个，导入后可修改。</small>
    </>
  );
}

export function SourceTrial({ id, tracks }: { id: string; tracks: Option[] }) {
  const [state, action, pending] = useActionState(tryMusicSource, { message: '', url: '' });
  return (
    <form action={action} className="studio-stack">
      <input type="hidden" name="id" value={id} />
      <ThemeSelect label="试播曲目" name="track" options={tracks} defaultValue={tracks[0]?.[0]} />
      <button disabled={pending || !tracks.length} className="studio-secondary">
        {pending ? '正在取址…' : '检查并试播'}
      </button>
      {state.message && <p role="status">{state.message}</p>}
      {state.url && (
        <audio key={state.url} controls preload="none" src={state.url} aria-label="后台试播" />
      )}
    </form>
  );
}
export function CatalogTrial({
  source,
  query,
  id,
  native,
}: {
  source: CatalogSource;
  query: string;
  id: string;
  native: boolean;
}) {
  const [state, action, pending] = useActionState(
    previewCatalogTrack.bind(null, source, query, id, native),
    { message: '', url: '' },
  );
  return (
    <form action={action} className="studio-stack">
      <button disabled={pending} className="studio-secondary">
        {pending ? '正在取址…' : '试听'}
      </button>
      {state.message && <small role="status">{state.message}</small>}
      {state.url && (
        <audio key={state.url} controls preload="none" src={state.url} aria-label="曲目试听" />
      )}
    </form>
  );
}
