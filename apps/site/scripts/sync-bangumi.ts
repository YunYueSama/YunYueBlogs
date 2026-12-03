import { prisma } from '../src/lib/prisma';
import { syncBangumi } from '../src/components/admin/sync-bangumi';

async function main() {
  const settings = await prisma.siteSetting.findUnique({
    where: { id: 'default' },
    select: { bangumiUsername: true },
  });
  if (!settings?.bangumiUsername) throw new Error('请先在创作间填写 Bangumi 用户名并完成首次同步。');
  const result = await syncBangumi(settings.bangumiUsername);
  console.log(result.message);
  if (!result.ok) process.exitCode = 1;
}
main()
  .catch((error) => {
    console.error(error instanceof Error ? error.message : '同步失败');
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
