'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { syncBangumi } from '@/components/admin/sync-bangumi';
import { field, FormError, knownError, type ActionState } from '@/components/admin/fields';
export async function syncShelf(_old: ActionState, form: FormData) {
  await requireAdmin();
  try {
    const result = await syncBangumi(field(form, 'username', 80, true));
    revalidatePath('/bangumi');
    if (result.ok) revalidatePath('/api/public-data');
    revalidatePath('/admin/bangumi');
    revalidatePath('/admin');
    return result;
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function reviewShelf(_old: ActionState, form: FormData) {
  await requireAdmin();
  try {
    const id = field(form, 'id', 200, true),
      manualReview = form.get('manualReview') === 'on',
      score = Number(field(form, 'score'));
    if (!Number.isFinite(score) || score < 0 || score > 10) throw new FormError('评分需在 0 至 10 之间。');
    const attr = field(form, 'attr'),
      status = field(form, 'status');
    if (status && !['doing', 'wish', 'collect', 'dropped', 'on_hold'].includes(status))
      throw new FormError('请选择观看状态。');
    const comment = field(form, 'comment', 5000);
    const data =
      attr === 'status' && status
        ? { status, manualReview: true }
        : attr === 'score'
          ? { score, manualReview: true }
          : attr === 'comment'
            ? { comment, manualReview: true }
            : { ...(status ? { status } : {}), score, comment, manualReview };
    await prisma.bangumiItem.update({ where: { id }, data });
    revalidatePath('/admin/bangumi');
    revalidatePath('/bangumi');
    revalidatePath('/api/public-data');
    return {
      ok: true,
      message: manualReview ? '已保留本地评价。' : '已保存，下次同步将使用 Bangumi 评价。',
    };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
