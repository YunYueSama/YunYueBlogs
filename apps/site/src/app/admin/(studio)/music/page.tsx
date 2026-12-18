import { StudioBar } from '@/components/admin/AdminShell';
import { Drawer } from '@/components/admin/WorkControls';
import { Plus, Pencil, ChevronRight, Search } from 'lucide-react';
import { catalogChannel, searchCatalog, type CatalogSource } from '@/lib/music-sources/catalog';
import { librariesFor } from '@/lib/music-sources/libraries';
import { recordingFor } from '@/lib/music-sources/recording';
import { playbackPolicy } from '@/lib/music-sources/policy';
import { addCatalogTrack } from '@/actions/music-catalog';
import { requireAdmin } from '@/lib/auth';
import { ThemeSelect } from '@/components/ThemeSelect';
import { prisma } from '@/lib/prisma';
import { qualityOptions } from '@/components/admin/content-options';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
import { saveMusicSettings } from '@/actions/settings';
import { Save, StudioForm } from '@/components/admin/Form';
import { SiteForm } from '@/components/admin/SettingFields';
import { CatalogSelectors, CatalogTrial, SourceChoice, SourceUpload, SourceFiles } from '@/components/admin/MusicSources';
import { importMusicSource } from '@/actions/music-sources';
import { kugouRecordings } from '@/components/public/kugou-recordings';
import Link from 'next/link';
import { TrackThumb, Ordered, Visibility, SearchInput, OrderScope } from '@/components/admin/WorkControls';
import { TrackEditor } from '@/components/admin/TrackEditor';
import { readKugouMembership, membershipMessage } from '@/lib/music-sources/kugou-membership';
import { refreshMusicMembership } from '@/actions/music-sources';
export default async function MusicWorkbench({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    channel?: string;
    library?: string;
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
    ['xinghai', '星海 · 内置'],
    ...files.map((file): [CatalogSource, string] => [('file:' + file.id) as CatalogSource, file.name]),
    ['kugou', '酷狗音乐'],
  ];
  const channel = searchOptions.find(([key]) => key === params.channel)?.[0] || 'xinghai';
  const platforms = Object.fromEntries(files.map(file => ['file:' + file.id, file.platforms]));
  const supported = librariesFor(channel, platforms[channel]);
  const library = supported.find(key => key === params.library) ?? supported[0];
  const matches = external ? await searchCatalog(channel, q, library).catch(() => null) : null;
  const rows = external
    ? await prisma.track.findMany({
        where: {
          OR: (matches?.songs || []).map((song) => ({
            sourcePlatform: catalogChannel(channel, song),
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
  const [libraryRows, libraryTotal] = sources
    ? ([[], 0] as const)
    : await Promise.all([
        prisma.track.findMany({
          where: libraryWhere,
          skip: (page - 1) * ADMIN_PAGE_SIZE,
          take: ADMIN_PAGE_SIZE,
          select: {
            id: true,
            title: true,
            artist: true,
            album: true,
            coverUrl: true,
            active: true,
            order: true,
          },
          orderBy: [{ order: 'asc' }, { id: 'asc' }],
        }),
        prisma.track.count({ where: libraryWhere }),
      ]);
  const id = sources ? undefined : params.track;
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
  const policy = playbackPolicy(settings);
  const membership = sources ? await readKugouMembership() : null;
  const accountDate = (date: Date) =>
    new Intl.DateTimeFormat('zh-CN', {
      timeZone: 'Asia/Shanghai',
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  return (
    <>
      <StudioBar>
        {sources ? (
          <Drawer title="导入音源文件" icon="file">
            <section className="source-upload">
              <StudioForm action={importMusicSource}>
                <SourceUpload />
                <Save>导入文件</Save>
              </StudioForm>
            </section>
          </Drawer>
        ) : (
          <Link prefetch={false} className="studio-primary" href="/admin/music?tab=sources">
            <Plus size={16} />
            搜索歌曲
          </Link>
        )}
      </StudioBar>
      <h1 className="desk-title">
        {sources ? '音源管理' : '曲库'}
        {!sources && <small>{libraryTotal} 首</small>}
      </h1>
      {sources && (
        <>
          <form className="catalog-search" key={channel + library + q}>
            <input type="hidden" name="tab" value="sources" />
            <CatalogSelectors options={searchOptions} initialSource={channel} initialLibrary={library} platforms={platforms} />
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              name="q"
              aria-label="歌曲关键词"
              placeholder="输入曲名或歌手"
              maxLength={100}
              defaultValue={q}
            />
            <button className="studio-primary">搜索</button>
          </form>
          {external &&
            (matches === null ? (
              <p role="status">渠道暂时无法返回结果，请重试或切换渠道。</p>
            ) : matches.songs.length === 0 ? (
              <p>没有找到歌曲，请更换关键词。</p>
            ) : (
              <>
                <ul className="catalog-results">
                  {matches.songs.map((song) => {
                    const origin = catalogChannel(channel, song);
                    const saved = rows.find(
                      (row) =>
                        row.sourcePlatform === origin && row.sourceId === song.id,
                    );
                    const standardOnly = !song.native && song.highHash === '';
                    const savedRecording = saved && recordingFor(saved);
                    const sameSource = standardOnly
                      ? !!savedRecording?.standard
                      : !savedRecording?.standard && savedRecording?.provider === channel;
                    return (
                      <li key={channel + library + q + song.id}>
                        <TrackThumb url={song.coverUrl} />
                        <div className="catalog-name">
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
                        <small className="catalog-origin">
                          {standardOnly
                            ? '酷狗曲库暂无极高版，试听时核验可用的完整版本。'
                            : <>{searchOptions.find(([key]) => key === channel)?.[1]} · {matches.notice}</>}
                        </small>
                        <div className="catalog-actions">
                          <CatalogTrial source={channel} query={q} id={song.id} library={library} channel={origin} />
                          {saved && (saved.audioUrl || sameSource) ? (
                            <Link
                              prefetch={false}
                              href={'/admin/music?track=' + encodeURIComponent(saved.id)}
                            >
                              {saved.active ? '已在歌单' : '已下架'} · 查看曲目
                            </Link>
                          ) : (
                            <StudioForm
                              action={addCatalogTrack.bind(null, channel, q, song.id, library, origin)}
                            >
                              <Save>
                                <Plus size={16} />
                                {saved ? '改用此音源' : '加入歌单'}
                              </Save>
                            </StudioForm>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            ))}
          <SourceFiles
            files={files}
            preferred={settings?.musicScriptId}
            tracks={trialTracks.map((t) => [t.id, t.title])}
          >
            <h2>前台播放策略</h2>
            <details className="source-policy">
              <summary>
                <span>
                  {options.find(([v]) => v === selected)?.[1]}
                  {policy.fallback && (policy.provider === 'xinghai' || policy.provider === 'file')
                    ? ' → 酷狗账号备用'
                    : ''}
                </span>
                <span>
                  {qualityOptions.find(([v]) => v === (settings?.musicQuality || 'high'))?.[1]}
                  <Pencil size={14} />
                </span>
              </summary>
              <SiteForm action={saveMusicSettings} label="保存">
                <SourceChoice
                  value={selected}
                  options={options}
                  fallback={settings?.musicAccountFallback ?? true}
                  accountReady={accountReady}
                />
                <small>
                  第三方音源可独立使用。酷狗账号{accountReady ? '已配置' : '尚未配置'}，仅用于账号播放或已开启的同录音备用。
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
              </SiteForm>
            </details>
            {membership && (
              <details className="source-membership">
                <summary>
                  <span>酷狗账号 · {membership.configured ? '自动续领与 SVIP' : '未配置'}</span>
                  <span>
                    查看
                    <ChevronRight size={14} />
                  </span>
                </summary>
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
                  SVIP。只有平台记录和有效权益均确认后才显示续领完成；需要额外操作时，请在酷狗概念版 App
                  完成。
                </small>
                {membership.configured && (
                  <StudioForm action={refreshMusicMembership}>
                    <Save>核实并续领</Save>
                  </StudioForm>
                )}
              </details>
            )}{' '}
          </SourceFiles>
        </>
      )}{' '}
      {!sources && (
        <OrderScope entries={libraryRows.map(({ id, order }) => ({ id, order }))}>
          <div className={'master-detail ' + (track ? 'detail-open' : '')}>
            <section className="studio-panel track-list">
              <form className="library-filter">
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
              <div className="library-head">
                <span>全站默认顺序</span>
                <span>
                  曲目<span className="artist-label"> / 歌手</span>
                </span>
                <span className="library-artist">歌手</span>
                <span>专辑</span>
                <span>状态</span>
              </div>
              {libraryRows.map((t) => (
                <Ordered kind="music" id={t.id} key={t.id}>
                  <Link
                    prefetch={false}
                    href={'?' + new URLSearchParams({ ...libraryParams, track: t.id })}
                    aria-current={track?.id === t.id ? 'page' : undefined}
                  >
                    <TrackThumb key={t.coverUrl} url={t.coverUrl} />
                    <span>
                      {t.title}
                      <small>{t.artist}</small>
                    </span>
                    <span className="library-artist">{t.artist || '—'}</span>
                    <span className="library-album">{t.album || '—'}</span>
                  </Link>
                  <Visibility
                    kind="music"
                    id={t.id}
                    value={t.active}
                    label={t.active ? '已上架' : '已下架'}
                  />
                </Ordered>
              ))}
              {!library.length && (
                <p>
                  没有匹配的曲目。<Link href="/admin/music">清空筛选</Link>或
                  <Link href="?tab=sources">搜索歌曲</Link>。
                </p>
              )}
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
