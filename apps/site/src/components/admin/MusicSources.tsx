'use client';
import { previewCatalogTrack } from '@/actions/music-catalog';
import type { CatalogSource } from '@/lib/music-sources/catalog';

import { useActionState, useState } from 'react';
import { ThemeSelect } from '../ThemeSelect';
import { StudioAudio } from './StudioAudio';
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

export function SourceFiles({
  files,
  preferred,
  children,
}: {
  files: { id: string; name: string }[];
  preferred?: string | null;
  children: React.ReactNode[];
}) {
  const [choice, setChoice] = useState('');
  const selected =
    files.find((file) => file.id === choice) ?? files.find((file) => file.id === preferred) ?? files[0];
  if (!selected) return null;
  return (
    <>
      {files.length > 1 && (
        <div className="source-select" role="group" aria-label="选择已导入的音源文件">
          {files.map((file) => (
            <button
              key={file.id}
              type="button"
              onClick={() => setChoice(file.id)}
              aria-pressed={file.id === selected.id}
            >
              {file.name}
              {file.id === preferred && <small>当前首选</small>}
            </button>
          ))}
        </div>
      )}
      {children[files.indexOf(selected)]}
    </>
  );
}

export function SourceTrial({ id, tracks }: { id: string; tracks: Option[] }) {
  const [track, selectTrack] = useState(tracks[0]?.[0]);
  return <FileAttempt key={track} id={id} tracks={tracks} track={track} selectTrack={selectTrack} />;
}
function FileAttempt({
  id,
  tracks,
  track,
  selectTrack,
}: {
  id: string;
  tracks: Option[];
  track?: string;
  selectTrack: (value: string) => void;
}) {
  const [startedAt, start] = useState<number>();
  const [state, action, pending] = useActionState(tryMusicSource, { message: '', url: '' });
  return (
    <form action={action} className="studio-stack" onSubmit={() => start(performance.now())}>
      <input type="hidden" name="id" value={id} />
      <ThemeSelect
        label="试播曲目"
        name="track"
        options={tracks}
        value={track}
        onValueChange={selectTrack}
        disabled={pending}
      />
      <button disabled={pending || !tracks.length} className="studio-secondary">
        {pending ? '正在取址…' : '检查并试播'}
      </button>
      {!pending && state.message && <p role="status">{state.message}</p>}
      {!pending && state.url && (
        <StudioAudio key={startedAt} startedAt={startedAt} url={state.url} title="后台试播" autoPlay />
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
      {!pending && state.message && <small role="status">{state.message}</small>}
      {!pending && state.url && <StudioAudio url={state.url} title="曲目试听" autoPlay />}
    </form>
  );
}
