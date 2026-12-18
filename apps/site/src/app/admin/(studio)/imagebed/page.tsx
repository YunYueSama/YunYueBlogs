import Link from 'next/link';
import { StudioBar } from '@/components/admin/AdminShell';
import { ImagebedForm } from '@/components/admin/ImagebedForm';
import { defaultDestination } from '@/components/admin/UploadDestination';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { imagebedOrigin } from '@/lib/imagebed';

export default async function ImagebedPage() {
  await requireAdmin();
  const entry = await prisma.imagebedSetting.findUnique({ where: { id: 'default' } });
  const storage = defaultDestination();
  return (
    <>
      <StudioBar>
        <Link className="desk-link" href="/admin/media">
          素材库
        </Link>
        <Link className="desk-link" href="/admin/photowall">
          管理相册
        </Link>
      </StudioBar>
      <h1 className="desk-title">图床设置</h1>
      <section className="imagebed-sheet">
        <div className="destination-summary">
          <small>当前上传位置</small>
          <h2>{entry?.enabled ? entry.name : storage}</h2>
          <p>文章、手记、相册和素材库共用此设置。切换只影响新上传的图片，已有链接保持不变。</p>
        </div>
        <ImagebedForm
          name={entry?.name ?? '云月图床'}
          enabled={entry?.enabled ?? false}
          revision={entry?.revision ?? 0}
          configured={!!entry?.encryptedToken}
          endpoint={imagebedOrigin + '/upload'}
          storage={storage}
        />
      </section>
    </>
  );
}
