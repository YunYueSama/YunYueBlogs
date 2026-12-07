import { authenticate, createSession } from '@/lib/auth';
import { sameOrigin } from '@/components/admin/request-origin';

export async function POST(request: Request) {
  if (!sameOrigin(request)) return Response.json({ error: '请从本站登录。' }, { status: 403 });
  const html = request.headers.get('accept')?.includes('text/html');
  const reply = (status: number, error?: string, mustChangePassword = false) => {
    const headers = { 'Cache-Control': 'no-store' };
    if (html) {
      const location = error ? '/admin/login?error=credentials' : mustChangePassword ? '/admin/account' : '/admin';
      return new Response(null, { status: 303, headers: { ...headers, Location: location } });
    }
    return Response.json(error ? { error } : { ok: true, ...(mustChangePassword && { mustChangePassword }) }, { status, headers });
  };
  const form = await request.formData().catch(() => null),
    username = form?.get('username'),
    password = form?.get('password');
  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    username.length > 120 ||
    password.length > 1024
  )
    return reply(400, '请填写有效账号与密码。');
  const user = await authenticate(username.trim(), password);
  if (!user) return reply(401, '账号或密码有误，请重新填写。');
  await createSession(user.id, user.version);
  return reply(200, undefined, user.mustChangePassword);
}
