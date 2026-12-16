import { expect, test } from './browser';

const scenes = /\/images\/mahoyo\/(aoko-twilight|alice-window|souju-classmates-official)-/;

// Checking idle preload alone missed the three large requests racing the first audio buffer.
test('首页等待音源时让出带宽，暂停后补齐角色场景', async ({ page }) => {
  const images: string[] = [];
  page.on('request', request => {
    if (scenes.test(request.url())) images.push(request.url());
  });
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/music/*', async route => {
    await pending;
    await route.fulfill({ json: { url: '/studio-audio/study-1.wav' } });
  });
  await page.clock.install();
  await page.goto('/');
  const play = page.locator('.home-radio .radio-play');
  try {
    await play.click();
    await expect(play).toHaveAccessibleName('暂停播放');
    await page.clock.fastForward(2100);
    await page.evaluate(() => new Promise<void>(resolve => requestIdleCallback(() => resolve())));
    expect(images).toHaveLength(0);
    await play.click();
  } finally {
    release();
  }
  await expect.poll(() => images.length).toBe(3);
});

// The original first-frame checks clicked immediately and missed missing idle loads.
test('页面空闲时解码三张角色场景图，首次打开不再请求', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (scenes.test(request.url())) requests.push(request.url());
  });
  await page.goto('/');
  const panel = page.locator('.theme-dialog');
  await expect(panel).not.toBeVisible();
  const sizes = () => panel.locator('img:not([hidden])').evaluateAll(nodes =>
    nodes.map(node => (node as HTMLImageElement).naturalWidth),
  );
  await expect.poll(sizes).toEqual([1213, 1084, 1600]);
  expect(requests).toHaveLength(3);
  await page.getByRole('button', { name: '切换角色主题' }).click();
  await expect(panel).toBeVisible();
  expect(await sizes()).toEqual([1213, 1084, 1600]);
  expect(requests).toHaveLength(3);
});

test('省流量时按需加载，角色主题窗口复用预览，连续换色以最后一次选择为准', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  // A decoded but unrelated avatar also passed the old first-frame check. Hold back
  // the large scenes and verify the original portrait, square and landscape crops.
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const requests: string[] = [];
  await page.route(scenes, async route => {
    requests.push(route.request().url());
    await blocked;
    if (route.request().url().includes('souju-classmates')) await route.abort();
    else await route.continue();
  });
  const portraits: string[] = [];
  page.on('request', (request) => {
    if (/\/images\/robin\/[^/]+-mini-/.test(request.url())) portraits.push(request.url());
  });
  await page.goto('/');
  // The restored page quote owns one lazy portrait; the picker uses embedded thumbnails.
  expect(portraits.every(url => /aoko-mini-/.test(url))).toBe(true);
  await page.evaluate(() => new Promise<void>(resolve => requestIdleCallback(() => resolve())));
  expect(requests).toHaveLength(0);
  const dialog = page.getByRole('dialog', { name: '角色主题' });
  let firstImages: Awaited<ReturnType<typeof dialog.elementHandles>> | undefined;
  const visible = dialog.locator('img:not([hidden])');
  for (let visit = 0; visit < 3; visit++) {
    // A later load event can hide a blank first frame; sample as soon as the browser presents the dialog.
    const firstFrame = await page.evaluate(() => new Promise<boolean>((resolve) => {
      const panel = document.querySelector<HTMLDialogElement>('.theme-dialog')!;
      const frame = () => {
        if (!panel.open) { requestAnimationFrame(frame); return; }
        const images = [...panel.querySelectorAll<HTMLImageElement>('img:not([hidden])')];
        resolve(images.length === 3 && images.every((img,i) => img.naturalWidth > 100 &&
          Math.abs(img.naturalWidth / img.naturalHeight - [1213/1600,1084/960,1600/900][i]) < 0.01)
          && getComputedStyle(panel).opacity === '1');
      };
      requestAnimationFrame(frame);
      document.querySelector<HTMLButtonElement>('button[aria-label="切换角色主题"]')!.click();
    }));
    expect(firstFrame).toBe(true);
    if (!firstImages) {
      await expect.poll(()=>requests.length).toBe(3);
      release();
    }
    await expect.poll(() => visible.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([1213, 1084, 313]);
    await expect(visible.last()).toHaveAttribute('src', /^data:image\/webp/);
    if (!firstImages) firstImages = await visible.elementHandles();
    expect(requests).toHaveLength(3);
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

// Solid controls used to hide the entire page wash and every character's artwork.
test('减少透明度保留三套角色背景，玻璃效果可以单独恢复', async ({ page }) => {
  const cdp = await page.context().newCDPSession(page);
  const reduced = { name: 'prefers-reduced-transparency', value: 'reduce' };
  await cdp.send('Emulation.setEmulatedMedia', { features: [reduced] });
  await page.goto('/');
  const header = page.locator('.shell-header');
  const open = page.getByRole('button', { name: '切换角色主题' });
  const dialog = page.getByRole('dialog', { name: '角色主题' });
  const glass = dialog.getByRole('switch', { name: '玻璃效果' });
  const wash = () => page.evaluate(() => {
    const light = getComputedStyle(document.body, '::before');
    return light.display === 'none' ? 'none' : light.backgroundImage;
  });
  const washes = new Set<string>();
  for (const id of ['aoko', 'alice', 'soujuurou']) {
    await page.locator('.theme-strip [data-palette="' + id + '"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
    const background = await wash();
    expect(background).toContain('gradient');
    washes.add(background);
    expect(await page.locator('.study-lead').evaluate(node =>
      getComputedStyle(node, '::before').content)).not.toBe('none');
  }
  expect(washes.size).toBe(3);
  await expect(header).toHaveCSS('backdrop-filter', 'none');
  await open.click();
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  await glass.click();
  await expect(dialog).toHaveCSS('backdrop-filter', /blur/);
  await page.reload();
  await expect(header).toHaveCSS('backdrop-filter', /blur/);
  await cdp.send('Emulation.setEmulatedMedia', { features: [reduced, { name: 'forced-colors', value: 'active' }] });
  await expect(header).toHaveCSS('backdrop-filter', 'none');
  expect(await wash()).toBe('none');
  await cdp.send('Emulation.setEmulatedMedia', { features: [reduced] });
  await open.click();
  await expect(glass).toBeChecked();
  await glass.click();
  await page.reload();
  await expect(header).toHaveCSS('backdrop-filter', 'none');
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ ...reduced, value: 'no-preference' }] });
  await expect(header).toHaveCSS('backdrop-filter', /blur/);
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
