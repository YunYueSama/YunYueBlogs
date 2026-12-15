import { decodeHTMLAttribute } from 'entities';
import { z } from 'zod';

const metadata = z.object({
  name: z.string().min(1),
  private: z.literal(false),
  description: z.string().nullable(),
  topics: z.array(z.string()).optional(),
  language: z.string().nullable(),
});
const headers = { 'User-Agent': 'YunYueBlog/2.0' };
const missing = { status: 404, error: '未找到公开仓库，请检查链接和仓库可见性。' };

// GitHub serves the repository's Open Graph preview in the document head.
// The languages panel is loaded separately, so the preview cannot supply a tech stack.
async function publicPreview(path: string, request: typeof fetch) {
  const response = await request('https://github.com/' + path, {
    headers: { ...headers, Range: 'bytes=0-65535' },
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(3500),
  });
  if (response.status === 404) return missing;
  if (!response.ok) return null;
  const head = (await response.text()).split('</head>', 1)[0];
  const repo = head.match(/<meta name="octolytics-dimension-repository_nwo" content="([^"]+)"/i)?.[1];
  const title = head.match(/<meta property="og:title" content="([^"]+)"/i)?.[1];
  if (repo?.toLowerCase() !== path.toLowerCase() || !title) return null;
  const prefix = 'GitHub - ' + repo;
  if (title !== prefix && !title.startsWith(prefix + ': ')) return null;
  return {
    name: repo.split('/')[1],
    description: decodeHTMLAttribute(title.slice(prefix.length + 2)),
    techStack: '',
    source: 'page' as const,
  };
}

export async function readGithubProject(url: unknown, request: typeof fetch = fetch) {
  const match = typeof url === 'string' && url.trim().match(
    /^https:\/\/github\.com\/([a-z\d-]{1,39})\/([\w.-]{1,104})\/?(?:[?#].*)?$/i,
  );
  const name = match && match[2].replace(/\.git$/i, '');
  if (!match || !name || name === '.' || name === '..' || name.length > 100)
    return { status: 400, error: '请填写公开仓库链接，格式为 https://github.com/用户名/仓库名。' };
  const path = match[1] + '/' + name;
  const response = await request('https://api.github.com/repos/' + path, {
    headers: { ...headers, Accept: 'application/vnd.github+json' },
    redirect: 'manual',
    signal: AbortSignal.timeout(4000),
    next: { revalidate: 900 },
  }).catch(() => null);
  if (response?.ok) {
    const result = metadata.safeParse(await response.json().catch(() => null));
    if (result.success) {
      const { name, description, topics, language } = result.data;
      return { name, description: description || '', techStack: topics?.join('，') || language || '', source: 'api' as const };
    }
  }
  if (response?.status === 404) return missing;
  if (response && response.status >= 300 && response.status < 400)
    return { status: 400, error: '仓库地址已变更，请填写最新的仓库链接。' };
  const limited = response?.status === 429 ||
    (response?.status === 403 && response.headers.get('x-ratelimit-remaining') === '0');
  if (response && !limited && response.status >= 400 && response.status < 500)
    return { status: 403, error: 'GitHub 拒绝了请求，请确认仓库已公开。' };
  const preview = await publicPreview(path, request).catch(() => null);
  if (preview) return preview;
  return limited
    ? { status: 429, error: 'GitHub 请求额度已用完，请稍后重试或手动填写。' }
    : { status: 502, error: '暂时无法连接 GitHub，请稍后重试或手动填写。' };
}
