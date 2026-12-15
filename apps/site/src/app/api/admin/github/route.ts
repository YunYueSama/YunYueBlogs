import { sameOrigin } from '@/components/admin/request-origin';
import { getSession } from '@/lib/auth';
import { readGithubProject } from '@/lib/github-project';

export async function POST(request: Request) {
  if (!sameOrigin(request) || !(await getSession()))
    return Response.json({ error: '请重新登录创作间。' }, { status: 403 });
  const body = await request.json().catch(() => null);
  const result = await readGithubProject(body?.repoUrl);
  return Response.json(result, {
    status: 'error' in result ? result.status : 200,
    headers: { 'Cache-Control': 'no-store' },
  });
}
