import Link from 'next/link';
import { CloudUpload } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import { mediaStore, MediaStorageError } from './media-storage';

export function defaultDestination() {
  try {
    return mediaStore().label;
  } catch (error) {
    if (error instanceof MediaStorageError) return '默认存储未配置';
    throw error;
  }
}

export async function UploadDestination() {
  const current = await prisma.imagebedSetting.findUnique({
    where: { id: 'default' },
    select: { name: true, enabled: true },
  });
  return (
    <Link className="upload-destination" href="/admin/imagebed">
      <CloudUpload size={16} />
      上传至 {current?.enabled ? current.name : defaultDestination()}
    </Link>
  );
}
