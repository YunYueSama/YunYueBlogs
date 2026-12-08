import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { ItemForm, textField, check, lines, orderField, type ItemField } from '@/components/admin/ItemForm';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
const albumFields = [
  textField('title', '相册名', true),
  textField('slug', '地址标识', true),
  textField('coverUrl', '封面地址'),
  lines('description', '相册简介'),
  orderField,
  check('featured', '首页精选相册'),
];
import Link from 'next/link';
import { Drawer, Ordered, CoverButton } from '@/components/admin/WorkControls';
import { editPhotoText } from '@/actions/content';
import { StudioForm, Save } from '@/components/admin/Form';
export default async function PhotoMediaManager({
  searchParams,
}: {
  searchParams: Promise<{ album?: string }>;
}) {
  await requireAdmin();
  const albums = await prisma.album.findMany({
    include: {
      _count: { select: { photos: true } },
      photos: { select: { imageUrl: true }, orderBy: [{ order: 'asc' }, { id: 'asc' }], take: 1 },
    },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const requested = (await searchParams).album;
  const album = albums.find((a) => a.id === requested);
  const photos = album
    ? await prisma.photo.findMany({
        where: { albumId: album.id },
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
      })
    : [];
  const photoFields: ItemField[] = [
    {
      key: 'albumId',
      label: '所属相册',
      type: 'select',
      required: true,
      options: albums.map((a) => [a.id, a.title]),
    },
    textField('title', '照片标题'),
    textField('imageUrl', '照片地址', true),
    lines('caption', '说明'),
    orderField,
  ];
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>相册管理</h1>
          <p>按主题整理照片，设置相册和照片的展示顺序。</p>
        </div>
      </header>
      <Drawer title="新建相册">
        <ItemForm kind="albums" fields={albumFields} />
      </Drawer>
      {!album ? (
        <div className="album-grid">
          {albums.map((a) => (
            <Link key={a.id} className="album-tile" href={'?album=' + a.id}>
              {(a.coverUrl || a.photos[0]) && (
                <img src={a.coverUrl || a.photos[0].imageUrl} loading="lazy" alt="" />
              )}
              <strong>{a.title}</strong>
              <small>{a._count.photos} 张照片</small>
            </Link>
          ))}
        </div>
      ) : (
        <>
          <div className="studio-links">
            <Link href="/admin/photowall">← 全部相册</Link>
            <h2>{album.title}</h2>
            <Drawer title="相册设置">
              <ItemForm kind="albums" fields={albumFields} item={album} />
            </Drawer>
            <Drawer title="引用已有图片">
              <ItemForm kind="photos" fields={photoFields} item={{ albumId: album.id }} />
            </Drawer>
          </div>
          <MediaUploader albumId={album.id} limitMb={mediaUploadLimitMb()} />
          <div className="album-grid">
            {photos.map((p) => (
              <Ordered kind="photos" albumId={album.id} id={p.id} key={p.id}>
                <img className="studio-photo" src={p.imageUrl} alt={p.title} loading="lazy" />
                <StudioForm action={editPhotoText.bind(null, p.id)}>
                  <input aria-label="照片标题" name="title" defaultValue={p.title} />
                  <input aria-label="照片说明" name="caption" defaultValue={p.caption} />
                  <Save>保存说明</Save>
                </StudioForm>
                <CoverButton albumId={album.id} id={p.id} />
                <Drawer title="编辑照片">
                  <ItemForm kind="photos" fields={photoFields} item={p} />
                </Drawer>
              </Ordered>
            ))}
          </div>
        </>
      )}
    </>
  );
}
