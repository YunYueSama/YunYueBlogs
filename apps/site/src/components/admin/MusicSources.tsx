'use client';
import { previewCatalogTrack } from '@/actions/music-catalog';
import type { CatalogSource } from '@/lib/music-sources/catalog';
import { librariesFor, libraryNames, isLibrary, type Library } from '@/lib/music-sources/libraries';

import { ChevronRight, Play, RotateCw } from 'lucide-react';
import { StudioForm, Save } from './Form';
import { switchPreferredFile, removeMusicSource, saveSourceHosts } from '@/actions/music-sources';
import { useActionState, useState, useRef, useEffect } from 'react';
import { ThemeSelect } from '../ThemeSelect';
import { StudioAudio } from './StudioAudio';
import { tryMusicSource } from '@/actions/music-sources';
type Option = [string, string];

export function CatalogSelectors({ options, initialSource, initialLibrary, platforms }: {
  options: Option[]; initialSource: string; initialLibrary: Library; platforms: Record<string,string>;
}) {
  const [source, setSource] = useState(initialSource);
  const [library, setLibrary] = useState<Library>(initialLibrary);
  const supported = librariesFor(source, platforms[source]);
  return (
    <>
      <ThemeSelect label="搜索音源" name="channel" value={source} options={options}
        onValueChange={next => {
          setSource(next);
          const allowed = librariesFor(next, platforms[next]);
          if (!allowed.includes(library)) setLibrary(allowed[0]);
        }} />
      <ThemeSelect label="搜索曲库" name="library" value={library}
        options={supported.map(key => [key, libraryNames[key]])}
        onValueChange={key => { if (isLibrary(key)) setLibrary(key); }} />
    </>
  );
}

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
            const matches = text.replaceAll('\\/', '/').matchAll(
              /(?:https?:\/\/|["'])([a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|cn|net|org|top|cc|io|dev|app|xyz|vip|music|xn--[a-z0-9-]+))(?=[/'":?\s])/gi,
            );
            setHosts([...new Set(Array.from(matches, (m) => m[1].toLowerCase()))].slice(0, 16).join('\n'));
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

type SourceFile = { id: string; name: string; hosts: string; platforms: string };
function SourceName({ name }: { name: string }) {
  const version = name.match(/\s*(v?\d+\.\d+(?:\.\d+)*)$/i);
  return (
    <>
      {version ? name.slice(0, version.index) : name} {version && <small>{version[1]}</small>}
    </>
  );
}

export function SourceFiles({
  files,
  preferred,
  tracks,
  children,
}: {
  files: SourceFile[];
  preferred?: string | null;
  tracks: Option[];
  children: React.ReactNode;
}) {
  const [choice, setChoice] = useState('');
  const selected = files.find((f) => f.id === choice) ?? files.find((f) => f.id === preferred) ?? files[0];
  const [result, setResult] = useState('未测试');
  const panel = useRef<HTMLElement>(null);
  return (
    <div className="source-layout">
      <section className="source-table">
        <h2>已导入文件</h2>
        {!files.length ? (
          <p className="desk-empty">暂未导入音源文件，可使用星海或酷狗搜索。</p>
        ) : (
          <>
            <div className="source-columns">
              <span>名称</span>
              <span>本次试播</span>
              <span>操作</span>
            </div>
            {files.map((file) => (
              <button
                className="source-entry"
                type="button"
                key={file.id}
                aria-pressed={selected === file}
                onClick={() => {
                  if (file !== selected) {
                    setResult('未测试');
                    setChoice(file.id);
                  }
                  if (window.matchMedia('(max-width:1023px)').matches)
                    panel.current?.scrollIntoView({ block: 'start' });
                }}
              >
                <span>
                  <SourceName name={file.name} />
                  {preferred === file.id && <i>首选</i>}
                </span>
                <span>{selected === file ? result : '未测试'}</span>
                <span>
                  查看
                  <ChevronRight size={14} />
                </span>
              </button>
            ))}
          </>
        )}
      </section>
      {selected && (
        <aside className="source-file" ref={panel} key={selected.id}>
          <h2>
            <SourceName name={selected.name} />
          </h2>
          <SourceTrial tracks={tracks} id={selected.id} report={setResult} />
          <details className="file-hosts">
            <summary>
              授权域名
              <ChevronRight size={15} />
            </summary>
            <small>支持极高音质 · {librariesFor('file:' + selected.id, selected.platforms).map(key => libraryNames[key]).join(' / ')}</small>
            <StudioForm action={saveSourceHosts}>
              <input type="hidden" name="id" value={selected.id} />
              <label>
                允许访问的 HTTPS 域名
                <textarea name="hosts" rows={3} defaultValue={selected.hosts.split(',').join('\n')} />
              </label>
              <Save>保存域名</Save>
            </StudioForm>
          </details>
          <div className="file-controls">
            <StudioForm action={switchPreferredFile.bind(null, selected.id, preferred !== selected.id)}>
              <Save>{preferred === selected.id ? '取消首选' : '设为首选'}</Save>
            </StudioForm>
            {preferred !== selected.id && (
              <StudioForm action={removeMusicSource} confirm="移除这个音源文件？需要时可重新导入。">
                <input type="hidden" name="id" value={selected.id} />
                <Save danger>移除文件</Save>
              </StudioForm>
            )}
          </div>
        </aside>
      )}
      <section className="source-options">{children}</section>
    </div>
  );
}
function SourceTrial({
  id,
  tracks,
  report,
}: {
  id: string;
  tracks: Option[];
  report: (value: string) => void;
}) {
  const [track, selectTrack] = useState(tracks[0]?.[0]);
  return (
    <FileAttempt
      key={track}
      id={id}
      tracks={tracks}
      track={track}
      selectTrack={selectTrack}
      report={report}
    />
  );
}
function FileAttempt({
  id,
  tracks,
  track,
  selectTrack,
  report,
}: {
  id: string;
  tracks: Option[];
  track?: string;
  selectTrack: (v: string) => void;
  report: (value: string) => void;
}) {
  const [startedAt, start] = useState<number>();
  const [state, action, pending] = useActionState(tryMusicSource, { message: '', url: '' });
  // A result belongs to this file, track and attempt. Switching either unmounts its audio.
  useEffect(() => {
    report(pending ? '取址中' : state.url ? '已取址' : state.message ? '未取到地址' : '未测试');
  }, [pending, state, report]);
  return (
    <form action={action} className="studio-stack file-attempt" onSubmit={() => start(performance.now())}>
      <input type="hidden" name="id" value={id} />
      {tracks.length ? (
        <div className="trial-track">
          <span>独立试播</span>
          <ThemeSelect
            label="试播曲目"
            name="track"
            options={tracks}
            value={track}
            onValueChange={selectTrack}
            disabled={pending}
          />
        </div>
      ) : (
        <p>曲库中暂无可用于独立试播的曲目。</p>
      )}
      {!pending && state.message && <p role="status">{state.message}</p>}
      {!pending && state.url && (
        <StudioAudio
          key={startedAt}
          startedAt={startedAt}
          url={state.url}
          quality={state.quality}
          title="后台试播"
          autoPlay
          onTrial={report}
        />
      )}
      <button className="trial-action" disabled={pending || !tracks.length}>
        {startedAt ? <RotateCw size={15} /> : <Play size={15} />}
        {pending ? '正在取址…' : startedAt ? '重新试播' : '检查并试播'}
      </button>
    </form>
  );
}
export function CatalogTrial({
  source,
  query,
  id,
  library,
  channel,
}: {
  source: CatalogSource;
  query: string;
  id: string;
  library: Library;
  channel: string;
}) {
  const [state, action, pending] = useActionState(previewCatalogTrack.bind(null, source, query, id, library, channel), {
    message: '',
    url: '',
  });
  return (
    <form action={action} className="studio-stack">
      <button disabled={pending} className="studio-secondary">
        <Play size={15} />
        {pending ? '正在取址…' : '试听'}
      </button>
      {!pending && state.message && <small role="status">{state.message}</small>}
      {!pending && state.url && <StudioAudio url={state.url} title="曲目试听" autoPlay />}
    </form>
  );
}
