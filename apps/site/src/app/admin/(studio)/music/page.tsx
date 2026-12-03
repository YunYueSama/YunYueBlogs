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
export default async function MusicWorkbench({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requireAdmin();
  const { q = '' } = await searchParams;
  const [rows, settings] = await Promise.all([
    prisma.track.findMany({
      where: q
        ? { OR: [{ title: { contains: q } }, { artist: { contains: q } }, { album: { contains: q } }] }
        : {},
      orderBy: [{ order: 'asc' }, { id: 'asc' }],
    }),
    prisma.siteSetting.findUnique({ where: { id: 'default' } }),
  ]);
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
      <RecordDetails title="音源与默认音质">
        <StudioForm action={saveMusicSettings}>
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
