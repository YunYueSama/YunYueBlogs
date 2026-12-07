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
import { SourceChoice, SourceTrial, SourceUpload } from '@/components/admin/MusicSources';
import { importMusicSource, removeMusicSource, saveSourceHosts } from '@/actions/music-sources';
import { kugouRecordings } from '@/components/public/kugou-recordings';
export default async function MusicWorkbench({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  const { q = '' } = await searchParams;
  const [rows, settings, files, trialTracks] = await Promise.all([
    prisma.track.findMany({
      where: q
        ? { OR: [{ title: { contains: q } }, { artist: { contains: q } }, { album: { contains: q } }] }
        : {},
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    }),
    prisma.siteSetting.findUnique({ where: { id: 'default' } }),
    prisma.musicSourceFile.findMany({select:{id:true,name:true,hosts:true,platforms:true},orderBy:[{name:'asc'},{id:'asc'}]}),
    prisma.track.findMany({where:{active:true,sourcePlatform:'netease',sourceId:{in:Object.keys(kugouRecordings)}},
      select:{id:true,title:true},orderBy:[{order:'asc'},{id:'asc'}]}),
  ]);
  const selected = settings?.musicScriptId ? 'file:'+settings.musicScriptId : settings?.musicProvider || 'deployment';
  const inherited = process.env.MUSIC_PLAYBACK_PROVIDER==='xinghai'?'星海优先':'酷狗账号优先';
  const options: [string,string][] = [['deployment','跟随部署设置 · '+inherited],['xinghai','星海 · HTTPS 直连'],
    ['account','酷狗概念版账号'],['compat','兼容音乐服务'],...files.map((f):[string,string]=>['file:'+f.id,f.name])];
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
      <RecordDetails title="音源管理" note={options.find(([v])=>v===selected)?.[1]}>
        <StudioForm action={saveMusicSettings}>
          <SourceChoice value={selected} options={options} fallback={settings?.musicAccountFallback ?? true} accountReady={accountReady}/>
          <small>酷狗账号{accountReady?'已配置':'尚未配置'}。设置用于歌单中已映射的录音；自有音频使用曲目地址。</small>
          <label>
            兼容音乐服务地址
            <input name="musicSourceUrl" defaultValue={settings?.musicSourceUrl} />
          </label>
          <label>
            默认音质
            <ThemeSelect label="默认音质" name="musicQuality"
              defaultValue={settings?.musicQuality || 'high'} options={qualityOptions} />
          </label>
          <Save />
        </StudioForm>
      </RecordDetails>
      <RecordDetails title="导入音源文件" note="洛雪 .js">
        <StudioForm action={importMusicSource}>
          <SourceUpload/>
          <Save>导入文件</Save>
        </StudioForm>
      </RecordDetails>
      {files.map(file=><RecordDetails key={file.id} title={file.name} note={settings?.musicScriptId===file.id?'使用中':'已导入'}>
        <p>声明支持 320k 的平台 · {file.platforms.split(',').join(' / ')}</p>
        <StudioForm action={saveSourceHosts}><input type="hidden" name="id" value={file.id}/>
          <label>允许访问的 HTTPS 域名<textarea name="hosts" defaultValue={file.hosts.split(',').join('\n')} rows={3}/></label>
          <Save>保存域名</Save>
        </StudioForm>
        <SourceTrial id={file.id} tracks={trialTracks.map(t=>[t.id,t.title])}/>
        {settings?.musicScriptId!==file.id && <StudioForm action={removeMusicSource} confirm="移除这个音源文件？需要时可重新导入。">
          <input type="hidden" name="id" value={file.id}/><Save danger>移除文件</Save>
        </StudioForm>}
      </RecordDetails>)}
      <RecordDetails title="添加曲目">
        <ItemForm kind="music" fields={fields} />
      </RecordDetails>
      <form className="studio-filters">
        <input
          name="q"
          aria-label="搜索站内歌单"
          placeholder="搜索站内曲名、歌手或专辑"
          defaultValue={q}
        />
        <button>搜索</button>
      </form>
      {rows.length === 0 && <p>没有匹配的曲目。</p>}
      {rows.map((track) => (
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
