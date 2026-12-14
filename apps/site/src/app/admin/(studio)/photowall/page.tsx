import { StudioBar } from '@/components/admin/AdminShell';
import { imageVariant } from '@/lib/image-variants';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { CollectionEditor } from '@/components/admin/CollectionEditor';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
import Link from 'next/link';
import { Ordered, CoverButton, OrderScope } from '@/components/admin/WorkControls';
import { editPhotoText } from '@/actions/content';
import { StudioForm, Save } from '@/components/admin/Form';
export default async function PhotoMediaManager({
  searchParams,
}: {
  searchParams: Promise<{ album?: string; page?: string }>;
}) {
  await requireAdmin();
  const albums = await prisma.album.findMany({
    include: {
      _count: { select: { photos: true } },
      photos: { select: { imageUrl: true }, orderBy: [{ order: 'asc' }, { id: 'asc' }], take: 1 },
    },
    orderBy: [{ order: 'asc' }, { id: 'asc' }],
  });
  const params = await searchParams;
  const requested = params.album;
  const page = adminPage(params.page);
  const album = albums.find((a) => a.id === requested);
  const photos = album
    ? await prisma.photo.findMany({
        where: { albumId: album.id },
        skip: (page - 1) * ADMIN_PAGE_SIZE,
        take: ADMIN_PAGE_SIZE,
        orderBy: [{ order: 'asc' }, { id: 'asc' }],
      })
    : [];
  return (
    <>
      <StudioBar>
        <CollectionEditor kind="albums" title="新建相册" label="新建相册" />
      </StudioBar>
      <h1 className="desk-title">相册管理</h1>

      {!album ? (
        <div className="album-grid">
          {albums.map((a) => (
            <Link key={a.id} className="album-tile" href={'?album=' + a.id}>
              {(a.coverUrl || a.photos[0]) && (
                <img src={imageVariant(a.coverUrl || a.photos[0].imageUrl, 480)} loading="lazy" alt="" />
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
            <CollectionEditor kind="albums" id={album.id} title="相册设置" label="相册设置" />
            <CollectionEditor
              kind="photos"
              title="引用已有图片"
              label="引用已有图片"
              initial={{ albumId: album.id }}
            />
          </div>
          <MediaUploader albumId={album.id} limitMb={mediaUploadLimitMb()} />
          <OrderScope entries={photos.map(({ id, order }) => ({ id, order }))}>
            <div className="album-grid">
              {photos.map((p) => (
                <Ordered kind="photos" albumId={album.id} id={p.id} key={p.id}>
                  <img
                    className="studio-photo"
                    src={imageVariant(p.imageUrl, 480)}
                    alt={p.title}
                    loading="lazy"
                  />
                  <StudioForm action={editPhotoText.bind(null, p.id)}>
                    <input aria-label="照片标题" name="title" defaultValue={p.title} />
                    <input aria-label="照片说明" name="caption" defaultValue={p.caption} />
                    <Save>保存说明</Save>
                  </StudioForm>
                  <CoverButton albumId={album.id} id={p.id} />
                  <CollectionEditor kind="photos" id={p.id} title="编辑照片" />
                </Ordered>
              ))}
            </div>
          </OrderScope>
          <Pagination page={page} total={album._count.photos} params={{ album: album.id }} />
        </>
      )}
    </>
  );
}
