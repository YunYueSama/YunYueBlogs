import { expect, test } from './browser';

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
      // Keep resolution pending through the 180 ms hover delay.
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    return route.fulfill({ json: {url: '/studio-audio/study-1.wav'} });
  });
  await page.goto('/music');
  target = await page.locator('script[data-tracks]').evaluate(el =>
    JSON.parse(el.getAttribute('data-tracks')!).find((row: string[]) => row[1] === 'netease:3405072664')[0]);
  await page.getByRole('tab', {name: '歌单', exact: true}).click();
  await page.getByRole('button', {name: /玄翎谣/}).click();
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
  await expect(page.locator('.synced-copy').first()).toContainText('玄翎歌词已就绪');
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
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(1);
  expect(audioRequests).toBe(0);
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
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(2);
  expect(audioRequests).toBe(downloads);
  await deck.getByRole('button', { name: '播放', exact: true }).click();
  await expect.poll(position).toBeGreaterThanOrEqual(before - 0.1);
  await refresh.click();
  await expect.poll(() => renewals.length).toBe(3);
  await expect(deck.getByRole('button', { name: '暂停播放' })).toBeVisible();
  await expect.poll(position).toBeGreaterThan(before);
});
