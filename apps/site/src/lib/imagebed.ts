import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';
import { MediaStorageError } from '../components/admin/media-storage';

// Only the original trusted upload service can receive the site owner's bearer token.
export const imagebedOrigin = 'https://tu.yunyuesama.cn';

function imagebedKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new MediaStorageError('请先配置会话密钥。');
  return Buffer.from(hkdfSync('sha256', secret, imagebedOrigin, 'studio/imagebed/token', 32));
}

export function encryptToken(value: string) {
  if (!/^[\x21-\x7e]{1,4096}$/.test(value)) throw new MediaStorageError('请填写不含空格和换行的图床 Token。');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', imagebedKey(), iv);
  const body = Buffer.concat([cipher.update(value), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

function decryptToken(value: string | null) {
  try {
    const bytes = Buffer.from(value || '', 'base64');
    const cipher = createDecipheriv('aes-256-gcm', imagebedKey(), bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString();
  } catch {
    throw new MediaStorageError('图床凭据无法读取，请到图床设置重新填写 Token。');
  }
}

async function publicAddress(response: Response) {
  const reader = response.body!.getReader();
  const chunks = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > 20000) {
      await reader.cancel();
      throw Error();
    }
    chunks.push(value);
  }
  const payload = JSON.parse(Buffer.concat(chunks).toString());
  const item = Array.isArray(payload) ? payload[0] : payload;
  const path = item?.src || item?.url || item?.publicUrl;
  if (!path || typeof path !== 'string') throw Error();
  const url = new URL(path, imagebedOrigin);
  if (
    url.origin !== imagebedOrigin ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname === '/' ||
    url.pathname === '/upload'
  )
    throw Error();
  return url.href;
}

export async function uploadImagebed(
  encryptedToken: string | null,
  bytes: Buffer,
  name: string,
  register: (url: string) => Promise<void>,
  request: typeof fetch = fetch,
) {
  if (bytes.byteLength > 5000000)
    throw new MediaStorageError('转换后的图片超过图床 5 MB 限制，请缩小后再上传。');
  const token = decryptToken(encryptedToken);
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(bytes)], { type: 'image/webp' }), name);
  const response = await request(imagebedOrigin + '/upload?uploadNameType=origin', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + token },
    body,
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  }).catch(() => null);
  if (!response?.ok) {
    await response?.body?.cancel();
    throw new MediaStorageError(
      response?.status === 401 || response?.status === 403
        ? '图床拒绝了上传，请在图床设置更新 Token。'
        : '图床未确认上传，请先在图床核对文件，避免重复上传。',
    );
  }
  const url = await publicAddress(response).catch(() => {
    throw new MediaStorageError('未收到有效的图床图片地址，请先在图床核对文件。');
  });
  // This API has no rollback operation. Never report a remote file as removed.
  try {
    await register(url);
  } catch {
    throw new MediaStorageError('图床已接收文件，但素材登记未确认。请先核对素材库与图床。');
  }
  return url;
}
