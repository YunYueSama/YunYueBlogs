export interface HitokotoQuote { text: string; source: string; author?: string; work?: string; href: string; cachedAt: number }

export function parseHitokoto(payload: unknown): HitokotoQuote | null {
  if (!payload || typeof payload !== 'object') return null;
  const data = payload as Record<string, unknown>;
  const text = typeof data.hitokoto === 'string' ? data.hitokoto.trim() : '';
  if (!text || [...text].length > 80) return null;
  const from = typeof data.from === 'string' ? data.from.trim() : '';
  const author = typeof data.from_who === 'string' ? data.from_who.trim() : '';
  const uuid = typeof data.uuid === 'string' ? data.uuid : '';
  return { text, source: [from, author].filter(Boolean).join(' · ') || '一言', author, work: from,
    href: uuid ? `https://hitokoto.cn/?uuid=${encodeURIComponent(uuid)}` : 'https://hitokoto.cn/', cachedAt: Date.now() };
}

export function createHitokotoAllocator(request: (maxLength: number) => Promise<HitokotoQuote | null>) {
  const quotes = new Map<string, HitokotoQuote>();
  let queue: Promise<unknown> = Promise.resolve();
  return {
    seed(slot: string, quote: HitokotoQuote) { quotes.set(slot, quote); },
    get(slot: string, maxLength: number): Promise<HitokotoQuote | null> {
      const task = queue.then(async () => {
        const used = new Set([...quotes].filter(([key]) => key !== slot).map(([, quote]) => quote.text));
        const cached = quotes.get(slot);
        if (cached && Date.now() - cached.cachedAt < 6 * 60 * 60 * 1000 && !used.has(cached.text) && [...cached.text].length <= maxLength) return cached;
        // 所有位置共用分配队列，避免并发请求恰好返回同一句；重试有上限。
        for (let attempt = 0; attempt < 4; attempt++) {
          const quote = await request(maxLength);
          if (!quote) return null;
          if (!used.has(quote.text) && [...quote.text].length <= maxLength) { quotes.set(slot, quote); return quote; }
        }
        return null;
      });
      queue = task.catch(() => null);
      return task;
    },
  };
}
