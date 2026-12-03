import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { hash } from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { newCredentialsSchema } from '../src/lib/validations';

async function main() {
  const account =
    process.env.ADMIN_USERNAME ||
    (await prisma.user.findFirst({ select: { username: true } }))?.username ||
    'admin';
  const password = process.env.ADMIN_PASSWORD || randomBytes(24).toString('base64url');
  const fields = newCredentialsSchema.parse({ username: account, password });
  const directory = path.resolve('prisma/data');
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, `initial-login-${randomBytes(6).toString('hex')}.tmp`);
  if (!process.env.ADMIN_PASSWORD)
    await writeFile(temporary, `账号 ${account}\n密码 ${password}\n`, { mode: 0o600, flag: 'wx' });
  const digest = await hash(fields.password, 12);
  const admin = await prisma.user.upsert({
    where: { username: account },
    create: { username: account, passwordHash: digest, nickname: '云月' },
    update: { passwordHash: digest, sessionVersion: { increment: 1 } },
  });
  await prisma.loginAttempt.deleteMany({ where: { scope: admin.id } });
  if (!process.env.ADMIN_PASSWORD) await rename(temporary, path.join(directory, 'initial-login.txt'));
  else if (!process.argv.includes('--initial'))
    await rm(path.join(directory, 'initial-login.txt'), { force: true });
  console.log(
    process.env.ADMIN_PASSWORD
      ? '已设置指定的站长密码。'
      : '本机登录信息已写入 prisma/data/initial-login.txt。',
  );
}
main()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
