import { compare, hash } from 'bcryptjs';
import { Prisma } from '@prisma/client';
import { sameOrigin } from '@/components/admin/request-origin';
import { authenticate, createSession, deleteSession, getLoginSession } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { credentialsSchema, newCredentialsSchema } from '@/lib/validations';

function back(location: string) {
  return new Response(null, { status: 303, headers: { Location: location, 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 });
  const session = await getLoginSession();
  if (!session) return back('/admin/login');
  const form = await request.formData().catch(() => null);
  const first = session.mustChangePassword;
  const name = credentialsSchema.shape.username.safeParse(first ? session.username : form?.get('username'));
  const current = form?.get('currentPassword');
  const password = form?.get('newPassword');
  if (!name.success || typeof password !== 'string')
    return back('/admin/account?error=fields');
  if (first || password) {
    if (!newCredentialsSchema.shape.password.safeParse(password).success)
      return back('/admin/account?error=strength');
    if (password !== form?.get('confirmPassword')) return back('/admin/account?error=confirm');
    if (password === current) return back('/admin/account?error=same');
  } else if (name.data === session.username) return back('/admin/account?error=unchanged');

  const where = { id: session.id, sessionVersion: session.sessionVersion };
  if (first) {
    const record = await prisma.user.findFirst({ where, select: { passwordHash: true } });
    if (!record) return back('/admin/login');
    if (await compare(password, record.passwordHash)) return back('/admin/account?error=same');
  } else {
    if (typeof current !== 'string') return back('/admin/account?error=current');
    const verified = await authenticate(session.username, current);
    if (!verified || verified.id !== session.id || verified.version !== session.sessionVersion)
      return back('/admin/account?error=current');
  }
  try {
    const result = await prisma.user.updateMany({ where, data: {
      username: name.data, ...(password && { passwordHash: await hash(password, 12) }),
      mustChangePassword: false, setupCodeHash: null, sessionVersion: { increment: 1 },
    } });
    if (!result.count) return back('/admin/login');
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
      return back('/admin/account?error=taken');
    throw error;
  }
  if (first) {
    await createSession(session.id, session.sessionVersion + 1);
    return back('/admin');
  }
  await deleteSession();
  return back('/admin/login?updated=1');
}
