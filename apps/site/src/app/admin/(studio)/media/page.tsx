import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { MediaUploader } from '@/components/admin/MediaUploader';
import { mediaUploadLimitMb } from '@/components/admin/media-storage';
import { CopyLink } from '@/components/admin/Form';
import { MediaTile } from '@/components/admin/WorkControls';
export default async function MediaPage() {
  await requireAdmin();
  const files = await prisma.media.findMany({ orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  return (
    <>
      <header className="studio-heading">
        <div>
          <h1>素材库</h1>
          <p>上传公开图片，复制地址后可插入文稿、相册或站点封面。</p>
        </div>
      </header>
      <MediaUploader limitMb={mediaUploadLimitMb()} />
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
    </>
  );
}
