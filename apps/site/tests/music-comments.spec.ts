import { expect, test } from '@playwright/test';

test('电台评论进入视区才取源，可切换排序、翻页、重试并显示原平台表情', async ({ page }) => {
  const requests: string[] = [];
  let kugouFailed = false;
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/music/*', (route) =>
    route.fulfill({
      json:
        new URL(route.request().url()).searchParams.get('part') === 'lyrics'
          ? { original: '[00:01]第一行' }
          : { url: '/studio-audio/study-1.wav' },
    }),
  );
  await page.route('**/api/music-comments?**', (route) => {
    const query = new URL(route.request().url()).searchParams;
    const source = query.get('source') || 'netease';
    const number = Number(query.get('page'));
    requests.push(source + '-' + number);
    if (source === 'kugou' && !kugouFailed) {
      kugouFailed = true;
      return route.fulfill({ status: 502, json: { message: '该来源暂时无法读取。' } });
    }
    const row = {
      id: 'h',
      name: '听友',
      avatar: '/brand/favicon.png',
      date: '2026-12-03',
      text: '喜欢这段[爱心]',
      likes: 12,
    };
    return route.fulfill({
      json: {
        source,
        total: 24,
        hot: [row],
        latest: [{ ...row, id: 'l' + number, text: '听到第' + number + '页' }],
        more: number === 1,
        link: source === 'kugou' ? 'https://www.kugou.com/' : 'https://music.163.com/',
      },
    });
  });
  await page.goto('/music');
  await expect(page.getByRole('tab', { name: '歌词', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  expect(requests).toEqual([]);
  const area = page.getByRole('region', { name: '歌曲评论' });
  await area.scrollIntoViewIfNeeded();
  await expect(area.getByText('听友', { exact: true })).toBeVisible();
  await expect(area.locator('.comment-author img')).toHaveAttribute('src', '/brand/favicon.png');
  await expect(area.locator('.comment-emote')).toHaveAttribute(
    'src',
    /^\/images\/emotes\/netease\/.+\.png$/,
  );
  await area.getByRole('combobox', { name: '评论排序' }).click();
  await page.getByRole('option', { name: '最新评论' }).click();
  await expect(area.getByText('听到第1页')).toBeVisible();
  expect(requests).toEqual(['netease-1']);
  await area.getByRole('button', { name: '下一页' }).click();
  await expect(area.getByText('听到第2页')).toBeVisible();
  await area.getByRole('combobox', { name: '评论来源' }).click();
  await page.getByRole('option', { name: '酷狗音乐' }).click();
  await expect(area.getByText('该来源暂时无法读取。')).toBeVisible();
  await area.getByRole('button', { name: '重新加载' }).click();
  await expect(area.getByText('酷狗音乐 · 24 条评论')).toBeVisible();
  await expect(area.getByText('听到第1页')).toBeVisible();
  expect(requests).toEqual(['netease-1', 'netease-2', 'kugou-1', 'kugou-1']);
});
