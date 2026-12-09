import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
import { CopyLink } from '@/components/admin/Form';
import { MediaTile } from '@/components/admin/WorkControls';
import { SearchInput } from '@/components/admin/WorkControls';
import { Pagination } from '@/components/admin/Pagination';
import { adminPage, ADMIN_PAGE_SIZE } from '@/lib/admin-pagination';
export default async function MediaPage({searchParams}: {searchParams: Promise<{q?:string;page?:string}>}) {
  await requireAdmin();
  const params = await searchParams, page=adminPage(params.page), q=(params.q||'').slice(0,160);
  const where=q?{filename:{contains:q}}:{};
  const [files,total] = await Promise.all([
    prisma.media.findMany({where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],skip:(page-1)*ADMIN_PAGE_SIZE,take:ADMIN_PAGE_SIZE}),
    prisma.media.count({where}),
  ]);
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>素材库</h1>
          <p>文章插图、封面与相册，共用一处图片库。</p>
        </div>
      </header>
      <MediaUploader limitMb={mediaUploadLimitMb()} />
      <form className="studio-filters"><SearchInput label="搜索素材" value={q}/><button>搜索</button></form>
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
      {files.length === 0 && <p>还没有上传素材。</p>}
      <Pagination page={page} total={total} params={{q}}/>
    </>
  );
}
