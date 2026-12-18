import { StudioBar } from '@/components/admin/AdminShell';
import { imageVariant } from '@/lib/image-variants';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { CollectionEditor } from '@/components/admin/CollectionEditor';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { UploadDestination } from '@/components/admin/UploadDestination';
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
        <CollectionEditor kind="albums" title="新建相册" label="新建相册" initial={{order:(albums.at(-1)?.order ?? -1)+1}}/>
      </StudioBar>
      <h1 className="desk-title">{album ? album.title : '相册管理'}<small>{album ? album._count.photos + ' 张照片' : albums.length + ' 个相册'}</small></h1>
      <div className="media-tools">
        <Link href={album ? '/admin/photowall' : '/admin/media'}>{album ? '← 全部相册' : '打开素材库'}</Link>
        <UploadDestination/>
      </div>
      {!album ? (
        <OrderScope entries={albums.map(({id,order})=>({id,order}))}>
          <div className="album-grid album-collection">
            {albums.map(({_count, photos, ...a}) => (
              <Ordered kind="albums" key={a.id} id={a.id}>
                <Link className="album-tile" href={'?album=' + a.id}>
                  {a.coverUrl || photos[0] ? (
                    <img src={imageVariant(a.coverUrl || photos[0].imageUrl, 480)} loading="lazy" alt="" />
                  ) : <span className="empty-cover">添加第一张照片</span>}
                  <strong>{a.title}</strong>
                  <small>{_count.photos} 张照片{a.featured && ' · 首页精选'}</small>
                </Link>
                <CollectionEditor kind="albums" initial={a} title="相册设置" label="相册设置"/>
              </Ordered>
            ))}
          </div>
          {!albums.length && <p className="desk-empty">新建相册后，可以上传照片或从素材库选图。</p>}
        </OrderScope>
      ) : (
        <>
          <div className="studio-links">
            <CollectionEditor kind="albums" initial={album} title="相册设置" label="相册设置" />
            <CollectionEditor
              kind="photos"
              title="引用已有图片"
              label="引用已有图片"
              initial={{ albumId: album.id }}
            />
          </div>
          <MediaUploader albumId={album.id} limitMb={mediaUploadLimitMb()} />
          <OrderScope entries={photos.map(({ id, order }) => ({ id, order }))}>
            <div className="album-grid photo-collection">
              {photos.map((p) => (
                <Ordered kind="photos" albumId={album.id} id={p.id} key={p.id}>
                  <img
                    className="studio-photo"
                    src={imageVariant(p.imageUrl, 480)}
                    alt={p.title}
                    loading="lazy"
                  />
                  <StudioForm action={editPhotoText.bind(null, p.id)} inlineSave>
                    <input key={'title'+p.title} aria-label="照片标题" name="title" placeholder="照片标题" defaultValue={p.title} />
                    <input key={'caption'+p.caption} aria-label="照片说明" name="caption" placeholder="添加照片说明" defaultValue={p.caption} />
                    <Save>保存说明</Save>
                  </StudioForm>
                  <div className="studio-actions">
                    <CoverButton albumId={album.id} id={p.id} />
                    <CollectionEditor kind="photos" initial={p} title="编辑照片" label="编辑照片"
                      albums={albums.map(a=>[a.id,a.title])}/>
                  </div>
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
