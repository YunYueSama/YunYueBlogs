import { expect, test } from './browser';

test('首页首屏与接管后都选中首页，导航原位切换', async ({ page }) => {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      const nav = document.querySelector('.shell-desktop-nav');
      if (!nav?.querySelector('a')) return;
      nav.setAttribute('data-first-nav', '');
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  const response = await page.goto('/');
  const link = '.shell-desktop-nav a[aria-current="page"]';
  const selected = await page.evaluate(({ html, link }) =>
    new DOMParser().parseFromString(html, 'text/html').querySelector(link)?.getAttribute('href'),
    { html: await response!.text(), link });
  expect(selected).toBe('/');
  await expect(page.locator('.home-radio .radio-play')).toBeEnabled();
  await expect(page.locator(link)).toHaveAttribute('href', '/');
  const nav = page.locator('[data-first-nav]');
  await nav.getByRole('link', { name: '文章' }).click();
  await expect(page).toHaveURL(/\/archive$/);
  await expect(nav.locator('a[aria-current="page"]')).toHaveAttribute('href', '/archive');
});

// Checking the selected tab after a click misses both wasted requests on a sweep
// and the delay of waiting until the click to fetch a recommended article.
for (const saveData of [false, true]) {
  const scenario = saveData
    ? '省流量模式悬停不预取，点击仍可阅读'
    : '快速划过导航不预取，悬停推荐文章只请求一次并复用';
  test(scenario, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.clock.install();
    await page.route('**/api/music/*', route => route.abort('blockedbyclient'));
    await page.addInitScript(saveData => {
      Object.defineProperty(navigator, 'connection', { value: { saveData, effectiveType: '4g' } });
    }, saveData);
    const routes: string[] = [];
    page.on('request', request => {
      if (request.headers().rsc === '1') routes.push(new URL(request.url()).pathname);
    });
    await page.goto('/');
    await expect(page.locator('.home-radio .radio-play')).toBeEnabled();
    const nav = page.getByRole('navigation', { name: '主导航' });
    const title = page.locator('.study-lead h3 a');
    const article = (await title.getAttribute('href'))!;
    const heading = await title.innerText();
    const read = page.getByRole('link', { name: '阅读全文', exact: true });

    // Freeze the dwell timer so slower CI machines still exercise a quick sweep.
    await page.clock.pauseAt(Date.now() + 5000);
    for (const name of ['文章', '生活', '项目']) {
      await nav.getByRole('link', { name, exact: true }).hover();
    }
    if (saveData) await page.clock.runFor(250);
    await page.mouse.move(1, 1);
    await page.clock.runFor(250);
    expect(routes).toEqual([]);

    await title.hover();
    await page.clock.runFor(250);
    if (!saveData) await expect.poll(() => routes).toEqual([article]);
    await read.hover();
    await page.clock.runFor(250);
    await page.clock.resume();
    expect(routes).toEqual(saveData ? [] : [article]);
    await read.click();
    await expect(page).toHaveURL(article);
    await expect(page.locator('h1')).toHaveText(heading);
    expect(routes.filter(path => path === article)).toHaveLength(1);
  });
}

test('音乐页在脚本就绪前准备当前地址，按下播放才传输音频', async ({ page }) => {
  let releaseScripts!: () => void;
  const scriptsReady = new Promise<void>((resolve) => {
    releaseScripts = resolve;
  });
  await page.route(/\/_next\/static\/.*\.js(?:\?|$)/, async (route) => {
    await scriptsReady;
    await route.continue();
  });
  let sources = 0;
  let media = 0;
  page.on('request', (request) => {
    if (request.resourceType() === 'media') media++;
  });
  await page.route('**/api/music/*', (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('part') === 'lyrics') {
      return route.fulfill({ json: { original: '[00:00.00]准备完成' } });
    }
    sources++;
    return route.fulfill({ json: { url: '/studio-audio/study-1.wav' } });
  });

  const deck = page.getByRole('region', { name: '播放器' });
  const toggle = deck.locator('.radio-play');
  const previous = deck.getByRole('button', { name: '上一首' });
  const next = deck.getByRole('button', { name: '下一首' });
  try {
    await page.goto('/music', { waitUntil: 'commit' });
    await expect(deck.getByRole('heading')).toHaveText('云月谣');
    await expect(toggle).toBeDisabled();
    await expect(previous).toBeDisabled();
    await expect(next).toBeDisabled();
    await expect.poll(() => sources).toBe(1);
    expect(media).toBe(0);
  } finally {
    releaseScripts();
  }
  await expect(page.getByText('准备完成', { exact: true })).toBeVisible();
  await expect(previous).toBeEnabled();
  await expect(next).toBeEnabled();
  const play = deck.getByRole('button', { name: '播放', exact: true });
  await expect(play).toBeEnabled();
  expect(sources).toBe(1);
  expect(media).toBe(0);
  await play.click();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.currentTime))
    .toBeGreaterThan(0);
  expect(sources).toBe(1);
  expect(media).toBeGreaterThan(0);
});

test('返回音乐页后首次播放会替换无效的预取结果', async ({ page }) => {
  let sources = 0;
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.get('part') === 'lyrics')
      return route.fulfill({ json: { original: '[00:00.00]已返回' } });
    sources++;
    if (sources <= 2)
      return route.fulfill({ contentType: 'text/html', body: '<html>Gateway</html>' });
    return route.fulfill({ json: { url: '/studio-audio/study-1.wav' } });
  });
  await page.goto('/music');
  await expect.poll(() => sources).toBe(1);
  await page.goto('/archive');
  await page.goBack({waitUntil:'commit'});
  await expect.poll(() => sources).toBe(2);
  await page.getByRole('region', { name: '播放器' }).getByRole('button', { name: '播放', exact: true }).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.currentTime)).toBeGreaterThan(0);
  expect(sources).toBe(3);
});

test('旧歌单曲目取址失败时可重试，不显示历史平台链接', async ({ page }) => {
  await page.goto('/music');
  await page.getByRole('tab', { name: '歌单', exact: true }).click();
  await page.getByRole('button', { name: /天上飞琼/ }).click();
  await expect(page.getByRole('button', { name: '重试播放' })).toBeVisible();
  await expect(page.getByRole('link', { name: '在网易云音乐打开原曲' })).toHaveCount(0);
});

test('节省流量时只在点击后取址；普通模式的过期地址在播放前更新', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', {value: { saveData: !sessionStorage.getItem('normal-network') }});
  });
  let sources = 0;
  await page.route('**/api/music/*', (route) => {
    if (new URL(route.request().url()).searchParams.get('part') === 'lyrics')
      return route.fulfill({json: {original:'[00:00.00]网络就绪'}});
    sources++;
    return route.fulfill({json: sources === 1
      ? {url:'/expired-audio.wav', expiresAt: Date.now() - 1000}
      : {url:'/studio-audio/study-1.wav',expiresAt:Date.now()+30000}});
  });
  let attemptedExpired = false;
  page.on('request', (r) => { if (r.url().endsWith('/expired-audio.wav')) attemptedExpired = true; });
  await page.goto('/music');
  await expect(page.getByText('网络就绪', {exact:true})).toBeVisible();
  expect(sources).toBe(0);
  await page.evaluate(() => sessionStorage.setItem('normal-network','1'));
  await page.reload();
  await expect.poll(() => sources).toBe(1);
  const deck=page.getByRole('region',{name:'播放器'});
  await deck.getByRole('button',{name:'播放',exact:true}).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('audio')!.currentTime)).toBeGreaterThan(0);
  expect(sources).toBe(2);
  expect(attemptedExpired).toBe(false);
});

test('首页与归档不预取音源、歌词、评论；展开罗宾即可完成本地五题', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const requests: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      /^\/api\/(music|music-comments|chat)(\/|$)/.test(url.pathname) ||
      /\.(wav|mp3|flac)$/i.test(url.pathname)
    )
      requests.push(url.pathname);
  });
  await page.goto('/');
  await page.getByRole('button', { name: '打开罗宾' }).click();
  await page.getByRole('button', { name: '五题小考' }).click();
  await page.getByRole('button', { name: '开始小考' }).click();
  for (let i = 0; i < 5; i++) {
    await expect(page.getByText('第 ' + (i + 1) + ' / 5 题')).toBeVisible();
    await page.locator('.robin-answers button').first().click();
    await page.getByRole('button', { name: i === 4 ? '查看成绩' : '下一题' }).click();
  }
  await expect(page.getByRole('heading', { name: /答对 \d \/ 5 题/ })).toBeVisible();
  await page.getByRole('button', { name: '关闭', exact: true }).click();
  await page.getByRole('button', { name: '打开导航菜单' }).click();
  await page
    .getByRole('navigation', { name: '移动端导航' })
    .getByRole('link', { name: '文章', exact: true })
    .click();
  await expect(page).toHaveURL(/\/archive$/);
  expect(requests).toEqual([]);
});
test('音乐页准备一次当前地址，切换面板复用歌词，网关 HTML 错误可重试', async ({ page }) => {
  // Returning visitors may have a previous quality choice in this session.
  await page.addInitScript(() => sessionStorage.setItem('yunyue:music-state:v2', JSON.stringify({ quality: 'standard' })));
  const lookups: string[] = [];
  let comments = 0;
  await page.route('**/api/music/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.searchParams.get('part') === 'lyrics') {
      lookups.push('lyrics');
      await route.fulfill({
        json: {
          original: '[00:00.00]演唱：歌手\n[00:00.75]制作人：测试\n[00:01.00]第一句',
          translation: '[00:00.00]Vocal credit\n[00:01.00]译文',
          romaji: '[00:01.00]yue',
        },
      });
      return;
    }
    expect(url.searchParams.get('quality')).toBe('high');
    lookups.push('source');
    await route.fulfill({ status: 502, contentType: 'text/html', body: '<!DOCTYPE html><title>Bad gateway</title>' });
  });
  await page.route('**/api/music-comments?**', async (route) => {
    comments++;
    await route.fulfill({ json: { hot: [], latest: [], total: 0, more: false } });
  });
  await page.goto('/music');
  await expect(page.getByRole('region', { name: '播放器' }).getByRole('heading')).toHaveText('云月谣');
  const lyricPanel = page.getByRole('region', {name:'同步歌词'});
  await expect(lyricPanel.getByRole('button', {name:'演唱：歌手 Vocal credit', exact:true})).toBeVisible();
  await expect(lyricPanel.getByRole('button', {name:'制作人：测试', exact:true})).toBeVisible();
  // The scene exposes the current and neighboring lines, not the old scrolling transcript.
  await expect(lyricPanel.locator('.scene-neighbor').filter({hasText:'第一句'})).toHaveCount(1);
  await expect(lyricPanel.locator('[aria-current] small')).toHaveText('Vocal credit');
  await expect(lyricPanel.locator('.scene-neighbor').filter({hasText:'第一句'}).locator('small')).toHaveText('译文');
  await expect(lyricPanel.getByRole('checkbox')).toHaveCount(0);
  await expect(lyricPanel.getByText('yue', {exact:true})).toHaveCount(0);
  await expect(lyricPanel.getByText(/^\d+:\d\d$/)).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: '播放音质' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: '播放音质' })).toHaveCount(0);
  await page.getByRole('tab', { name: '歌单', exact: true }).click();
  await page.getByRole('tab', { name: '歌词', exact: true }).click();
  await expect(lyricPanel.getByRole('button', {name:'演唱：歌手 Vocal credit', exact:true})).toBeVisible();
  expect(lookups.slice().sort()).toEqual(['lyrics', 'source']);
  expect(comments).toBe(0);
  await page.getByRole('button', { name: '播放', exact: true }).click();
  await expect(page.locator('.radio-state')).toContainText('音乐服务暂时没有返回播放地址');
  await page.getByRole('button', { name: '重试播放' }).click();
  await expect.poll(() => lookups.filter((k) => k === 'source').length).toBe(3);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(page.getByRole('region', { name: '歌曲评论' })).toHaveCount(0);
  expect(comments).toBe(0);
  expect((await page.request.get('/api/music-comments?id=1')).status()).toBe(404);
});
test('切换角色、键盘搜索及移动阅读滚动导航', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/posts/post_1783409121');
  await page.getByRole('button', { name: '切换角色主题' }).click();
  await page
    .getByRole('dialog', { name: '角色主题' })
    .getByRole('button', { name: /静希草十郎/ })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'soujuurou');
  expect(await page.evaluate(() => localStorage.getItem('yunyue-character-theme-v1'))).toBe('souju');
  await page.keyboard.press('Control+k');
  await page.getByRole('searchbox', { name: '搜索关键词' }).fill('Agent');
  await expect(page.locator('.shell-search-results a').first()).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#public-content').focus();
  await page.evaluate(() => scrollTo(0, 450));
  await expect(page.locator('.shell-header')).toHaveClass(/hide-on-read/);
  await page.evaluate(() => scrollTo(0, 410));
  await expect(page.locator('.shell-header')).not.toHaveClass(/hide-on-read/);
});
