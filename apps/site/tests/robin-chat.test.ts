import assert from 'node:assert/strict';
import test from 'node:test';
import { POST } from '../src/app/api/chat/route';
import { prisma } from '../src/lib/prisma';
import { readRobinText } from '../src/lib/robin-stream';

const encoder = new TextEncoder();
const sse = { 'content-type': 'text/event-stream; charset=utf-8' };
function chat(stream = true, message = '你是谁？') {
  return POST(new Request('https://example.org/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: stream ? 'text/event-stream' : 'application/json' },
    body: JSON.stringify({ message }),
  }));
}

test('Robin 聊天只传回答正文，中文分包时首段先于结束事件到达', async (t) => {
  const { findUnique } = prisma.siteSetting;
  Object.assign(prisma.siteSetting, { findUnique: async () => null });
  const previous = process.env;
  process.env = { ...previous };
  t.after(() => {
    process.env = previous;
    prisma.siteSetting.findUnique = findUnique;
  });
  process.env.ROBIN_AI_API_KEY = '';
  process.env.DEEPSEEK_API_KEY = '';
  process.env.ROBIN_CHAT_SERVICE_URL = 'https://chat.example.org/api/chat';
  let upstream!: ReadableStreamDefaultController<Uint8Array>;
  let request!: RequestInit;
  t.mock.method(globalThis, 'fetch', async (_url: URL, init: RequestInit) => {
    request = init;
    if (new Headers(init.headers).get('accept') === 'application/json')
      return Response.json({ data: { reply: '完整回复' } });
    return new Response(new ReadableStream({ start(c) { upstream = c; } }), { headers: sse });
  });

  const response = await chat();
  assert.match(response.headers.get('content-type')!, /text\/event-stream/);
  const output = readRobinText(response.body!);
  for (const byte of encoder.encode(': ping\r\n\r\ndata: {"type":"delta","text":"你好！"}\r\n\r\n'))
    upstream.enqueue(Uint8Array.of(byte));
  assert.equal((await output.next()).value, '你好！');
  upstream.enqueue(encoder.encode('data: {"type":"delta","text":"我是罗宾。"}\n\ndata: {"type":"done"}\n\n'));
  assert.equal((await output.next()).value, '我是罗宾。');
  assert.equal((await output.next()).done, true);
  assert.deepEqual(await (await chat(false)).json(), { reply: '完整回复', mode: 'chat' });
  const navigation = await (await chat(true, '文章归档在哪？')).json();
  assert.equal(navigation.link.url, '/archive');
  assert.deepEqual(await (await chat(false, '帮我读懂这篇文章')).json(), { reply: '完整回复', mode: 'chat' });

  const interrupted = await chat();
  upstream.enqueue(encoder.encode('data: {"type":"delta","text":"半句"}\n\n'));
  upstream.close();
  const unfinished = readRobinText(interrupted.body!);
  assert.equal((await unfinished.next()).value, '半句');
  await assert.rejects(unfinished.next(), /interrupted_reply/);

  const stopped = await chat();
  await stopped.body!.cancel();
  assert.equal(request.signal?.aborted, true);
  upstream.close();

  process.env.ROBIN_AI_API_KEY = 'test-only';
  const direct = await chat();
  assert.equal(JSON.parse(String(request.body)).stream, true);
  upstream.enqueue(encoder.encode([
    'data: {"choices":[{"delta":{"reasoning_content":"不要外传"}}]}',
    'data: {"choices":[{"delta":{"content":"你好"}}]}',
    'data: [DONE]', '',
  ].join('\n\n')));
  assert.equal(await direct.text(), 'data: {"type":"delta","text":"你好"}\n\ndata: {"type":"done"}\n\n');
});
