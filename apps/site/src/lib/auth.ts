import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { compare } from 'bcryptjs';
import { cache } from 'react';
import { prisma } from './prisma';
import { cookieName, maxAge, readSessionToken, signSession } from './session';
import { credentialsSchema } from './validations';

const publicUser = { id: true, username: true, nickname: true, avatar: true, bio: true } as const;
const loginWindow = 15 * 60_000;
const dummyHash = '$2b$12$HeH52lwUZiAq6wz4NjG/1e16ElvSYAiy2frvl5o7.b9tvzXWe8mAK';

export async function authenticate(username: string, password: string) {
  const input = credentialsSchema.safeParse({ username, password });
  if (!input.success) return null;
  const user = await prisma.user.findUnique({ where: { username: input.data.username } });
  const scope = user?.id ?? 'unregistered';
  const now = new Date();
  const allowed = await prisma.$transaction(async (tx) => {
    await tx.loginAttempt.upsert({ where: { scope }, update: {}, create: { scope, windowStart: now } });
    await tx.loginAttempt.updateMany({
      where: { scope, windowStart: { lte: new Date(+now - loginWindow) } },
      data: { windowStart: now, attempts: 0 },
    });
    return tx.loginAttempt.updateMany({
      where: { scope, attempts: { lt: 12 } },
      data: { attempts: { increment: 1 } },
    });
  });
  if (
    allowed.count !== 1 ||
    !(await compare(input.data.password, user?.passwordHash ?? dummyHash)) ||
    !user
  )
    return null;
  await prisma.loginAttempt.deleteMany({ where: { scope } });
  return { id: user.id, version: user.sessionVersion, mustChangePassword: user.mustChangePassword };
}

export async function createSession(userId: string, version: number) {
  const jar = await cookies();
  const origin = (await headers()).get('origin');
  const isLocalHttp =
    origin != null && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(origin);
  jar.set(cookieName, await signSession(userId, version), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production' && !isLocalHttp,
    path: '/',
    maxAge,
  });
}
export async function deleteSession() {
  (await cookies()).delete(cookieName);
}
export const getLoginSession = cache(async () => {
  const token = await readSessionToken((await cookies()).get(cookieName)?.value);
  if (!token) return null;
  return prisma.user.findFirst({
    where: { id: token.id, sessionVersion: token.version },
    select: { ...publicUser, sessionVersion: true, mustChangePassword: true },
  });
});
// Uploads, preview and other privileged APIs use only a fully activated session.
export async function getSession() {
  const user = await getLoginSession();
  return user?.mustChangePassword ? null : user;
}
export async function requireAdmin() {
  const admin = await getLoginSession();
  if (!admin) redirect('/admin/login');
  if (admin.mustChangePassword) redirect('/admin/account');
  return admin;
}
