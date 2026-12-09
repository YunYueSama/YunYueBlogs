'use server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { address, field, knownError, FormError, type ActionState } from '@/components/admin/fields';

export async function saveSite(_old: ActionState, form: FormData) {
  const user = await requireAdmin();
  try {
    if (form.get('section') === 'author') {
      const contactEmail = field(form, 'contactEmail', 254);
      if (contactEmail && !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(contactEmail)) throw new FormError('请填写有效的公开联系邮箱，或留空隐藏入口。');
      await prisma.$transaction([
        prisma.siteSetting.update({
          where: { id: 'default' },
          data: { aboutContent: field(form, 'aboutContent', 90000), githubUrl: address(field(form,'githubUrl',2000),{external:true}), contactEmail },
        }),
        prisma.user.update({
          where: { id: user.id },
          data: {
            nickname: field(form, 'nickname', 100, true),
            bio: field(form, 'bio', 2200),
            avatar: address(field(form, 'avatar', 2000)),
          },
        }),
      ]);
    } else {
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
      };
      await prisma.siteSetting.update({ where: { id: 'default' }, data });
    }
    if (form.get('section') === 'author') revalidatePath('/about');
    else revalidatePath('/(public)', 'layout');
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
    const choice = field(form, 'provider', 80);
    const scriptId = choice.startsWith('file:') ? choice.slice(5) : null;
    if (
      choice &&
      !(scriptId && /^[a-f0-9]{64}$/.test(scriptId)) &&
      !['deployment', 'xinghai', 'account', 'compat'].includes(choice)
    )
      throw new FormError('请选择现有音源。');
    if (choice === 'compat' && !musicSourceUrl) throw new FormError('请填写兼容音乐服务地址。');
    const accountFallback = form.get('accountFallback') === 'on' && (choice === 'xinghai' || !!scriptId);
    if ((choice === 'account' || accountFallback) && !process.env.KUGOU_MUSIC_COOKIE_JSON)
      throw new FormError('请先在服务端配置酷狗账号。');
    await prisma.siteSetting.update({
      where: { id: 'default' },
      data: {
        musicQuality,
        musicSourceUrl,
        ...(choice && {
          musicProvider: scriptId ? 'file' : choice,
          musicScriptId: scriptId,
          musicAccountFallback: accountFallback,
        }),
      },
    });
    revalidateTag('music-source-policy');
    revalidatePath('/api/music/[id]', 'page');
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

export async function checkFriend(id: string, _prior: ActionState) {
  await requireAdmin();
  const link = await prisma.friendLink.findUniqueOrThrow({ where: { id }, select: { url: true } });
  try {
    const { sourceRequest } = await import('@/lib/music-sources/network');
    const response = await sourceRequest(
      new URL(link.url),
      { method: 'HEAD' },
      AbortSignal.timeout(5500),
      0,
    );
    return {
      ok: response.ok,
      message:
        '站点响应 HTTP ' +
        response.status +
        (response.status >= 300 && response.status < 400 ? ' · 重定向' : ''),
    };
  } catch {
    return { ok: false, message: '未取得站点响应，可打开网址核对。' };
  }
}
