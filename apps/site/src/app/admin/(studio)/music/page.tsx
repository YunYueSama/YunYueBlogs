import { searchCatalog, type CatalogSource } from '@/lib/music-sources/catalog';
import { recordingFor } from '@/lib/music-sources/recording';
import { addCatalogTrack } from '@/actions/music-catalog';
import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import { prisma } from '@/lib/prisma';
import {
  ItemForm,
  RecordDetails,
  textField,
  check,
  lines,
  orderField,
  qualityOptions,
  type ItemField,
} from '@/components/admin/ItemForm';
import { saveMusicSettings } from '@/actions/settings';
import { Save, StudioForm } from '@/components/admin/Form';
import { CatalogTrial, SourceChoice, SourceTrial, SourceUpload } from '@/components/admin/MusicSources';
import { importMusicSource, removeMusicSource, saveSourceHosts } from '@/actions/music-sources';
import { kugouRecordings } from '@/components/public/kugou-recordings';
export default async function MusicWorkbench({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; channel?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const q = String(params.q || '')
    .trim()
    .slice(0, 100);
  const [settings, files, trialTracks] = await Promise.all([
    prisma.siteSetting.findUnique({
      where: { id: 'default' },
      select: { musicScriptId: true, musicProvider: true, musicQuality: true, musicAccountFallback: true, musicSourceUrl: true },
    }),
    prisma.musicSourceFile.findMany({
      select: { id: true, name: true, hosts: true, platforms: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    prisma.track.findMany({
      where: {
        active: true,
        OR: [
          { sourcePlatform: 'netease', sourceId: { in: Object.keys(kugouRecordings) } },
          { catalogRecording: { not: null } },
        ],
      },
      select: { id: true, title: true },
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    }),
  ]);
  const searchOptions: [CatalogSource, string][] = [
    ['xinghai', '星海'],
    ...files.map((file): [CatalogSource, string] => [('file:' + file.id) as CatalogSource, file.name]),
    ['kugou', '酷狗音乐'],
  ];
  const channel = searchOptions.find(([key]) => key === params.channel)?.[0] || 'xinghai';
  const external = Boolean(q);
  const matches = external ? await searchCatalog(channel, q).catch(() => null) : null;
  const rows = await prisma.track.findMany({
    where: external
      ? {
          OR: (matches?.songs || []).map((song) => ({
            sourcePlatform: song.native ? channel : 'kugou',
            sourceId: song.id,
          })),
        }
      : {},
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const selected = settings?.musicScriptId
    ? 'file:' + settings.musicScriptId
    : settings?.musicProvider || 'deployment';
  const inherited = process.env.MUSIC_PLAYBACK_PROVIDER === 'xinghai' ? '星海优先' : '酷狗账号优先';
  const options: [string, string][] = [
    ['deployment', '跟随部署设置 · ' + inherited],
    ['xinghai', '星海 · HTTPS 直连'],
    ['account', '酷狗概念版账号'],
    ['compat', '兼容音乐服务'],
    ...files.map((f): [string, string] => ['file:' + f.id, f.name]),
  ];
  const accountReady = Boolean(process.env.KUGOU_MUSIC_COOKIE_JSON);
  const fields: ItemField[] = [
    textField('title', '曲名', true),
    textField('artist', '歌手'),
    textField('album', '专辑'),
    orderField,
    textField('coverUrl', '封面链接'),
    textField('audioUrl', '音频地址'),
    textField('sourcePlatform', '曲目平台'),
    textField('sourceId', '平台曲目编号'),
    {
      key: 'quality',
      label: '曲目音质',
      type: 'select',
      options: qualityOptions,
      default: settings?.musicQuality || 'high',
    },
    check('active', '上架到歌单', true),
    lines('lrcText', '原文 LRC'),
    lines('translationText', '译文 LRC'),
    lines('romajiText', '罗马音 LRC'),
  ];
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>音乐工作台</h1>
          <p>管理电台歌单、播放源与逐行歌词。</p>
        </div>
      </header>
      <RecordDetails title="音源管理" note={options.find(([v]) => v === selected)?.[1]}>
        <StudioForm action={saveMusicSettings}>
          <SourceChoice
            value={selected}
            options={options}
            fallback={settings?.musicAccountFallback ?? true}
            accountReady={accountReady}
          />
          <small>
            酷狗账号{accountReady ? '已配置' : '尚未配置'}
            。首选音源用于未指定播放音源的曲目。
          </small>
          <label>
            兼容音乐服务地址
            <input name="musicSourceUrl" defaultValue={settings?.musicSourceUrl} />
          </label>
          <label>
            默认音质
            <ThemeSelect
              label="默认音质"
              name="musicQuality"
              defaultValue={settings?.musicQuality || 'high'}
              options={qualityOptions}
            />
          </label>
          <Save />
        </StudioForm>
        <RecordDetails title="导入音源文件" note="洛雪 .js">
          <StudioForm action={importMusicSource}>
            <SourceUpload />
            <Save>导入文件</Save>
          </StudioForm>
        </RecordDetails>
        {files.map((file) => (
          <RecordDetails
            key={file.id}
            title={file.name}
            note={settings?.musicScriptId === file.id ? '使用中' : '已导入'}
          >
            <p>声明支持 320k 的平台 · {file.platforms.split(',').join(' / ')}</p>
            <StudioForm action={saveSourceHosts}>
              <input type="hidden" name="id" value={file.id} />
              <label>
                允许访问的 HTTPS 域名
                <textarea name="hosts" defaultValue={file.hosts.split(',').join('\n')} rows={3} />
              </label>
              <Save>保存域名</Save>
            </StudioForm>
            <SourceTrial id={file.id} tracks={trialTracks.map((t) => [t.id, t.title])} />
            {settings?.musicScriptId !== file.id && (
              <StudioForm action={removeMusicSource} confirm="移除这个音源文件？需要时可重新导入。">
                <input type="hidden" name="id" value={file.id} />
                <Save danger>移除文件</Save>
              </StudioForm>
            )}
          </RecordDetails>
        ))}
      </RecordDetails>
      <form className="studio-filters studio-music-search">
        <ThemeSelect label="搜索音源" name="channel" defaultValue={channel} options={searchOptions} />
        <input
          type="search"
          name="q"
          aria-label="歌曲关键词"
          placeholder="输入曲名或歌手"
          maxLength={100}
          defaultValue={q}
        />
        <button>搜索</button>
      </form>
      {external &&
        (matches === null ? (
          <p role="status">渠道暂时无法返回结果，请重试或切换渠道。</p>
        ) : matches.songs.length === 0 ? (
          <p>没有找到歌曲，请更换关键词。</p>
        ) : (
          <>
            {' '}
            <p className="studio-status">
              {searchOptions.find(([key]) => key === channel)?.[1]} · {matches.notice}
            </p>
            <ul className="catalog-results">
              {matches.songs.map((song) => {
                const saved = rows.find(
                  (row) =>
                    row.sourcePlatform === (song.native ? channel : 'kugou') && row.sourceId === song.id,
                );
                return (
                  <li key={song.id}>
                    <div>
                      <strong>{song.title}</strong>
                      <small>{[song.artist, song.album].filter(Boolean).join(' · ')}</small>
                    </div>
                    <div className="catalog-actions">
                      <CatalogTrial source={channel} query={q} id={song.id} native={!!song.native} />
                      {saved && (saved.audioUrl || recordingFor(saved)?.provider === channel) ? (
                        <span>{saved.active ? '已在歌单' : '已下架'}</span>
                      ) : (
                        <StudioForm
                          action={addCatalogTrack.bind(null, channel, q, song.id, !!song.native)}
                        >
                          <Save>{saved ? '改用此音源' : '加入歌单'}</Save>
                        </StudioForm>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ))}
      {!external && rows.length === 0 && <p>没有匹配的曲目。</p>}
      {!external &&
        rows.map((track) => (
          <RecordDetails
            key={track.id}
            title={track.title}
            note={`${track.artist} · ${track.active ? '已上架' : '已下架'}`}
          >
            <ItemForm kind="music" fields={fields} item={track} />
          </RecordDetails>
        ))}
    </>
  );
}
