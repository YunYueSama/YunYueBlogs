import type { Route } from '@playwright/test';
import { expect, test } from './browser';

// Chrome only exposes the full seekable duration when the server supports ranges.
function serveAudio(route: Route, bytes: Buffer) {
  const range = route.request().headers().range || 'bytes=0-';
  const [first, last] = range.slice(6).split('-');
  const end = Math.min(Number(last || bytes.length - 1), bytes.length - 1);
  return route.fulfill({
    status: 206,
    headers: { 'content-range': 'bytes ' + first + '-' + end + '/' + bytes.length, 'accept-ranges': 'bytes' },
    contentType: 'audio/mpeg',
    body: bytes.subarray(Number(first), end + 1),
  });
}

// A completed entry prefetch can fail before the first click. The previous
// successful prefetch fixtures could not catch a cached 502 masking recovery.
for (const status of [502, 429]) {
  test(`进音乐页预取返回 ${status}，点击播放只对临时故障重取一次`, async ({ page }) => {
    let attempts = 0;
    await page.route('**/api/music/*', route => {
      if (new URL(route.request().url()).searchParams.has('part')) return route.fulfill({json:{}});
      if (++attempts === 1) return route.fulfill({status, json:{error:'预取暂不可用'}});
      return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
    });
    await page.goto('/music');
    const play = page.getByRole('region', {name:'播放器'}).getByRole('button', {name:'播放', exact:true});
    await expect(play).toBeEnabled();
    await expect.poll(() => attempts).toBe(1);
    await play.click();
    if (status === 502) {
      await expect.poll(() => page.locator('audio').evaluate(a => (a as HTMLAudioElement).currentTime),
        {timeout: 3000}).toBeGreaterThan(.1);
      expect(attempts).toBe(2);
    } else {
      await expect(page.locator('.music-error')).toContainText('预取暂不可用');
      expect(attempts).toBe(1);
    }
  });
}

// An older, already completed prefetch must not start another request while
// Chrome is asynchronously reading the cached JSON. Immediate clicks miss this.
test('预取完成几秒后点击播放，只使用已准备好的地址', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/api/music/') && !request.url().includes('part='))
      requests.push(request.url());
  });
  await page.route('**/api/music/*', route => route.fulfill({
    json: route.request().url().includes('part=') ? {} : { url: '/studio-audio/study-1.wav' },
  }));
  const now = Date.now();
  await page.clock.setFixedTime(now);
  const ready = page.waitForResponse(response =>
    response.url().includes('/api/music/') && !response.url().includes('part='));
  await page.goto('/music');
  await (await ready).finished();
  const play = page.getByRole('region', { name: '播放器' }).getByRole('button', { name: '播放', exact: true });
  await expect(play).toBeEnabled();
  await page.clock.setFixedTime(now + 4000);
  await play.click();
  await expect.poll(() => page.locator('audio').evaluate(a => (a as HTMLAudioElement).currentTime),
    { timeout: 3000, intervals: [100] }).toBeGreaterThan(.1);
  expect(requests).toHaveLength(1);
});

test('预取没有响应头时点击后及时另取一次，迟到的回复不能换掉当前音频', async ({ page }) => {
  let calls = 0;
  let release!: () => void;
  const blocked = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/music/*', async route => {
    if (new URL(route.request().url()).searchParams.has('part')) return route.fulfill({ json: {} });
    const first = ++calls === 1;
    if (first) await blocked;
    await route.fulfill({ json: { url: first ? '/studio-audio/study-2.wav' : '/studio-audio/study-1.wav' } });
  });
  try {
    await page.goto('/music');
    const play = page.getByRole('region', {name:'播放器'}).getByRole('button', {name:'播放', exact:true});
    await expect(play).toBeEnabled();
    await expect.poll(() => calls).toBe(1);
    await play.click();
    await expect.poll(() => page.locator('audio').evaluate(a => (a as HTMLAudioElement).currentTime),
      { timeout: 3000, intervals: [100] }).toBeGreaterThan(.1);
  } finally { release(); }
  await expect(page.locator('audio')).toHaveAttribute('src', /study-1.wav/);
  expect(calls).toBe(2);
});

// All previous startup stalls had an explicit backup. Without one a CDN
// connection returning no metadata used to consume the entire 12 s timeout.
test('无备用直连首包停滞，只刷新同一首一次并在三秒内起播', async ({ page }) => {
  const pending = Promise.withResolvers<void>();
  const paths: string[] = [];
  await page.route('**/api/music/*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('part')) return route.fulfill({json:{}});
    paths.push(url.pathname);
    return route.fulfill({json:{url: url.searchParams.has('renewal')
      ? '/studio-audio/study-1.wav' : '/test-stalled-media.mp3', quality: '320 kbps'}});
  });
  await page.route('**/test-stalled-media.mp3', async route => {
    await pending.promise;
    await route.abort();
  });
  try {
    await page.goto('/music');
    const play = page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放', exact:true});
    await play.click();
    const audio = page.locator('audio');
    await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime),
      {timeout:3000, intervals:[80]}).toBeGreaterThan(.1);
    await expect(audio).toHaveAttribute('src', /study-1.wav/);
    expect(paths).toHaveLength(2);
    expect(paths[1]).toBe(paths[0]);
  } finally { pending.resolve(); }
});

// A warm, healthy URL missed two user-visible cases: a cached ticket about to
// expire during startup, and a browser pause not initiated by the on-page button.
test('预取地址即将过期时刷新一次，系统暂停后可以一次点击续播', async ({ page }) => {
  const now = Date.now();
  await page.clock.setFixedTime(now);
  let lookups = 0;
  const media: string[] = [];
  page.on('request', request => {
    if (request.resourceType() === 'media') media.push(new URL(request.url()).pathname);
  });
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.has('part')) return route.fulfill({json:{}});
    const initial = ++lookups === 1;
    return route.fulfill({json:{
      url: initial ? '/studio-audio/study-2.wav' : '/studio-audio/study-1.wav',
      expiresAt: now + (initial ? 30000 : 60000),
    }});
  });
  await page.goto('/music');
  const deck = page.getByRole('region', {name:'播放器'});
  const play = deck.getByRole('button', {name:'播放',exact:true});
  const audio = page.locator('audio');
  const current = () => audio.evaluate(node => (node as HTMLAudioElement).currentTime);
  await expect(play).toBeEnabled();
  await expect.poll(() => lookups).toBe(1);
  await page.clock.setFixedTime(now + 28000);
  await play.click();
  await expect.poll(current).toBeGreaterThan(.15);
  expect(media).toEqual(['/studio-audio/study-1.wav']);
  await audio.evaluate(node => (node as HTMLAudioElement).pause());
  await expect(play).toBeEnabled();
  const stopped = await current();
  await play.click();
  await expect.poll(current).toBeGreaterThan(stopped + .1);
  expect(lookups).toBe(2);
  expect(media).toHaveLength(1);
});

// The browser can receive a fresh address while the normal key still points
// at a failed CDN. Returning to the same track must reuse the renewed version.
test('刷新成功后切走再选回同一首，不重新使用已失效的旧地址', async ({ page }) => {
  let track = '';
  await page.route('**/api/music/*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('part')) return route.fulfill({json:{}});
    track ||= url.pathname;
    const study = track !== url.pathname ? 3 : url.searchParams.has('renewal') ? 2 : 1;
    return route.fulfill({json:{url:'/studio-audio/study-' + study + '.wav'}});
  });
  await page.goto('/music');
  const deck = page.getByRole('region', {name:'播放器'});
  const audio = page.locator('audio');
  await deck.getByRole('button', {name:'播放', exact:true}).click();
  await expect(audio).toHaveAttribute('src', /study-1.wav/);
  await deck.getByRole('button', {name:'播放设置', exact:true}).click();
  await deck.getByRole('button', {name:'刷新音源'}).click();
  await expect(audio).toHaveAttribute('src', /study-2.wav/);
  await page.keyboard.press('Escape');
  await deck.getByRole('tab', {name:'歌单'}).click();
  const list = deck.locator('.music-playlist-track');
  await list.nth(1).click();
  await expect(audio).toHaveAttribute('src', /study-3.wav/);
  await list.nth(0).click();
  await expect(audio).toHaveAttribute('src', /study-2.wav/);
});

// A second click used to call play() on an already-playing element. It never
// emits another "playing", so the pause icon was replaced by a permanent spinner.
test('当前歌曲卡片可暂停和续播，设置展示本次返回的码率，旧结束事件不切歌', async ({ page }) => {
  let media = 0;
  page.on('request', r => { if (r.resourceType() === 'media') media++; });
  await page.route('**/api/music/*', route => route.fulfill({
    json: route.request().url().includes('part=') ? {} :
      { url: '/studio-audio/study-1.wav', quality: '192 kbps' },
  }));
  await page.goto('/music');
  const player = page.getByRole('region', { name: '播放器' });
  await player.getByRole('tab', { name: '歌单' }).click();
  const card = page.locator('.music-playlist-track[aria-current]').first();
  const name = await card.getAttribute('title');
  const audio = page.locator('audio');
  const paused = () => audio.evaluate(node => (node as HTMLAudioElement).paused);
  const position = () => audio.evaluate(node => (node as HTMLAudioElement).currentTime);
  await card.click();
  await expect.poll(position).toBeGreaterThan(.15);
  await card.click();
  await expect.poll(paused, {timeout:1500}).toBe(true);
  const time = await position();
  const requests = media;
  await card.click();
  await expect.poll(position).toBeGreaterThan(time + .1);
  expect(media).toBe(requests);
  await audio.dispatchEvent('ended');
  await player.getByRole('button', { name: '播放设置', exact: true }).click();
  await expect(page.getByRole('dialog', { name: '播放设置' })).toContainText('192 kbps');
  await expect(card).toHaveAttribute('title', name!);
  await expect.poll(position).toBeGreaterThan(time + .2);
});

// The normal first-click fixtures finish before an eagerly resolved next
// address goes stale. A longer song should prepare it just before the handoff.
test('长歌接近尾声才准备下一首，自动连播复用地址且只下载选中曲目', async ({ page }) => {
  const bytes = Buffer.alloc(960 * 3000);
  for (let i=0;i<bytes.length;i+=960) bytes.set([255,251,228,0],i);
  const lookups: string[] = [];
  const media = new Set<string>();
  await page.route('**/api/music/*', route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('part')) return route.fulfill({json:{}});
    lookups.push(url.pathname);
    return route.fulfill({json:{url:'/test-clock/'+lookups.length+'.mp3',quality:'320 kbps'}});
  });
  await page.route('**/test-clock/*', route => {
    media.add(route.request().url());
    return serveAudio(route, bytes);
  });
  await page.goto('/music');
  const deck=page.getByRole('region',{name:'播放器'});
  await deck.getByRole('button',{name:'播放',exact:true}).click();
  const audio=page.locator('audio');
  const position=()=>audio.evaluate(node=>(node as HTMLAudioElement).currentTime);
  await expect.poll(position).toBeGreaterThan(1.7);
  expect(lookups).toHaveLength(1);
  await audio.evaluate(node=>{ (node as HTMLAudioElement).currentTime=65; });
  await expect.poll(position).toBeGreaterThan(65);
  await expect.poll(()=>lookups.length).toBe(2);
  expect(lookups[1]).not.toBe(lookups[0]);
  expect(media.size).toBe(1);
  await audio.evaluate(node=>{ (node as HTMLAudioElement).currentTime=71.8; });
  await expect(audio).toHaveAttribute('src','/test-clock/2.mp3');
  await expect.poll(position).toBeGreaterThan(.12);
  expect(lookups).toHaveLength(2);
  expect(media.size).toBe(2);
});

// Native WAV fixtures do not exercise MP3 range boundaries, refill or out-of-buffer seeks.
// 48 kHz MPEG-1 Layer III silence, 320 kbps, 960 bytes and 24 ms per frame.
test('首页意图取址、点击后分段起播、暂停和跨缓冲区定位', async ({ page }) => {
  const bytes = Buffer.alloc(960 * 3000);
  for (let offset = 0; offset < bytes.length; offset += 960) bytes.set([255, 251, 228, 0], offset);
  const ranges: string[] = [];
  let addresses = 0;
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.has('part')) return route.fulfill({ json: {} });
    addresses++;
    return route.fulfill({ json: {
      url: '/public/music/stream?ticket=test&signature=test', quality: '320 kbps', durationMs: 72000,
    } });
  });
  await page.route('**/public/music/stream?*', route => {
    ranges.push(route.request().headers().range || 'bytes=0-');
    return serveAudio(route, bytes);
  });
  await page.goto('/');
  const play = page.locator('.home-radio .radio-play');
  await expect(play).toBeEnabled();
  expect(addresses).toBe(0);
  // The whole radio signals intent before the pointer reaches the small play target.
  await page.locator('.home-radio-copy').hover();
  await expect.poll(() => addresses).toBe(1);
  expect(ranges).toEqual([]);
  await play.click();
  const audio = page.locator('audio');
  const progress = () => audio.evaluate(el => (el as HTMLAudioElement).currentTime);
  await expect.poll(progress).toBeGreaterThan(0.15);
  await play.click();
  await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true);
  expect(ranges).toEqual(['bytes=0-524287']);
  expect(addresses).toBe(1);
  await audio.evaluate(el => { (el as HTMLAudioElement).currentTime = 10; });
  await play.click();
  await expect.poll(progress).toBeGreaterThan(10.1);
  await expect.poll(() => ranges[1]).toBe('bytes=524288-1048575');
  await audio.evaluate(el => { (el as HTMLAudioElement).currentTime = 63; });
  await expect.poll(progress).toBeGreaterThan(63.1);
  await expect(audio).toHaveAttribute('src', /^\/public\/music\/stream/);
  await expect(audio).toHaveCount(1);
});

// A complete 206 fixture hides the gap after the first HTTP/3 packet. In two
// public reads the clock ran dry at 0.3 s while the rest of the range was in flight.
test('首包只有 16 KiB 时等候安全余量，不等整段下载完成', async ({ page }) => {
  await page.route('**/api/music/*', route => route.fulfill({ json: {
    url: '/public/music/stream?ticket=test&signature=test', quality: '320 kbps', durationMs: 72000,
  } }));
  await page.addInitScript(() => {
    const request = window.fetch;
    window.fetch = (url, options) => {
      if (!String(url).startsWith('/public/music/stream?')) return request(url, options);
      const bytes = new Uint8Array(524288);
      for (let i = 0; i + 4 <= bytes.length; i += 960) bytes.set([255, 251, 228, 0], i);
      const body = new ReadableStream({
        start(controller) {
          // The first bytes can arrive late on a cold connection. A range
          // still making progress should survive the initial three seconds.
          window.setTimeout(() => controller.enqueue(bytes.slice(0, 16384)), 2300);
          window.setTimeout(() => {
            const audio = document.querySelector('audio')!;
            audio.dataset.initialRange = options?.signal?.aborted ? 'aborted' : 'open';
            // Release the remaining bytes only after playback starts. A stall
            // after 64 KiB is a separate retry case covered below.
            audio.addEventListener('playing', () => {
              controller.enqueue(bytes.slice(65536));
              controller.close();
            }, { once: true });
            controller.enqueue(bytes.slice(16384, 65536));
          }, 3150);
        },
      });
      return Promise.resolve(new Response(body, {
        status: 206, headers: { 'content-range': 'bytes 0-524287/2880000', 'content-type': 'audio/mpeg' },
      }));
    };
  });
  await page.goto('/');
  const audio = page.locator('audio');
  await audio.evaluate(el => el.addEventListener('waiting', () => {
    if ((el as HTMLAudioElement).currentTime > 0) el.setAttribute('data-stalled', 'true');
  }));
  await page.locator('.home-radio .radio-play').click();
  await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).currentTime), { intervals: [80], timeout: 6500 })
    .toBeGreaterThan(0.6);
  await expect(audio).toHaveAttribute('data-initial-range', 'open');
  await expect(audio).not.toHaveAttribute('data-stalled', 'true');
});

// The first chunk plays for ~4.9 s, then the connection stays open without sending
// another byte. Waiting for the full request timeout used to empty the decoder.
for (const cut of [65536, 196608]) test('分段传输在 ' + cut + ' 字节停住时只续取未收到的字节，播放不中断', async ({ page }) => {
  await page.route('**/api/music/*', route => route.fulfill({json:{
    url:'/public/music/stream?ticket=test&signature=test',quality:'320 kbps',durationMs:13104,
  }}));
  await page.addInitScript(cut => {
    const original = window.fetch;
    const bytes = new Uint8Array(960 * 546);
    for (let i = 0; i < bytes.length; i += 960) bytes.set([255,251,228,0],i);
    window.fetch = (url, options) => {
      if (!String(url).startsWith('/public/music/stream?')) return original(url, options);
      const range = new Headers(options?.headers).get('range')!;
      const from = Number(range.slice(6).split('-')[0]);
      const audio = document.querySelector('audio')!;
      audio.dataset.requests = (audio.dataset.requests || '') + range + ' ';
      const stream = new ReadableStream({
        start(out) {
          if (!from) {
            out.enqueue(bytes.slice(0, cut));
            options?.signal?.addEventListener('abort', () => out.error(new Error('aborted')));
          } else {
            out.enqueue(bytes.slice(from));
            out.close();
          }
        },
      });
      return Promise.resolve(new Response(stream, {status:206,headers:{
        'content-range':'bytes '+from+'-'+(bytes.length-1)+'/'+bytes.length,'content-type':'audio/mpeg',
      }}));
    };
  }, cut);
  await page.goto('/');
  const audio = page.locator('audio');
  await audio.evaluate(el => el.addEventListener('waiting', () => {
    if ((el as HTMLAudioElement).currentTime > 0) el.setAttribute('data-stalled','true');
  }));
  await page.locator('.home-radio .radio-play').click();
  await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).currentTime), {timeout:8500}).toBeGreaterThan(5.2);
  await expect(audio).toHaveAttribute('data-requests', 'bytes=0-524287 bytes='+cut+'-524159 ');
  await expect(audio).not.toHaveAttribute('data-stalled','true');
});

// Feed five seconds of decodable audio to the native URL path, without ending
// the stream. Chrome can remain in waiting indefinitely without firing error.
for (const [mode, title] of [
  ['fallback', '原生播放五秒后断流，自动从停顿处接续'],
  ['renew', '原生播放没有备用地址时刷新同曲并接续'],
  ['silent', '原生播放时钟停住且没有等待事件时也能接续'],
  ['pause', '原生播放断流时暂停，迟到的备用地址不会恢复播放'],
  ['timeout', '原生播放备用地址也无数据，结束等待并允许手动重试'],
] as const) {
  test(title, async ({page}) => {
    await page.goto('/');
    const url = await page.evaluate(() => {
      const media = new MediaSource();
      media.addEventListener('sourceopen', () => {
        media.duration = 11;
        const bytes = new Uint8Array(960 * 210);
        for (let i = 0; i < bytes.length; i += 960) bytes.set([255,251,228,0],i);
        media.addSourceBuffer('audio/mpeg').appendBuffer(bytes);
      }, {once:true});
      return URL.createObjectURL(media);
    });
    const backup = Promise.withResolvers<void>();
    const responded = Promise.withResolvers<void>();
    const replacement = mode === 'timeout'
      ? await page.evaluate(() => URL.createObjectURL(new MediaSource()))
      : '/studio-audio/study-1.wav';
    let lookups = 0;
    await page.route('**/api/music/*', async route => {
      const query = new URL(route.request().url()).searchParams;
      if (query.has('part')) return route.fulfill({json:{}});
      if (!query.has('provider') && !query.has('renewal'))
        return route.fulfill({json:mode === 'renew' ? {url} : {url, fallback:'account'}});
      lookups++;
      expect(query.has('renewal')).toBe(mode === 'renew');
      await backup.promise;
      await route.fulfill({json:{url:replacement, fallback:'account'}});
      responded.resolve();
    });
    try {
      const audio = page.locator('audio');
      const play = page.locator('.home-radio .radio-play');
      const position = () => audio.evaluate(el => (el as HTMLAudioElement).currentTime);
      if (mode === 'silent') {
        // WebKit can stay at HAVE_ENOUGH_DATA without a waiting event even
        // when its clock stops. Keep the decoder and its real clock intact.
        await audio.evaluate(el => window.addEventListener('waiting', event => {
          if (event.target === el) event.stopImmediatePropagation();
        }, {capture:true}));
      }
      await play.click();
      await expect.poll(position).toBeGreaterThan(.1);
      await expect.poll(() => lookups, {timeout:10000}).toBe(1);
      const stopped = await position();
      expect(stopped).toBeGreaterThan(4.5);
      if (mode === 'pause') await play.click();
      backup.resolve();
      await responded.promise;
      if (mode === 'pause') {
        await expect(play).toHaveAccessibleName('播放');
        await expect(audio).toHaveAttribute('src',url);
        expect(await audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true);
      } else if (mode === 'timeout') {
        await expect(audio).toHaveAttribute('src',replacement);
        await expect(page.locator('.home-radio')).toContainText('音频缓冲超时',{timeout:15000});
        await expect(play).toBeEnabled();
      } else {
        await expect(audio).toHaveAttribute('src','/studio-audio/study-1.wav');
        await expect.poll(position,{timeout:3000}).toBeGreaterThan(stopped+.2);
      }
      expect(lookups).toBe(1);
    } finally {
      backup.resolve();
      await page.evaluate(value => URL.revokeObjectURL(value),url);
      if (mode === 'timeout') await page.evaluate(value => URL.revokeObjectURL(value),replacement);
    }
  });
}

test('分段播放被限流时停止，不重复请求整首', async ({ page }) => {
  let reads = 0;
  await page.route('**/api/music/*', route => route.fulfill({ json: {
    url: '/public/music/stream?ticket=test&signature=test', quality: '320 kbps', durationMs: 72000,
  } }));
  await page.route('**/public/music/stream?*', route => {
    reads++;
    return route.fulfill({ status: 429 });
  });
  await page.goto('/');
  await page.locator('.home-radio .radio-play').click();
  await expect(page.locator('.home-radio-error')).toContainText('播放额度不足');
  expect(reads).toBe(1);
});

test('点击悬停的歌只取一次地址，歌词未返回时暂停和继续也只请求一次', async ({page}) => {
  let target = '';
  let sources = 0;
  let lyrics = 0;
  let finishLyrics!: () => void;
  const pendingLyrics = new Promise<void>(resolve => { finishLyrics = resolve; });
  await page.route('**/api/music/*', async route => {
    const url = new URL(route.request().url());
    const matches = target && decodeURIComponent(url.pathname.split('/').pop()!) === target;
    if (url.searchParams.get('part') === 'lyrics') {
      if (matches) {
        lyrics++;
        await pendingLyrics;
      }
      return route.fulfill({ json: {original: '[00:00.00]' + (matches ? '玄翎歌词已就绪' : '第一首')} });
    }
    if (matches) {
      sources++;
      // Keep the prepared address pending through the click.
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    return route.fulfill({ json: {url: '/studio-audio/study-1.wav'} });
  });
  await page.goto('/music');
  target = await page.locator('script[data-tracks]').evaluate(el =>
    JSON.parse(el.getAttribute('data-tracks')!).find((row: string[]) => row[1] === 'netease:3405072664')[0]);
  await page.getByRole('tab', {name: '歌单', exact: true}).click();
  const card = page.getByRole('button', {name: /玄翎谣/});
  // Sweeping across a card used to leave a lookup scheduled after pointer exit.
  await page.clock.install();
  await card.evaluate(el => {
    el.dispatchEvent(new PointerEvent('pointerover', {bubbles:true, pointerType:'mouse'}));
    el.dispatchEvent(new PointerEvent('pointerout', {bubbles:true, pointerType:'mouse', relatedTarget:document.body}));
  });
  await page.clock.runFor(200);
  expect(sources).toBe(0);
  await card.hover();
  await page.clock.runFor(70);
  await expect.poll(() => sources).toBe(1);
  expect(await page.locator('audio').getAttribute('src')).toBeNull();
  await card.click();
  const deck = page.getByRole('region', {name: '播放器'});
  try {
    await expect.poll(() => lyrics).toBe(1);
    await deck.getByRole('button', {name: '暂停播放'}).click();
    await deck.getByRole('button', {name: '播放', exact: true}).click();
    await expect(deck.getByRole('button', {name: '暂停播放'})).toBeVisible();
    await page.getByRole('tab', {name: '歌词', exact: true}).click();
  } finally {
    finishLyrics();
  }
  await expect(page.getByRole('region',{name:'同步歌词'})).toContainText('玄翎歌词已就绪');
  expect(sources).toBe(1);
  expect(lyrics).toBe(1);
});

test('刷新暂停的音源只更新地址，继续播放和播放中刷新都保留进度', async ({ page }) => {
  const renewals: string[] = [];
  let audioRequests = 0;
  page.on('request', (r) => {
    if (r.resourceType() === 'media') audioRequests++;
  });
  await page.route('**/api/music/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('part') === 'lyrics')
      return route.fulfill({ json: { original: '[00:00.00]测试' } });
    if (url.searchParams.has('renewal')) renewals.push(url.searchParams.get('renewal')!);
    return route.fulfill({ json: { url: '/studio-audio/study-1.wav', quality: '128 kbps' } });
  });
  await page.goto('/music');
  const deck = page.getByRole('region', { name: '播放器' });
  const refresh = deck.getByRole('button', { name: '刷新音源' });
  const openSettings = () => deck.getByRole('button', { name: '播放设置', exact: true }).click();
  await openSettings();
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(1);
  expect(audioRequests).toBe(0);
  await page.keyboard.press('Escape');
  const position = () =>
    page.locator('audio').evaluate((el) => (el as HTMLAudioElement).currentTime);
  await deck.getByRole('button', { name: '播放', exact: true }).click();
  await expect.poll(position).toBeGreaterThan(0);
  await page.locator('audio').evaluate((el) => {
    (el as HTMLAudioElement).currentTime = 3;
  });
  await deck.getByRole('button', { name: '暂停播放' }).click();
  const before = await position();
  const downloads = audioRequests;
  await openSettings();
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(2);
  expect(audioRequests).toBe(downloads);
  await page.keyboard.press('Escape');
  await deck.getByRole('button', { name: '播放', exact: true }).click();
  await expect.poll(position).toBeGreaterThanOrEqual(before - 0.1);
  await openSettings();
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(3);
  await expect(deck.getByRole('button', { name: '暂停播放' })).toBeVisible();
  await expect.poll(position).toBeGreaterThan(before);
});

// Existing source tests resolve to a working local WAV; they miss client-only CDN TLS failures and stalls.
for (const [failure,provider] of [['error','account'],['stall','account'],['error','kugou']] as const) {
  test(`直连音频 ${failure} 时自动回退 ${provider} 一次，仍使用同一音频实例`, async ({ page }) => {
    let backups = 0;
    await page.route('**/api/music/*', route => {
      const url = new URL(route.request().url());
      if (url.searchParams.get('part') === 'lyrics') return route.fulfill({json:{original:'[00:00.00]回退播放'}});
      if (url.searchParams.get('provider') === provider) {
        backups++;
        return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
      }
      return route.fulfill({json:{url:'/blocked-cdn.mp3',fallback:provider}});
    });
    let release!:()=>void;
    const pending = new Promise<void>(resolve=>{release=resolve;});
    await page.route('**/blocked-cdn.mp3', async route => {
      if (failure === 'stall') await pending;
      await route.abort('connectionfailed');
    });
    try {
      await page.goto('/music');
      await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
      await expect.poll(()=>page.locator('audio').evaluate(a=>(a as HTMLAudioElement).currentTime), {timeout:8000}).toBeGreaterThan(.1);
      expect(backups).toBe(1);
      await expect(page.locator('audio')).toHaveCount(1);
    } finally { release(); }
  });
}

// A cold CDN may start after backup lookup begins. An unavailable or late
// account response must never stop a direct stream that can still play.
for (const backupStatus of [200,502]) {
  test(`慢直连在账号备用返回 ${backupStatus} 时仍能起播`, async ({page}) => {
    let accountRequested!: () => void, releaseAudio!: () => void, releaseAccount!: () => void;
    const accountStarted = new Promise<void>(resolve => { accountRequested = resolve; });
    const audioGate = new Promise<void>(resolve => { releaseAudio = resolve; });
    const accountGate = new Promise<void>(resolve => { releaseAccount = resolve; });
    let backups = 0;
    await page.route('**/api/music/*', async route => {
      const query = new URL(route.request().url()).searchParams;
      if (query.has('part')) return route.fulfill({json:{original:'[00:00.00]慢速连接'}});
      if (query.get('provider') !== 'account')
        return route.fulfill({json:{url:'/slow-direct.wav',fallback:'account'}});
      backups++; accountRequested(); await accountGate;
      return route.fulfill({status:backupStatus,json:backupStatus === 200 ? {url:'/unused-account.wav'} : {error:'备用暂不可用'}});
    });
    await page.route('**/slow-direct.wav', async route => {
      await audioGate;
      await route.fulfill({path:'public/studio-audio/study-1.wav',contentType:'audio/wav'});
    });
    try {
      await page.goto('/music');
      await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
      await accountStarted;
      if (backupStatus === 502) releaseAccount();
      releaseAudio();
      await expect.poll(()=>page.locator('audio').evaluate(a=>(a as HTMLAudioElement).currentTime)).toBeGreaterThan(.1);
      releaseAccount();
      await expect.poll(()=>page.locator('audio').evaluate(a=>(a as HTMLAudioElement).currentTime)).toBeGreaterThan(.5);
      expect(await page.locator('audio').evaluate(a=>new URL((a as HTMLAudioElement).currentSrc).pathname)).toBe('/slow-direct.wav');
      expect(backups).toBe(1);
    } finally { releaseAccount(); releaseAudio(); }
  });
}
