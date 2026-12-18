import { StudioBar } from '@/components/admin/AdminShell';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
import Link from 'next/link';
import { UploadDestination } from '@/components/admin/UploadDestination';
import { MediaTile, Drawer } from '@/components/admin/WorkControls';
import { SearchInput } from '@/components/admin/WorkControls';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string; trash?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams,
    page = adminPage(params.page),
    q = (params.q || '').slice(0, 160);
  const trash = params.trash === '1';
  const where = {deletedAt:trash ? {not:null} : null, ...(q && {filename:{contains:q}})};
  const [files, total] = await Promise.all([
    prisma.media.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
      skip: (page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
    }),
    prisma.media.count({ where }),
  ]);
  return (
    <>
      <StudioBar>
        <Drawer title="上传图片" icon="upload">
          <MediaUploader limitMb={mediaUploadLimitMb()} />
        </Drawer>
      </StudioBar>
      <h1 className="desk-title">
        素材库<small>{total} 张</small>
      </h1>
      <div className="media-tools">
        <nav className="studio-segments" aria-label="素材状态">
          <Link href="/admin/media" aria-current={!trash?'page':undefined}>全部素材</Link>
          <Link href="?trash=1" aria-current={trash?'page':undefined}>回收站</Link>
        </nav>
        <UploadDestination />
      </div>
      <form className="studio-filters">
        {trash && <input type="hidden" name="trash" value="1"/>}
        <SearchInput key={String(trash)} label="搜索素材" value={q} />
        <button>搜索</button>
      </form>
      <div className="studio-media-grid">
        {files.map((file) => (
          <article className="studio-media" key={file.id}>
            <MediaTile id={file.id} url={file.url} name={file.filename} deleted={trash} sizeKb={Math.ceil(file.size / 1024)} />
          </article>
        ))}
      </div>
      {!files.length && (
        <p className="desk-empty">
          {q ? '未找到匹配的文件，请更换关键词。' : trash ? '回收站为空。' : '还没有图片。点击右上角上传图片，文章和相册都能使用。'}
        </p>
      )}
      <Pagination page={page} total={total} params={{ q, ...(trash && {trash:'1'}) }} />
    </>
  );
}
