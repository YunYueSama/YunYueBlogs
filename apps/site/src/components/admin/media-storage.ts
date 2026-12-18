import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { isAbsolute, join } from 'node:path';
import { AwsClient } from 'aws4fetch';
import {
  BlobError,
  BlobRequestAbortedError,
  BlobServiceNotAvailable,
  BlobUnknownError,
  del,
  put,
} from '@vercel/blob';

export class MediaStorageError extends Error {}
class UnconfirmedWrite extends MediaStorageError {}
type MediaStore = {
  put: (name: string, bytes: Buffer) => Promise<string>;
  remove: (name: string) => Promise<void>;
};

export function mediaUploadLimitMb() {
  return process.env.VERCEL === '1' ? 4 : 10;
}

// Vercel Functions can only write ephemeral /tmp. A successful upload must outlive its process.
export function mediaDirectory() {
  if (process.env.VERCEL === '1') return null;
  const override = process.env.UPLOADS_DIRECTORY?.trim();
  if (override && !isAbsolute(override))
    throw new MediaStorageError('素材目录必须配置为持久卷的绝对路径。');
  return override || join(process.cwd(), 'public', 'uploads');
}

export function mediaStore(request: typeof fetch = fetch): MediaStore & { label: string } {
  const {
    R2_ACCOUNT_ID: account,
    R2_BUCKET_NAME: bucket,
    R2_ACCESS_KEY_ID: accessKeyId,
    R2_SECRET_ACCESS_KEY: secretAccessKey,
    MEDIA_PUBLIC_BASE_URL: base,
  } = process.env;
  if ([account, bucket, accessKeyId, secretAccessKey, base].some(Boolean)) {
    if (
      !account ||
      !/^[a-f0-9]{32}$/i.test(account) ||
      !bucket ||
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket) ||
      !accessKeyId ||
      !secretAccessKey ||
      !base
    )
      throw new MediaStorageError('对象存储配置不完整，请检查 R2 绑定与公开媒体域名。');
    let cdn: URL;
    try {
      cdn = new URL(base);
    } catch {
      throw new MediaStorageError('请配置有效的公开媒体域名。');
    }
    if (
      cdn.protocol !== 'https:' ||
      cdn.username ||
      cdn.password ||
      cdn.search ||
      cdn.hash ||
      cdn.pathname !== '/'
    )
      throw new MediaStorageError('公开媒体地址须为 HTTPS 域名根地址。');
    const signer = new AwsClient({ accessKeyId, secretAccessKey, region: 'auto', service: 's3' });
    const transfer = async (method: 'PUT' | 'DELETE', name: string, bytes?: Buffer) => {
      const endpoint = new URL(
        '/' + bucket + '/uploads/' + name,
        'https://' + account + '.r2.cloudflarestorage.com',
      );
      const headers: Record<string, string> = {
        'X-Amz-Content-Sha256': createHash('sha256')
          .update(bytes ?? '')
          .digest('hex'),
      };
      if (method === 'PUT') {
        headers['Content-Type'] = 'image/webp';
        headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      }
      const signed = await signer.sign(endpoint, {
        method,
        headers,
        body: bytes ? new Uint8Array(bytes) : undefined,
      });
      let response;
      try {
        response = await request(signed, { redirect: 'error', signal: AbortSignal.timeout(15000) });
      } catch {
        if (method === 'PUT') throw new UnconfirmedWrite('对象存储未确认上传，请稍后重试。');
        throw new MediaStorageError('对象存储暂时无法连接，请稍后重试。');
      }
      if (method === 'PUT' && response.status >= 500)
        throw new UnconfirmedWrite('对象存储未确认上传，请稍后重试。');
      if (!response.ok && !(method === 'DELETE' && response.status === 404))
        throw new MediaStorageError('对象存储操作未完成，请检查存储桶权限与连接。');
    };
    return {
      label: 'Cloudflare R2',
      async put(name, bytes) {
        await transfer('PUT', name, bytes);
        return new URL('/uploads/' + name, cdn).href;
      },
      remove: (name) => transfer('DELETE', name),
    };
  }
  if (process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID) {
    return {
      label: 'Vercel Blob',
      async put(name, bytes) {
        try {
          const blob = await put('uploads/' + name, bytes, {
            access: 'public',
            contentType: 'image/webp',
            addRandomSuffix: false,
            // The server allocates a fresh UUID; retries write identical bytes to the same key.
            allowOverwrite: true,
            cacheControlMaxAge: 31536000,
            abortSignal: AbortSignal.timeout(15000),
          });
          return blob.url;
        } catch (error) {
          if (
            error instanceof BlobError &&
            !(error instanceof BlobUnknownError) &&
            !(error instanceof BlobServiceNotAvailable) &&
            !(error instanceof BlobRequestAbortedError)
          ) {
            throw new MediaStorageError('图片存储未接受上传，请检查 Blob 权限和剩余额度。');
          }
          throw new UnconfirmedWrite('图片存储未确认上传，请稍后重试。');
        }
      },
      remove: (name) => del('uploads/' + name, { abortSignal: AbortSignal.timeout(15000) }),
    };
  }
  const dir = mediaDirectory();
  if (!dir)
    throw new MediaStorageError('当前部署未连接持久图片存储。请连接 Vercel Blob 或 R2，或引用已上传的公开图片。');
  return {
    label: '本机目录',
    async put(name, bytes) {
      try {
        await mkdir(dir, { recursive: true });
        await writeFile(join(dir, name), bytes, { flag: 'wx' });
        return '/uploads/' + name;
      } catch (error) {
        if (['EACCES', 'EPERM', 'EROFS', 'ENOSPC'].includes((error as NodeJS.ErrnoException).code || ''))
          throw new MediaStorageError('素材目录无法写入，请检查挂载、权限与剩余空间。');
        throw error;
      }
    },
    remove: (name) => unlink(join(dir, name)),
  };
}

export async function storeAndRegister(
  store: MediaStore,
  name: string,
  bytes: Buffer,
  register: (url: string) => Promise<void>,
) {
  let url: string;
  try {
    url = await store.put(name, bytes);
  } catch (error) {
    // A lost response can follow a committed write. The UUID belongs only to this upload.
    if (error instanceof UnconfirmedWrite) {
      try {
        await store.remove(name);
      } catch {
        throw new MediaStorageError('上传结果未知，请让站长核查存储对象 uploads/' + name + ' 后重试。');
      }
    }
    throw error;
  }
  try {
    await register(url);
  } catch (error) {
    try {
      await store.remove(name);
    } catch {
      throw new MediaStorageError(
        '素材登记和回收未完成，请让站长核查存储对象 uploads/' + name + ' 后再试。',
      );
    }
    if (error instanceof MediaStorageError) throw error;
    throw new MediaStorageError('素材登记未完成，已回收上传文件，请刷新后重试。');
  }
  return url;
}
