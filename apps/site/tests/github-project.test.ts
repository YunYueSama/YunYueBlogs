import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readGithubProject } from '../src/lib/github-project';

const url = 'https://github.com/example/fish';

test('公开仓库按标签或主要语言填写技术栈，复制链接的附加信息不发送给 GitHub', async () => {
  const repo = { name: 'fish', private: false, description: null, language: 'JavaScript' };
  const data = await readGithubProject(url + '.git/?tab=readme#demo', async input => {
    assert.equal(input, 'https://api.github.com/repos/example/fish');
    return Response.json({ ...repo, topics: ['electron', 'desktop'] });
  });
  assert.deepEqual(data, { name: 'fish', description: '', techStack: 'electron，desktop', source: 'api' });
  const plain = await readGithubProject(url, async () => Response.json(repo));
  assert.equal('techStack' in plain && plain.techStack, 'JavaScript');
});

test('GitHub 匿名额度耗尽时仅使用该仓库的预览，不猜测技术栈', async () => {
  const lookup = (name: string) => readGithubProject(url, async input => {
    if (input === 'https://api.github.com/repos/example/fish')
      return new Response(null, { status: 403, headers: { 'x-ratelimit-remaining': '0' } });
    assert.equal(input, url);
    return new Response(`<head>
      <meta property="og:title" content="GitHub - Example/${name}: 鱼 &amp; 月亮" />
      <meta name="octolytics-dimension-repository_nwo" content="Example/${name}" />
    </head>`, { status: 206 });
  });
  assert.deepEqual(await lookup('fish'), {
    name: 'fish', description: '鱼 & 月亮', techStack: '', source: 'page',
  });
  const wrong = await lookup('other');
  assert.equal('status' in wrong && wrong.status, 429);
});

test('只接受 GitHub 仓库根地址，未公开的仓库不能导入', async () => {
  let calls = 0;
  const absent = async () => {
    calls++;
    return new Response(null, { status: 404 });
  };
  for (const input of ['https://github.com.example.org/u/r', 'https://github.com/a/..', url + '/issues']) {
    const result = await readGithubProject(input, absent);
    assert.equal('status' in result && result.status, 400);
  }
  assert.equal(calls, 0);
  const result = await readGithubProject(url, absent);
  assert.equal('status' in result && result.status, 404);
  assert.equal(calls, 1);
});
