import { NextRequest, NextResponse } from 'next/server';
import { cookieName, readSessionToken } from './lib/session';

export async function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const authEntry = path === '/admin/login' || path === '/api/auth/login';
  const api = path.startsWith('/api/');
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.headers.get('origin');
    if (
      origin &&
      origin !== req.nextUrl.origin &&
      origin !== req.nextUrl.protocol + '//' + req.headers.get('host')
    )
      return NextResponse.json({ error: '提交来源与本站不一致' }, { status: 403 });
  }
  if (authEntry) return NextResponse.next();
  const token = await readSessionToken(req.cookies.get(cookieName)?.value);
  if (token) return NextResponse.next();
  if (api) return NextResponse.json({ error: '请先登录创作间' }, { status: 401 });
  const dest = new URL('/admin/login', req.url);
  return NextResponse.redirect(dest);
}
export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*', '/api/auth/:path*', '/api/upload/:path*'],
};
