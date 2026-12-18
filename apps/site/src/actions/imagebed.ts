'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { imagebedOrigin, encryptToken } from '@/lib/imagebed';
import { field, integer, FormError, knownError, type ActionState } from '@/components/admin/fields';
import { MediaStorageError } from '@/components/admin/media-storage';

export async function checkImagebed() {
  await requireAdmin();
  const response = await fetch(imagebedOrigin, {
    method: 'HEAD',
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  return response?.ok ? '图床可连接。上传权限在实际上传时验证。' : '暂时无法连接图床，请稍后再试。';
}

export async function saveImagebed(_: ActionState, form: FormData): Promise<ActionState> {
  await requireAdmin();
  try {
    const name = field(form, 'name', 60, true);
    const revision = integer(form, 'revision');
    const token = field(form, 'token', 4096);
    const enabled = form.has('enabled'),
      clear = form.has('clear');
    if (clear && (token || enabled)) throw new FormError('请停用图床并留空新 Token，再清除凭据。');
    const saved = await prisma.imagebedSetting.findUnique({ where: { id: 'default' } });
    const conflict = '设置已在其他窗口更新。请刷新后再修改。';
    if ((saved?.revision ?? 0) !== revision) throw new FormError(conflict);
    const encryptedToken = clear ? null : token ? encryptToken(token) : saved?.encryptedToken;
    if (enabled && !encryptedToken) throw new FormError('启用图床前请填写上传 Token。');
    const data = { name, enabled, encryptedToken, revision: revision + 1 };
    if (saved) {
      const result = await prisma.imagebedSetting.updateMany({ where: { id: 'default', revision }, data });
      if (!result.count) throw new FormError(conflict);
    } else {
      await prisma.imagebedSetting.create({ data }).catch((error) => {
        if (error.code === 'P2002') throw new FormError(conflict);
        throw error;
      });
    }
    for (const route of ['/admin/imagebed', '/admin/media', '/admin/photowall']) revalidatePath(route);
    return { ok: true, message: enabled ? '已保存，新图片将上传到图床。' : '已保存，新图片使用默认存储。' };
  } catch (error) {
    return { ok: false, message: error instanceof MediaStorageError ? error.message : knownError(error) };
  }
}
