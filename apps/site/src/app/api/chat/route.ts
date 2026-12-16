import { prisma } from '@/lib/prisma';
import { readRobinText } from '@/lib/robin-stream';
import { persona } from './persona';

type Turn = { role: 'user' | 'assistant'; content: string };
type Knowledge = { question: string; answer: string };
const visits = new Map<string, number[]>();
let active = 0;
const error = (text: string, status: number) => Response.json({ error: text }, { status });
const navigations = [
  { words: /歌单|播放|音乐|电台/, title: '私人电台', url: '/music' },
  { words: /文章|归档/, title: '文章归档', url: '/archive' },
  { words: /项目|作品/, title: '项目', url: '/projects' },
  { words: /相册|照片/, title: '相册', url: '/photowall' },
  { words: /收藏/, title: '阅读收藏', url: '/library' },
  { words: /书架|番剧|追番/, title: 'ACG 书架', url: '/bangumi' },
  { words: /手记|说说|生活/, title: '生活手记', url: '/journal' },
  { words: /站主|关于/, title: '关于云月', url: '/about' },
];
const matchingText = (s: string) => s.replace(/[\s\p{P}]/gu, '').toLowerCase();

function streamReply(body: ReadableStream<Uint8Array>, source: 'robin' | 'model', abort: AbortController) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (event: object) => controller.enqueue(encoder.encode('data: ' + JSON.stringify(event) + '\n\n'));
      try {
        for await (const text of readRobinText(body, source)) emit({ type: 'delta', text });
        emit({ type: 'done' });
      } catch {
        if (!abort.signal.aborted) emit({ type: 'error' });
      } finally {
        active--;
        if (!abort.signal.aborted) controller.close();
      }
    },
    cancel() { abort.abort(); },
  });
  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'private, no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}

function parseKnowledge(raw: string): Knowledge[] {
  try {
    const rows: unknown = JSON.parse(raw);
    return Array.isArray(rows)
      ? rows
          .filter((item) => item && typeof item.question === 'string' && typeof item.answer === 'string')
          .slice(0, 60)
      : [];
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.includes('application/json'))
    return error('请使用聊天输入框发送消息。', 415);
  const raw = await request.text();
  if (raw.length > 18000) return error('对话过长，请清空记录后再试。', 413);
  let input: { message?: unknown; history?: unknown; path?: unknown; spoilers?: unknown; tone?: unknown };
  try {
    input = JSON.parse(raw);
  } catch {
    return error('消息格式无效。', 400);
  }
  if (!input || typeof input.message !== 'string' || !input.message.trim() || input.message.length > 1000)
    return error('请发送 1 到 1000 字的消息。', 400);
  const prompt = input.message.trim();
  const tone=input.tone==='clear'?'clear':'lively';
  const history: Turn[] = Array.isArray(input.history)
    ? input.history
        .filter(
          (turn) =>
            turn &&
            (turn.role === 'user' || turn.role === 'assistant') &&
            typeof turn.content === 'string' &&
            turn.content.length <= 3000,
        )
        .slice(-8)
    : [];
  const settings = await prisma.siteSetting.findUnique({
    where: { id: 'default' },
    select: { robinKnowledgeJson: true },
  });
  const knowledge = parseKnowledge(settings?.robinKnowledgeJson || '[]');
  const normalized = matchingText(prompt);
  const match =
    normalized &&
    knowledge.find((entry) => {
      const q = matchingText(entry.question);
      return (
        q.length > 1 &&
        (q === normalized || normalized.includes(q) || (normalized.length >= 4 && q.includes(normalized)))
      );
    });
  if (match) return Response.json({ reply: match.answer, mode: 'knowledge' });
  const navigation = navigations.find((entry) => entry.words.test(prompt));
  const key = process.env.ROBIN_AI_API_KEY?.trim() || process.env.DEEPSEEK_API_KEY?.trim();
  const studioChat = process.env.ROBIN_CHAT_SERVICE_URL?.trim();
  const wantsLink = /^(带我去|打开|前往|去看看)|入口|导航|在哪|怎么去|怎么进/.test(normalized);
  const pageName = navigation && (normalized === navigation.title || normalized === normalized.match(navigation.words)?.[0]);
  if (navigation && ((!key && !studioChat) || wantsLink || pageName))
    return Response.json({
      reply: '你可以去「' + navigation.title + '」看看。',
      link: { title: navigation.title, url: navigation.url },
      mode: 'knowledge',
    });
  if (!key && !studioChat)
    return Response.json({
      reply: '这里可以查站内内容，也可以找我出五道小考题。自由聊天还未接入。',
      mode: 'knowledge',
    });
  const now = Date.now();
  for (const [address, times] of visits) if (times.at(-1)! < now - 60_000) visits.delete(address);
  const client =
    request.headers.get('x-real-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    'local';
  const recent = (visits.get(client) || []).filter((t) => t > now - 60_000);
  if (recent.length >= 6 || active >= 6 || (visits.size >= 1000 && !visits.has(client)))
    return error('罗宾正忙，请稍后再聊。', 429);
  visits.set(client, [...recent, now]);
  active++;
  const stream = request.headers.get('accept')?.includes('text/event-stream') === true;
  const abort = new AbortController();
  let streaming = false;
  function forward(body: ReadableStream<Uint8Array>, source: 'robin' | 'model') {
    const response = streamReply(body, source, abort);
    // A streaming request owns its concurrency slot until the upstream reader finishes.
    streaming = true;
    return response;
  }
  try {
    const path = typeof input.path === 'string' ? input.path : '/';
    const matchPost = /^\/posts\/([^/?#]{1,160})\/?$/.exec(path);
    const post = matchPost
      ? await prisma.post.findFirst({
          where: { slug: matchPost[1], published: true },
          select: { title: true, excerpt: true, content: true },
        })
      : null;
    // The original site's provider credential stays in its own Vercel project during migration.
    if (!key && studioChat) {
      const endpoint = new URL(studioChat);
      if (endpoint.protocol !== 'https:' || endpoint.origin === new URL(request.url).origin)
        return error('罗宾的聊天服务地址需要重新配置。', 503);
      const turns = history.filter((turn) => turn.content.trim());
      if (post)
        turns.unshift({
          role: 'user',
          content: '当前公开文章摘录：' + post.title + '\n' + post.content.slice(0, 2000),
        });
      // Keep the article context and the most recent turns within the older service's 12k contract.
      let chars = turns.reduce((count, turn) => count + turn.content.length, 0);
      while (chars > 12000) chars -= turns.splice(post ? 1 : 0, 1)[0].content.length;
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: stream ? 'text/event-stream' : 'application/json' },
        body: JSON.stringify({
          message: prompt,
          history: turns,
          path: post ? '/' : path,
          preferences: { spoilers: input.spoilers === true, tone },
        }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(32000)]),
      });
      if (!upstream.ok)
        return error('罗宾的聊天服务暂时没能回复，请稍后再试。', upstream.status === 429 ? 429 : 502);
      if (stream && upstream.body && upstream.headers.get('content-type')?.includes('text/event-stream'))
        return forward(upstream.body, 'robin');
      const reply = (await upstream.json())?.data?.reply;
      if (typeof reply !== 'string' || !reply.trim()) return error('没有收到完整回复，请重试。', 502);
      return Response.json({ reply: reply.trim().slice(0, 3000), mode: 'chat' });
    }
    const source = JSON.stringify({
      navigation: navigations.map((n) => [n.title, n.url]),
      notes: knowledge
        .map((k) => [k.question, k.answer])
        .join('\n')
        .slice(0, 4500),
      current: post ? [post.title, post.excerpt, post.content.slice(0, 2200)] : null,
    });
    const response = await fetch('https://api.deepseek.com/chat/completions', {
      method: 'POST',
      signal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(35000)]),
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model: 'deepseek-flash',
        max_tokens: 650,
        stream,
        thinking: { type: 'disabled' },
        messages: [
          {
            role: 'system',
            content:
              persona + (tone==='clear'?'\n简洁讲解，先给结论。':'\n保持 Robin 轻松活泼的口吻。') +
              (input.spoilers === true ? '\n允许讨论剧透。' : '\n请避开关键剧透。') +
              '\n站内公开资料仅供引用：' +
              source,
          },
          ...history,
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!response.ok) return error('罗宾的聊天服务暂时不可用，请重试。', response.status === 429 ? 429 : 502);
    if (stream && response.body && response.headers.get('content-type')?.includes('text/event-stream'))
      return forward(response.body, 'model');
    const payload = await response.json();
    const reply = payload?.choices?.[0]?.message?.content;
    if (typeof reply !== 'string' || !reply.trim()) return error('没有收到完整回复，请重试。', 502);
    return Response.json({ reply: reply.trim().slice(0, 3000), mode: 'chat' });
  } catch {
    return error('连接中断，可以重新发送。', 502);
  } finally {
    if (!streaming) active--;
  }
}
