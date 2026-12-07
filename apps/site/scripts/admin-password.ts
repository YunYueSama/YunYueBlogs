import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { mkdir, writeFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { hash } from 'bcryptjs';
import { prisma } from '../src/lib/prisma';
import { newCredentialsSchema } from '../src/lib/validations';

async function main() {
  const initial = process.argv.includes('--initial');
  const existing = await prisma.user.findFirst({ select: { id: true, username: true } });
  if (initial && existing) return;
  const account =
    process.env.ADMIN_USERNAME ||
    existing?.username || 'yunyue';
  const sharedDefault = initial && !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || (sharedDefault ? '123456' : randomBytes(24).toString('base64url'));
  const username = newCredentialsSchema.shape.username.parse(account);
  if (!sharedDefault) newCredentialsSchema.shape.password.parse(password);
  const setupCode = sharedDefault ? randomBytes(18).toString('base64url') : null;
  const directory = path.resolve('prisma/data');
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, `initial-login-${randomBytes(6).toString('hex')}.tmp`);
  if (!process.env.ADMIN_PASSWORD)
    await writeFile(temporary, `账号 ${username}\n密码 ${password}\n` + (setupCode ? `首次设置码 ${setupCode}\n` : ''), { mode: 0o600, flag: 'wx' });
  const data = { username, passwordHash: await hash(password, 12), mustChangePassword: initial,
    setupCodeHash: setupCode ? await hash(setupCode, 12) : null };
  // A second installer must never replace an account that has already been claimed.
  const admin = initial
    ? await prisma.user.create({ data: { ...data, nickname: '云月' } })
    : await prisma.user.upsert({ where: { username }, create: { ...data, nickname: '云月' },
        update: { ...data, sessionVersion: { increment: 1 } } });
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
