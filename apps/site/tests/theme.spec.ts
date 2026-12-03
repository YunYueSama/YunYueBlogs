import { expect, test } from './browser';

test('角色主题窗口复用内嵌预览，连续换色以最后一次选择为准', async ({ page }) => {
  const portraits: string[] = [];
  page.on('request', (request) => {
    if (/\/images\/robin\/[^/]+-mini-/.test(request.url())) portraits.push(request.url());
  });
  await page.goto('/');
  // The restored page quote owns one lazy portrait; the picker uses embedded thumbnails.
  expect(portraits.every(url => /aoko-mini-/.test(url))).toBe(true);
  const dialog = page.getByRole('dialog', { name: '角色主题' });
  let firstImages: Awaited<ReturnType<typeof dialog.elementHandles>> | undefined;
  for (let visit = 0; visit < 3; visit++) {
    // A later load event can hide a blank first frame; sample as soon as the browser presents the dialog.
    const firstFrame = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const panel = document.querySelector<HTMLDialogElement>('.theme-dialog')!;
      const frame = () => {
        if (!panel.open) { requestAnimationFrame(frame); return; }
        const images = [...panel.querySelectorAll('img')];
        resolve(images.length === 3 && images.every((img) => img.complete && img.naturalWidth === 80)
          && getComputedStyle(panel).opacity === '1');
      };
      requestAnimationFrame(frame);
      document.querySelector<HTMLButtonElement>('button[aria-label="切换角色主题"]')!.click();
    }));
    expect(firstFrame).toBe(true);
    if (!firstImages) firstImages = await dialog.locator('img').elementHandles();
    for (const image of firstImages) expect(await image.evaluate((node) => node.isConnected)).toBe(true);
    if (visit < 2) await dialog.getByRole('button', { name: '关闭' }).click();
  }
  // The restored page quote owns one lazy portrait; the picker uses embedded thumbnails.
  expect(portraits.every(url => /aoko-mini-/.test(url))).toBe(true);
  await dialog.getByRole('button', { name: /久远寺有珠/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'alice');
  await page.locator('.theme-strip').evaluate((strip) => {
    strip.querySelector<HTMLButtonElement>('[data-palette="aoko"]')!.click();
    strip.querySelector<HTMLButtonElement>('[data-palette="soujuurou"]')!.click();
  });
  await expect(page.locator('.theme-strip [data-palette="soujuurou"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.locator('html')).not.toHaveAttribute('data-theme-changing', '');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'soujuurou');
});

test('降低动态与透明度时使用实底导航和即时换色', async ({ page }) => {
  const browser = await page.context().newCDPSession(page);
  await browser.send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-reduced-motion', value: 'reduce' },
      { name: 'prefers-reduced-transparency', value: 'reduce' },
    ],
  });
  await page.goto('/');
  await expect(page.locator('.shell-header')).toHaveCSS('backdrop-filter', 'none');
  const headerColor = await page
    .locator('.shell-header')
    .evaluate((node) => getComputedStyle(node).backgroundColor);
  expect(headerColor).toMatch(/^rgb\(/);
  await page.getByRole('button', { name: '切换角色主题' }).click();
  const dialog = page.getByRole('dialog', { name: '角色主题' });
  await expect(dialog).toHaveCSS('animation-name', 'none');
  await dialog.getByRole('button', { name: /久远寺有珠/ }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'alice');
  expect(await page.locator('html').getAttribute('data-theme-changing')).toBeNull();
});
