import { searchCatalog, type CatalogSource } from '@/lib/music-sources/catalog';
import { recordingFor } from '@/lib/music-sources/recording';
import { addCatalogTrack } from '@/actions/music-catalog';
import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import { prisma } from '@/lib/prisma';
import { qualityOptions } from '@/components/admin/content-options';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
import { saveMusicSettings } from '@/actions/settings';
import { Save, StudioForm } from '@/components/admin/Form';
import {
  CatalogTrial,
  SourceChoice,
  SourceTrial,
  SourceUpload,
  SourceFiles,
} from '@/components/admin/MusicSources';
import {
  switchPreferredFile,
  importMusicSource,
  removeMusicSource,
  saveSourceHosts,
} from '@/actions/music-sources';
import { kugouRecordings } from '@/components/public/kugou-recordings';
import Link from 'next/link';
import {
  TrackThumb,
  Ordered,
  Visibility,
  SearchInput,
  OrderScope,
} from '@/components/admin/WorkControls';
import { TrackEditor } from '@/components/admin/TrackEditor';
import { readKugouMembership, membershipMessage } from '@/lib/music-sources/kugou-membership';
import { refreshMusicMembership } from '@/actions/music-sources';
export default async function MusicWorkbench({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    channel?: string;
    tab?: string;
    track?: string;
    find?: string;
    status?: string;
    page?: string;
  }>;
}) {
  await requireAdmin();
  const params = await searchParams;
  const q = String(params.q || '')
    .trim()
    .slice(0, 100);
  const external = Boolean(q);
  const sources = params.tab === 'sources' || external;
  const page = adminPage(params.page),
    find = (params.find || '').trim().slice(0, 100);
  const status = ['active', 'hidden'].includes(params.status || '') ? params.status! : '';
  const libraryWhere = {
    ...(find ? { OR: [{ title: { contains: find } }, { artist: { contains: find } }] } : {}),
    ...(status ? { active: status === 'active' } : {}),
  };
  const libraryParams = { find, status, page: String(page) };
  const [settings, files, trialTracks] = await Promise.all([
    sources
      ? prisma.siteSetting.findUnique({
          where: { id: 'default' },
          select: {
            musicScriptId: true,
            musicProvider: true,
            musicQuality: true,
            musicAccountFallback: true,
            musicSourceUrl: true,
          },
        })
      : null,
    prisma.musicSourceFile.findMany({
      select: { id: true, name: true, hosts: true, platforms: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
    sources
      ? prisma.track.findMany({
          where: {
            active: true,
            OR: [
              { sourcePlatform: 'netease', sourceId: { in: Object.keys(kugouRecordings) } },
              { catalogRecording: { not: null } },
            ],
          },
          select: { id: true, title: true },
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
        })
      : [],
  ]);
  const searchOptions: [CatalogSource, string][] = [
    ['xinghai', '星海'],
    ...files.map((file): [CatalogSource, string] => [('file:' + file.id) as CatalogSource, file.name]),
    ['kugou', '酷狗音乐'],
  ];
  const channel = searchOptions.find(([key]) => key === params.channel)?.[0] || 'xinghai';
  const matches = external ? await searchCatalog(channel, q).catch(() => null) : null;
  const rows = external
    ? await prisma.track.findMany({
        where: {
          OR: (matches?.songs || []).map((song) => ({
            sourcePlatform: song.native ? channel : 'kugou',
            sourceId: song.id,
          })),
        },
        select: {
          id: true,
          sourceId: true,
          sourcePlatform: true,
          active: true,
          catalogRecording: true,
          audioUrl: true,
        },
      })
    : [];
  const [library, libraryTotal] = sources
    ? ([[], 0] as const)
    : await Promise.all([
        prisma.track.findMany({
          where: libraryWhere,
          skip: (page - 1) * ADMIN_PAGE_SIZE,
          take: ADMIN_PAGE_SIZE,
          select: { id: true, title: true, artist: true, coverUrl: true, active: true, order: true },
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
        }),
        prisma.track.count({ where: libraryWhere }),
      ]);
  const id = params.track || library[0]?.id;
  const track = id ? await prisma.track.findUnique({ where: { id } }) : null;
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
  const membership = sources ? await readKugouMembership() : null;
  const accountDate = (date: Date) =>
    new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>音乐工作台</h1>
          <p>
            {sources
              ? '搜索曲目、独立试播或维护前台播放策略。'
              : '管理全站默认播放顺序、曲目资料和同步歌词。'}
          </p>
        </div>
      </header>
      <nav className="studio-segments">
        <Link href="/admin/music" aria-current={!sources ? 'page' : undefined}>
          曲库管理
        </Link>
        <Link href="?tab=sources" aria-current={sources ? 'page' : undefined}>
          音源管理与搜索
        </Link>
      </nav>
      {sources && (
        <>
          <form className="studio-filters studio-music-search">
            <input type="hidden" name="tab" value="sources" />
            <ThemeSelect
              label="搜索音源"
              name="channel"
              defaultValue={channel}
              options={searchOptions}
            />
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
                        row.sourcePlatform === (song.native ? channel : 'kugou') &&
                        row.sourceId === song.id,
                    );
                    return (
                      <li key={channel + q + song.id}>
                        <div>
                          <strong>{song.title}</strong>
                          <small>
                            {[
                              song.artist,
                              song.album,
                              song.durationMs > 0
                                ? Math.floor(song.durationMs / 60000) +
                                  ':' +
                                  String(Math.floor(song.durationMs / 1000) % 60).padStart(2, '0')
                                : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </small>
                        </div>
                        <div className="catalog-actions">
                          <CatalogTrial source={channel} query={q} id={song.id} native={!!song.native} />
                          {saved && (saved.audioUrl || recordingFor(saved)?.provider === channel) ? (
                            <Link
                              prefetch={false}
                              href={'/admin/music?track=' + encodeURIComponent(saved.id)}
                            >
                              {saved.active ? '已在歌单' : '已下架'} · 查看曲目
                            </Link>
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
          <div className="source-layout">
            <div className="source-stack">
              <h2>已导入文件</h2>
              {!files.length && <p>尚未导入文件，可在下方选择本机音源文件。</p>}
              <SourceFiles
                files={files.map(({ id, name }) => ({ id, name }))}
                preferred={settings?.musicScriptId}
              >
                {files.map((file) => (
                  <section className="studio-panel source-file" key={file.id}>
                    <h2>{file.name}</h2>
                    <small>{settings?.musicScriptId === file.id ? '使用中' : '已导入'}</small>
                    <StudioForm
                      action={switchPreferredFile.bind(
                        null,
                        file.id,
                        settings?.musicScriptId !== file.id,
                      )}
                    >
                      <Save>{settings?.musicScriptId === file.id ? '取消首选' : '设为首选'}</Save>
                    </StudioForm>
                    <SourceTrial id={file.id} tracks={trialTracks.map((t) => [t.id, t.title])} />
                    <p>声明支持 320k 的平台 · {file.platforms.split(',').join(' / ')}</p>
                    <StudioForm action={saveSourceHosts}>
                      <input type="hidden" name="id" value={file.id} />
                      <label>
                        允许访问的 HTTPS 域名
                        <textarea
                          name="hosts"
                          defaultValue={file.hosts.split(',').join('\n')}
                          rows={3}
                        />
                      </label>
                      <Save>保存域名</Save>
                    </StudioForm>
                    {settings?.musicScriptId !== file.id && (
                      <StudioForm
                        action={removeMusicSource}
                        confirm="移除这个音源文件？需要时可重新导入。"
                      >
                        <input type="hidden" name="id" value={file.id} />
                        <Save danger>移除文件</Save>
                      </StudioForm>
                    )}
                  </section>
                ))}
              </SourceFiles>
              <section className="studio-panel source-upload">
                <h2>导入音源文件</h2>
                <StudioForm action={importMusicSource}>
                  <SourceUpload />
                  <Save>导入文件</Save>
                </StudioForm>
              </section>
            </div>
            <div className="source-stack">
              <section className="studio-panel source-policy">
                <h2>前台播放策略</h2>
                <small>{options.find(([v]) => v === selected)?.[1]}</small>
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
              </section>
              {membership && (
                <section className="studio-panel source-membership" aria-labelledby="membership-title">
                  <h2 id="membership-title">酷狗自动续领与 SVIP</h2>
                  <p>{membershipMessage(membership)}</p>
                  {membership.row?.checkedAt && <p>最近核实：{accountDate(membership.row.checkedAt)}</p>}
                  {membership.row?.expiresAt && (
                    <p>平台返回的 SVIP 到期时间：{accountDate(membership.row.expiresAt)}</p>
                  )}
                  <p>
                    {process.env.CRON_SECRET
                      ? '每日北京时间 00:10 附近自动核实并续领，播放遇到权益不足时也会自动核实。'
                      : '每日任务尚未配置；播放遇到权益不足时仍会自动核实。'}
                  </p>
                  <small>
                    普通会员不等于
                    SVIP。只有平台记录和有效权益均确认后才显示续领完成；需要额外操作时，请在酷狗概念版
                    App 完成。
                  </small>
                  {membership.configured && (
                    <StudioForm action={refreshMusicMembership}>
                      <Save>核实并续领</Save>
                    </StudioForm>
                  )}
                </section>
              )}
            </div>
          </div>
        </>
      )}
      {!sources && (
        <OrderScope entries={library.map(({ id, order }) => ({ id, order }))}>
          <div className={'master-detail ' + (params.track ? 'detail-open' : '')}>
            <section className="studio-panel track-list">
              <form className="studio-stack">
                <SearchInput name="find" label="筛选曲库" value={find} />
                <ThemeSelect
                  name="status"
                  label="上架状态"
                  defaultValue={status}
                  options={[
                    ['', '全部曲目'],
                    ['active', '已上架'],
                    ['hidden', '未上架'],
                  ]}
                />
                <button>筛选</button>
              </form>
              <small>此处调整全站默认顺序，访客的个人排序不受影响。</small>
              {library.map((t) => (
                <Ordered kind="music" id={t.id} key={t.id}>
                  <Link
                    href={'?' + new URLSearchParams({ ...libraryParams, track: t.id })}
                    aria-current={track?.id === t.id ? 'page' : undefined}
                  >
                    <TrackThumb key={t.coverUrl} url={t.coverUrl} />
                    <span>
                      {t.title}
                      <small>{t.artist}</small>
                    </span>
                  </Link>
                  <Visibility kind="music" id={t.id} value={t.active} label="上架" />
                </Ordered>
              ))}
              {!library.length && <p>没有匹配的曲目。</p>}
              <Pagination page={page} total={libraryTotal} params={{ find, status }} />
            </section>
            {track && (
              <section className="studio-panel track-detail" key={track.id}>
                <h2>{track.title}</h2>
                <Link className="track-back" href={'?' + new URLSearchParams(libraryParams)}>
                  ← 返回曲库
                </Link>
                <TrackEditor
                  track={track}
                  options={searchOptions}
                  provider={recordingFor(track)?.provider || ''}
                  canChoose={!track.audioUrl && !!recordingFor(track)?.kugou}
                />
              </section>
            )}
          </div>
        </OrderScope>
      )}
    </>
  );
}
