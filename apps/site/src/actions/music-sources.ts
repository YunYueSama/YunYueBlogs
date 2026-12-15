'use server';
import { createHash } from 'node:crypto';
import { revalidatePath, revalidateTag } from 'next/cache';
import { prisma } from '@/lib/prisma';
import { requireAdmin } from '@/lib/auth';
import { sourceHosts } from '@/lib/music-sources/network';
import { SourceVersionError } from '@/lib/music-sources/libraries';
import { FormError, knownError, field, type ActionState } from '@/components/admin/fields';

function hostsFrom(form: FormData) {
  try {
    return sourceHosts(field(form, 'hosts', 4096)).join(',');
  } catch {
    throw new FormError('域名请逐行填写，最多 16 个，无需协议、端口或路径。');
  }
}
export async function importMusicSource(_: ActionState, form: FormData) {
  await requireAdmin();
  try {
    const file = form.get('file');
    if (!(file instanceof File) || !/\.js$/i.test(file.name) || !file.size || file.size > 512 * 1024)
      throw new FormError('请选择 512 KiB 以内的洛雪 .js 音源文件。');
    const hosts = hostsFrom(form);
    const code = await file.text();
    const { runLx } = await import('@/lib/music-sources/runtime');
    const info = await runLx(code).catch(() => {
      throw new FormError('文件初始化失败，或未声明五个可用曲库中任一曲库的 320k 播放接口。');
    });
    const id = createHash('sha256').update(code).digest('hex');
    const name = file.name.slice(0, -3).slice(0, 160);
    await prisma.musicSourceFile
      .create({ data: { id, name, platforms: info.platforms.join(','), hosts, code } })
      .catch((error) => {
        if (error.code === 'P2002') throw new FormError('同一文件已导入，可在原记录修改域名或试播。');
        throw error;
      });
    revalidatePath('/admin/music');
    return { ok: true, message: '已导入。可先试播，再到音源管理选择并保存。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function saveSourceHosts(_: ActionState, form: FormData) {
  await requireAdmin();
  try {
    await prisma.musicSourceFile.update({
      where: { id: field(form, 'id', 64, true) },
      data: { hosts: hostsFrom(form) },
    });
    revalidatePath('/admin/music');
    revalidateTag('music-source-policy');
    return { ok: true, message: '域名已保存，新取址使用此列表。' };
  } catch (error) {
    return { ok: false, message: knownError(error) };
  }
}
export async function removeMusicSource(_: ActionState, form: FormData) {
  await requireAdmin();
  const deleted = await prisma.musicSourceFile
    .deleteMany({ where: { id: field(form, 'id', 64, true), settings: { none: {} } } })
    .catch((error) => {
      if (error.code === 'P2003') return { count: 0 };
      throw error;
    });
  revalidatePath('/admin/music');
  return deleted.count
    ? { ok: true, message: '音源文件已移除。' }
    : { ok: false, message: '请先切换使用中的音源，或刷新确认文件是否已移除。' };
}
export async function tryMusicSource(_: { message: string; url: string; quality?: string }, form: FormData) {
  await requireAdmin();
  const [file, track] = await Promise.all([
    prisma.musicSourceFile.findUnique({ where: { id: field(form, 'id', 64, true) } }),
    prisma.track.findFirst({
      where: { id: field(form, 'track', 150, true), active: true },
    }),
  ]);
  if (!file || !track) return { message: '所选音源或曲目已移除，请刷新重选。', url: '' };
  try {
    const { filePlayback } = await import('@/lib/music-sources/file-playback');
    const start = performance.now();
    const playback = await filePlayback(file, track, true);
    return {
      message: `《${track.title}》完整 ${playback.quality} 核验通过，取址 ${((performance.now() - start) / 1000).toFixed(2)} 秒。`,
      url: playback.url,
      quality: playback.quality,
    };
  } catch (error) {
    if (error instanceof SourceVersionError) return { message: error.message, url: '' };
    const host = error instanceof Error && /^unlisted ([a-z0-9.-]{1,253})$/.exec(error.message)?.[1];
    return {
      message: host
        ? '试播取址失败。脚本还请求了 ' + host + '，请核对它是否属于音源服务。'
        : '试播取址失败。请核对允许的接口域名、脚本支持的曲库及这首歌的完整音频。',
      url: '',
    };
  }
}

export async function switchPreferredFile(id: string, on: boolean, _prior: ActionState) {
  await requireAdmin();
  const result = await prisma.siteSetting.updateMany({
    where: { id: 'default', ...(on ? {} : { musicScriptId: id }) },
    data: { musicProvider: on ? 'file' : 'deployment', musicScriptId: on ? id : null },
  });
  if (!result.count) return { ok: false, message: '策略已更新，请刷新后再试。' };
  revalidateTag('music-source-policy');
  revalidatePath('/admin/music');
  revalidatePath('/api/music/[id]', 'page');
  revalidatePath('/(public)', 'layout');
  return { ok: true, message: on ? '已设为站点首选音源。' : '已恢复部署策略。' };
}

export async function refreshMusicMembership(_: ActionState) {
  await requireAdmin();
  const { ensureKugouMembership, hasSvip, membershipMessage } = await import(
    '@/lib/music-sources/kugou-membership'
  );
  try {
    const result = await ensureKugouMembership(true);
    revalidatePath('/admin/music');
    return { ok: hasSvip(result) && result.row?.rewardType === 'svip', message: membershipMessage(result) };
  } catch {
    return { ok: false, message: '核实未完成，请稍后刷新重试。已提交但未确认的领取不会重复发送。' };
  }
}
