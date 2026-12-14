import { StudioBar } from '@/components/admin/AdminShell';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
import { CopyLink } from '@/components/admin/Form';
import { MediaTile, Drawer } from '@/components/admin/WorkControls';
import { SearchInput } from '@/components/admin/WorkControls';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
export default async function MediaPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; page?: string }>;
}) {
  await requireAdmin();
  const params = await searchParams,
    page = adminPage(params.page),
    q = (params.q || '').slice(0, 160);
  const where = q ? { filename: { contains: q } } : {};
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

      <form className="studio-filters">
        <SearchInput label="搜索素材" value={q} />
        <button>搜索</button>
      </form>
      <div className="studio-media-grid">
        {files.map((file) => (
          <article className="studio-media" key={file.id}>
            <MediaTile url={file.url} name={file.filename} />
            <strong>{file.filename}</strong>
            <span>{Math.ceil(file.size / 1024)} KB</span>
            <CopyLink url={file.url} />
          </article>
        ))}
      </div>
      {!files.length && (
        <p className="desk-empty">
          {q ? '未找到匹配的文件，请更换关键词。' : '还没有图片。点击右上角上传图片，文章和相册都能使用。'}
        </p>
      )}
      <Pagination page={page} total={total} params={{ q }} />
    </>
  );
}
