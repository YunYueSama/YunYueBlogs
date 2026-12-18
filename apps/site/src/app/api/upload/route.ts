import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { revalidatePath } from 'next/cache';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { uploadImagebed } from '@/lib/imagebed';
import { sameOrigin } from '@/components/admin/request-origin';
import {
  mediaStore,
  mediaUploadLimitMb,
  MediaStorageError,
  storeAndRegister,
} from '@/components/admin/media-storage';

export const runtime = 'nodejs';
const accepted: Record<string, string> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/avif': 'heif',
};
const failure = (status: number, error: string) => Response.json({ error }, { status });

async function limitedForm(request: Request, maxBody: number) {
  const stream = request.body?.getReader();
  if (!stream) return null;
  const chunks: Uint8Array[] = [];
  let count = 0;
  try {
    while (true) {
      const { done, value } = await stream.read();
      if (done) break;
      count += value.byteLength;
      if (count > maxBody) {
        await stream.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    stream.releaseLock();
  }
  return new Response(Buffer.concat(chunks), {
    headers: { 'content-type': request.headers.get('content-type') || '' },
  })
    .formData()
    .catch(() => null);
}
export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await getSession())) return failure(403, '请从已登录的创作间上传。');
  const limit = mediaUploadLimitMb(),
    maxFile = limit * 1024 * 1024,
    maxBody = maxFile + 32768;
  if (Number(request.headers.get('content-length')) > maxBody)
    return failure(413, `单张图片限 ${limit} MB。`);
  const form = await limitedForm(request, maxBody);
  if (!form) return failure(400, `无法读取图片，单张文件上限为 ${limit} MB。`);
  const file = form.get('file'),
    albumId = form.get('albumId');
  if (
    !(file instanceof File) ||
    file.size < 1 ||
    file.size > maxFile ||
    !Object.hasOwn(accepted, file.type)
  )
    return failure(400, `请选择 ${limit} MB 以内的 JPEG、PNG、WebP、AVIF 或 GIF 图片。`);
  if (
    albumId &&
    (typeof albumId !== 'string' ||
      !(await prisma.album.findUnique({ where: { id: albumId }, select: { id: true } })))
  )
    return failure(400, '该相册不存在，请刷新后重新选择。');
  let bytes: Buffer;
  try {
    const decoder = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 32000000,
      failOn: 'error',
    });
    const info = await decoder.metadata();
    if (info.format !== accepted[file.type]) return failure(400, '文件内容与图片类型不一致。');
    bytes = await decoder.rotate().webp({ quality: 88 }).toBuffer();
  } catch {
    return failure(400, '图片无法解码或尺寸过大，请更换文件。');
  }
  const imagebed = await prisma.imagebedSetting.findUnique({where:{id:'default'}});
  const name = randomUUID() + (imagebed?.enabled ? '.webp' : '.v2.webp'),
    filename = file.name.split(/[\\/]/).pop()?.slice(0, 160) || name;
  const register = (url: string) => prisma.$transaction(async (tx) => {
    await tx.media.create({ data: { filename, url, mimeType: 'image/webp', size: bytes.byteLength } });
    if (typeof albumId === 'string' && albumId) {
      const last = await tx.photo.aggregate({ where: { albumId }, _max: { order: true } });
      await tx.photo.create({ data: {
        albumId, imageUrl: url, title: filename.replace(/\.[^.]+$/, ''), order: (last._max.order ?? -1) + 1,
      } });
    }
  });
  let url;
  try {
    if (imagebed?.enabled) url = await uploadImagebed(imagebed.encryptedToken, bytes, name, register);
    else {
      const storage = mediaStore();
      const thumbnail = await sharp(bytes).resize({width:480,height:480,fit:'inside',withoutEnlargement:true}).webp({quality:76}).toBuffer();
      url = await storeAndRegister(storage, name, bytes, async (url) => {
        await storeAndRegister(storage, name.replace(/\.webp$/,'.thumb.webp'), thumbnail, () => register(url));
      });
    }
  } catch (error) {
    if (error instanceof MediaStorageError) return failure(503, error.message);
    throw error;
  }
  revalidatePath('/admin/media');
  if (albumId) {
    revalidatePath('/admin/photowall');
    revalidatePath('/photowall');
    revalidatePath('/');
    revalidatePath('/api/public-data');
  }
  return Response.json({ url, filename }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
}
