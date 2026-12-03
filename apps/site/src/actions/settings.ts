'use server';
import { revalidatePath } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { address, field, knownError, FormError, type ActionState } from '@/components/admin/fields';

export async function saveSite(_old: ActionState, form: FormData) {
  const user = await requireAdmin();
  try {
    const theme = field(form, 'defaultTheme');
    if (!['aoko', 'alice', 'soujuurou'].includes(theme)) throw new FormError('请选择现有角色主题。');
    const quotes = field(form, 'quotes', 12000)
      .split(/\r?\n/)
      .map((x) => x.trim())
      .filter(Boolean);
    const data = {
      siteName: field(form, 'siteName', 160, true),
      subtitle: field(form, 'subtitle', 600),
      desktopHeroImg: address(field(form, 'desktopHeroImg', 2000, true)),
      mobileHeroImg: address(field(form, 'mobileHeroImg', 2000, true)),
      defaultTheme: theme,
      quotesJson: JSON.stringify(quotes),
      icpBeian: field(form, 'icpBeian', 150),
      aboutContent: field(form, 'aboutContent', 90000),
    };
    await prisma.$transaction([
      prisma.siteSetting.update({ where: { id: 'default' }, data }),
      prisma.user.update({
        where: { id: user.id },
        data: {
          nickname: field(form, 'nickname', 100, true),
          bio: field(form, 'bio', 2200),
          avatar: address(field(form, 'avatar', 2000)),
        },
      }),
    ]);
    revalidatePath('/(public)', 'layout');
    revalidatePath('/rss.xml');
    revalidatePath('/api/public-data');
    revalidatePath('/admin/settings');
    return { ok: true, message: '已保存，公开站使用新的设置。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function saveMusicSettings(_old: ActionState, form: FormData) {
  await requireAdmin();
  try {
    const musicQuality = field(form, 'musicQuality'),
      musicSourceUrl = address(field(form, 'musicSourceUrl', 2000), { external: true });
    if (!['standard', 'high', 'lossless'].includes(musicQuality)) throw new FormError('音质选项无效。');
    await prisma.siteSetting.update({
      where: { id: 'default' },
      data: { musicQuality, musicSourceUrl },
    });
    revalidatePath('/(public)', 'layout');
    revalidatePath('/api/public-data');
    revalidatePath('/admin/music');
    return { ok: true, message: '已更新音乐服务与音质偏好。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function verifyPublication() {
  await requireAdmin();
  revalidatePath('/');
  const recent = await prisma.post.findFirst({
    where: { published: true },
    orderBy: [{ publishedAt: 'desc' }, { id: 'asc' }],
    select: { title: true, slug: true },
  });
  if (recent) revalidatePath('/posts/' + encodeURIComponent(recent.slug));
  return { title: recent?.title, slug: recent?.slug };
}
