import { test, expect } from './browser';
import { PrismaClient } from '@prisma/client';
import { join } from 'node:path';

const title = '项目实战-智能文档助手';
const article = '/posts/post_1783409121';
const views = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];
for (const { width, height } of views) {
  test(`首页 ${width} 像素首屏显示推荐标题，只下载适合视口的书房图`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    const start = await page.locator('a').filter({ hasText: title }).first().boundingBox();
    expect(start!.y + start!.height).toBeLessThan(height);
    const hero = (await page.locator('.study-hero').boundingBox())!;
    // Both breakpoints used to request the full landscape original, even for a 390px card.
    const pictures = await page.evaluate(() => performance.getEntriesByType('resource')
      .map(entry => new URL(entry.name).pathname)
      .filter(name => /^\/(manor\/study-|images\/(study-|home-hero))/.test(name)));
    expect(pictures).toHaveLength(1);
    expect(pictures[0]).toMatch(width === 390 ? /^\/manor\/study-small-[a-f0-9]{8}\.avif$/ : /^\/manor\/study-[a-f0-9]{8}\.avif$/);
    await expect.poll(() => page.locator('.study-hero img').evaluate(img => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    const chapters = (await page.locator('.study-chapters a').first().boundingBox())!;
    expect(chapters.y + chapters.height).toBeLessThan(height * (width === 390 ? 1.85 : 1));
    await expect(page.locator('.shell-header').getByLabel('一言')).toBeVisible();
    if (width === 390) {
      expect(hero.width / hero.height).toBeCloseTo(4 / 5, 1);
      expect(start!.y).toBeGreaterThan(hero.y + hero.height);
    } else {
      expect(start!.x).toBeGreaterThan(hero.x + hero.width);
      expect(hero.height).toBeGreaterThan(height * .65);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await expect(page.locator('.series-cluster img[src*="LOGO"]')).toHaveCount(0);
    if (width === 390) {
      await page.getByRole('button', { name: '打开导航菜单' }).click();
      await expect(page.getByRole('navigation', { name: '移动端导航' }).getByRole('link')).toHaveCount(
        11,
      );
      await page.keyboard.press('Escape');
    }
    await page.screenshot({ path: info.outputPath('homepage.png') });
  });
}

test('生活手记的毕业合照在电脑和手机上都按原图比例完整显示', async ({ page }) => {
  await page.goto('/chatter/chatter_1781876154');
  const photo = page.getByRole('img', { name: '我们散场于盛夏封面' });
  for (const viewport of views) {
    await page.setViewportSize(viewport);
    await expect(photo).toBeVisible();
    const { width, height, ratio } = await photo.evaluate(async (element: HTMLImageElement) => {
      await element.decode();
      const { width, height } = element.getBoundingClientRect();
      return { width, height, ratio: element.naturalHeight / element.naturalWidth };
    });
    expect(Math.abs(height - width * ratio)).toBeLessThan(1);
  }
});

test('旧角色、旧收藏和原文地址在换版后仍可用', async ({ page }) => {
  await page.addInitScript(
    ({ article, title }) => {
      if (!localStorage.getItem('yunyue:reading:v1')) {
        localStorage.setItem('yunyue-character-theme-v1', 'souju');
        localStorage.setItem(
          'yunyue:reading:v1',
          JSON.stringify([{ url: article, title, updatedAt: 1, bookmarked: true }]),
        );
      }
    },
    { article, title },
  );
  await page.goto('/library');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'soujuurou');
  await page.getByRole('link', { name: title }).click();
  await expect(page.locator('h1')).toHaveText(title);
  await expect(page.getByRole('button', { name: '已收藏', exact: true })).toBeVisible();
  await expect(page.locator('.article-cover')).toHaveCount(0);
  await expect(page.locator('pre code').first()).toBeVisible();
  await page.getByRole('button', { name: '切换角色主题' }).click();
  await page.getByRole('button', { name: /久远寺有珠/ }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'alice');
});

test('本地器乐在翻页时继续播放，窄屏共用一个停靠位置', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/music');
  await page.getByRole('tab', { name: '歌单', exact: true }).click();
  await page.getByRole('button', { name: /雨后的纸页/ }).click();
  await expect
    .poll(() => page.locator('audio').evaluate((a) => (a as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0.05);
  await page.locator('audio').evaluate((el) => (el.dataset.continuity = 'playing'));
  await page.getByRole('tab', { name: '歌词', exact: true }).click();
  await expect(page.getByText('朝の雨', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: '打开导航菜单' }).click();
  await page
    .getByRole('navigation', { name: '移动端导航' })
    .getByRole('link', { name: '文章', exact: true })
    .click();
  await expect(page).toHaveURL(/\/archive$/);
  await expect(page.locator('audio')).toHaveCount(1);
  await expect(page.locator('audio')).toHaveAttribute('data-continuity', 'playing');
  await expect
    .poll(() => page.locator('audio').evaluate((el) => !(el as HTMLAudioElement).paused))
    .toBe(true);
});

// Result text alone also passes after a full document reload, which discards the shared player.
test('归档搜索、打开文章和侧栏返回都保留原播放器', async ({ page }) => {
  await page.setViewportSize(views[0]);
  await page.goto('/archive');
  await expect(page.locator('html')).toHaveAttribute('data-light', /.+/);
  const audio = page.locator('audio');
  await audio.evaluate(el => (el.dataset.continuity = 'archive'));
  const rows = page.locator('.post-row');
  const initial = await rows.count();
  const query = '智能文档助手';
  await page.getByRole('searchbox').fill(query);
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/archive' && url.searchParams.get('q') === query);
  await expect.poll(() => rows.count()).toBeLessThan(initial);
  await expect(audio).toHaveAttribute('data-continuity', 'archive');
  await rows.getByRole('link', { name: title, exact: true }).click();
  await expect(page).toHaveURL(article);
  await page.getByRole('link', { name: '返回文章归档' }).click();
  await expect(page).toHaveURL('/archive');
  await expect(rows).toHaveCount(initial);
  await expect(audio).toHaveAttribute('data-continuity', 'archive');
});

test('项目和友链筛选保留查询地址、空状态和原播放器', async ({ page }) => {
  await page.setViewportSize(views[0]);
  await page.goto('/projects');
  await expect(page.locator('html')).toHaveAttribute('data-light', /.+/);
  const audio = page.locator('audio');
  await audio.evaluate(el => (el.dataset.continuity = 'collections'));
  const query = 'no-such-title-925713';
  for (const [path, button, empty] of [
    ['/projects', '筛选', '没有匹配的项目。'],
    ['/friends', '查找', '暂时没有匹配的公开友链。'],
  ]) {
    if (path === '/friends') {
      await page.getByRole('navigation', { name: '主导航' }).getByRole('link', { name: '友链' }).click();
      await expect(page).toHaveURL(path);
    }
    await page.getByRole('searchbox').fill(query);
    await page.getByRole('button', { name: button, exact: true }).click();
    await expect(page).toHaveURL(url => url.pathname === path && url.searchParams.get('q') === query);
    await expect(page.getByText(empty)).toBeVisible();
    await expect(audio).toHaveAttribute('data-continuity', 'collections');
  }
});

test('读者路由、正文搜索和公开数据保留原有内容', async ({ request }) => {
  for (const url of [
    '/',
    '/archive',
    article,
    '/explore',
    '/tags/' + encodeURIComponent('Agent应用开发'),
    '/library',
    '/journal',
    '/projects',
    '/music',
    '/bangumi',
    '/photowall',
    '/friends',
    '/about',
    '/rss.xml',
  ]) {
    expect((await request.get(url)).status(), url).toBe(200);
  }
  const result = await (await request.get('/api/search?q=' + encodeURIComponent('智能文档助手'))).json();
  expect(result.results.some((row: { url: string }) => row.url === article)).toBe(true);
  const publicValue = await (await request.get('/api/public-data')).json();
  expect(publicValue.counts.articles).toBeGreaterThanOrEqual(19);
  expect(JSON.stringify(publicValue)).not.toMatch(/passwordHash|musicSourceUrl|robinKnowledgeJson/);
});

test('书架直连封面失败后恢复首屏和滚动图片，成功的直连不走代理', async ({ page }) => {
  const ok = '184840_1kbri.jpg';
  const localCover = await page.request.get('/brand/studio-cover.webp');
  const image = { contentType: 'image/webp', body: await localCover.body() };
  const proxies: string[] = [];
  await page.route('https://lain.bgm.tv/**', route =>
    route.request().url().endsWith(ok) ? route.fulfill(image) : route.abort());
  await page.route('**/api/bangumi/cover?**', route => {
    proxies.push(new URL(route.request().url()).searchParams.get('path')!);
    return route.fulfill(image);
  });
  await page.goto('/bangumi');
  const covers = page.locator('.shelf-cover');
  await expect.poll(() => covers.first().locator('img').evaluate(img =>
    img instanceof HTMLImageElement && img.currentSrc.includes('/shelf/') && img.naturalWidth === 864
  )).toBe(true);
  const firstRow = await covers.locator('img').evaluateAll(images =>
    images.filter((image): image is HTMLImageElement => image instanceof HTMLImageElement).slice(0, 6).map(image => [image.currentSrc, getComputedStyle(image).objectPosition])
  );
  expect(new Set(firstRow.map(([src]) => src)).size).toBe(2);
  expect(firstRow.slice(0, 3).map(([, position]) => position)).toEqual(['0% 50%', '50% 50%', '100% 50%']);
  for (const index of [7, 12]) {
    await covers.nth(index).scrollIntoViewIfNeeded();
    await expect.poll(() => covers.nth(index).locator('img').first().evaluate(
      img => img instanceof HTMLImageElement && img.currentSrc.includes('/api/bangumi/cover?') && img.naturalWidth > 1
    )).toBe(true);
  }
  const direct = covers.locator('img[src$="' + ok + '"]').first();
  await expect.poll(() => direct.evaluate(img => img instanceof HTMLImageElement && img.naturalWidth > 1)).toBe(true);
  expect(proxies.some(path => path.endsWith(ok))).toBe(false);
  expect(new Set(proxies).size).toBe(proxies.length);
});


test('书架首页缓存保留搜索和分页入口', async ({ page }) => {
  // Visible covers can still mask dozens of font downloads triggered by mixed-language titles.
  const fonts = new Set<string>();
  page.on('request', request => {
    if (request.resourceType() === 'font') fonts.add(new URL(request.url()).pathname);
  });
  await page.goto('/bangumi');
  await expect(page.locator('html')).toHaveAttribute('data-light', /.+/);
  await page.evaluate(() => document.fonts.ready);
  expect(fonts.size).toBe(1);
  const audio = page.locator('audio');
  await audio.evaluate(el => (el.dataset.continuity = 'shelf'));
  const cards = page.locator('.shelf-grid article');
  const title = await cards.first().locator('h2').innerText();
  await page.getByRole('link', {name:'下一页'}).click();
  await expect(page).toHaveURL(/page=2/);
  await expect(cards.first().locator('h2')).not.toHaveText(title);
  await page.getByRole('searchbox').fill(title);
  await page.getByRole('button', {name:'搜索', exact:true}).click();
  await expect(page).toHaveURL(url => url.pathname === '/bangumi' && url.searchParams.get('q') === title && !url.searchParams.has('page'));
  await expect(cards.first().locator('h2')).toHaveText(title);
  await expect(audio).toHaveAttribute('data-continuity', 'shelf');
});


test('公开列表缓存只用于默认视图，查询参数仍会改变结果', async ({ request }) => {
  for (const [path, empty] of [
    ['/archive', '没有符合条件的文章'],
    ['/projects', '没有匹配的项目'],
    ['/friends', '暂时没有匹配的公开友链'],
  ]) {
    const regular = await request.get(path);
    const filtered = await request.get(path + '?q=no-such-title-925713');
    expect(regular.ok() && filtered.ok()).toBe(true);
    expect(await regular.text()).not.toContain(empty);
    expect(await filtered.text()).toContain(empty);
  }
  const essays = await request.get('/journal?type=essay');
  expect(await essays.text()).toMatch(/aria-current="page"[^>]*href="\/journal\?type=essay"|href="\/journal\?type=essay"[^>]*aria-current="page"/);
});

// The older fixture had no introductory paragraph, repeated H1, or music controls.
// The active portrait and song must follow a jump without taking over the page.
test('魔夜阅读保留题记，人物曲与目录同步，随文听原地播放且窄屏工具可达', async ({ page }) => {
  const db = new PrismaClient({ datasourceUrl: 'file:' + join(process.env.YUNYUE_TEST_INSTALL!, 'test.db').replaceAll('\\', '/') });
  const slug = 'mo-fa-shi-zhi-ye';
  const post = await db.post.create({ data: {
    title: '《魔法使之夜》', slug, published: true, coverImage: '/images/home-hero.webp',
    content: [
      '圣诞开场白', '# 《魔法使之夜》', '## 三位主人公', '### 苍崎青子（蒼崎青子）', '*CV：户松遥*',
      '第一段。'.repeat(100), '### 久远寺有珠（久遠寺有珠）', '*CV：花泽香菜*', '第二段。'.repeat(100),
      '### 静希草十郎（静希草十郎）', '*CV：小林裕介*', '第三段。'.repeat(60), '## 音乐',
      '- 《久遠寺有珠》\n- 《Five》\n- 《星が瞬くこんな夜に》', '第四段。'.repeat(280),
    ].join('\n\n'),
  } });
  try {
    await page.route('**/api/music/*', route => route.fulfill({json:route.request().url().includes('part=') ? {} : {url:'/studio-audio/study-1.wav'}}));
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/posts/' + slug);
    await expect(page.getByRole('heading',{level:1})).toHaveCount(1);
    await expect(page.locator('.reader-prose')).toContainText('圣诞开场白');
    // A successful response alone doesn't show whether the browser accepts the compact font.
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => [...document.fonts].some(face =>
      face.family.includes('YunYue Article') && face.status === 'loaded'))).toBe(true);
    await expect(page.getByRole('navigation', {name:'文章目录'}).getByText(post.title)).toHaveCount(0);
    await expect(page.locator('.letter-character')).toHaveCount(3);
    const alice = page.locator('.letter-character[data-palette=alice]');
    await alice.evaluate(el => scrollTo({ top: scrollY + el.getBoundingClientRect().top - 160, behavior:'instant' }));
    await expect(page.locator('.reader-directory [aria-current]')).toHaveText('久远寺有珠');
    await expect(page.locator('.listen-side')).toContainText('久遠寺有珠');
    await alice.getByRole('button', {name:'切换到久远寺有珠主题'}).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme','alice');
    const list = page.getByRole('list',{name:'随文听'});
    await expect(list.getByRole('button',{name:'播放《星が瞬くこんな夜に》'})).toBeVisible();
    await expect(list.getByText('《Five》').locator('button')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing', '');
    await page.evaluate(()=>document.fonts.ready);
    await list.evaluate(node=>node.scrollIntoView({behavior:'instant',block:'center'}));
    await expect(list).toBeInViewport({ratio:1});
    const before = await page.evaluate(()=>scrollY);
    await list.getByRole('button',{name:'播放《久遠寺有珠》'}).click();
    await expect.poll(()=>page.locator('audio').evaluate(el=>(el as HTMLAudioElement).currentTime)).toBeGreaterThan(.05);
    await expect(page).toHaveURL(/\/posts\/mo-fa-shi-zhi-ye$/);
    expect(await page.evaluate(()=>scrollY)).toBe(before);
    await list.getByRole('button',{name:'暂停《久遠寺有珠》'}).click();
    for (const width of [320,390,768]) {
      await page.setViewportSize({width,height:844});
      const tools = page.locator('.reader-tools');
      await expect(tools).toBeVisible();
      if (width === 320) {
        await page.evaluate(() => scrollBy({top:160,behavior:'instant'}));
        await expect(page.locator('.shell-header')).toHaveClass(/hide-on-read/);
        await expect.poll(() => page.locator('.reading-progress').evaluate(el=>el.getBoundingClientRect().top)).toBe(0);
      }
      expect(await tools.evaluate(el=>el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      await expect(alice.getByRole('button', {name:'播放《久遠寺有珠》'})).toBeVisible();
    }
  } finally {
    await db.post.delete({where:{id:post.id}});
    await db.$disconnect();
  }
});
