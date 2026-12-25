import { expect, test } from './browser';
import sharp from 'sharp';

const scenes = /\/manor\/(aoko-twilight|alice-window|souju-official)-/;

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
  await expect.poll(sizes).toEqual([485, 723, 480]);
  expect(requests).toHaveLength(3);
  await page.getByRole('button', { name: '切换角色主题' }).click();
  await expect(panel).toBeVisible();
  expect(await sizes()).toEqual([485, 723, 480]);
  expect(requests).toHaveLength(3);
});

test('省流量时按需加载，角色主题窗口复用预览，连续换色以最后一次选择为准', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true } });
  });
  // A decoded but unrelated avatar also passed the old first-frame check. Hold back
  // the large scenes and verify the same portrait framing on every visit.
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const requests: string[] = [];
  await page.route(scenes, async route => {
    requests.push(route.request().url());
    await blocked;
    if (route.request().url().includes('souju-official')) await route.abort();
    else await route.continue();
  });
  const portraits: string[] = [];
  page.on('request', (request) => {
    if (/\/images\/robin\/[^/]+-mini-/.test(request.url())) portraits.push(request.url());
  });
  await page.goto('/');
  // Both the bookmark and the picker should reuse the same portrait.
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
          Math.abs(img.naturalWidth / img.naturalHeight - [1213/1600,1084/960,750/1000][i]) < 0.01)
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
    await expect.poll(() => visible.evaluateAll(nodes => nodes.map(node => (node as HTMLImageElement).naturalWidth))).toEqual([485, 723, 132]);
    await expect(visible.last()).toHaveAttribute('src', /^data:image\/webp/);
    if (!firstImages) firstImages = await visible.elementHandles();
    expect(requests).toHaveLength(3);
    for (const image of firstImages) expect(await image.evaluate((node) => node.isConnected)).toBe(true);
    if (visit < 2) await dialog.getByRole('button', { name: '关闭' }).click();
  }
  // Both the bookmark and the picker should reuse the same portrait.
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

// The exterior opacity alone misses a cropped lamp, a misplaced shade or a blanket dimmer.
test('关灯熄灭书房的台灯，人物转暗但留住雪光，开灯后还原', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(new Date(2026, 11, 24, 23));
  const requests: string[] = [];
  page.on('request', request => {
    if (request.url().includes('/manor/study-')) requests.push(request.url());
  });
  await page.goto('/');
  const picture = page.locator('.study-hero picture');
  const lamp = page.getByRole('switch', { name: '洋馆窗灯' });
  const light = async () => {
    const pixels = await sharp(await picture.screenshot())
      .greyscale().resize(100, 100, { fit: 'fill' }).raw().toBuffer();
    // Average a small patch so one dark hair or a glass edge cannot decide the result.
    function at(x: number, y: number) {
      let brightness = 0;
      for (let row = y - 2; row <= y + 2; row++)
        for (let col = x - 2; col <= x + 2; col++) brightness += pixels[row * 100 + col];
      return brightness / 25;
    }
    return { shade: at(7, 34), window: at(22, 18), face: at(57, 31) };
  };
  for (const [width, height] of [[1500, 1000], [860, 960], [390, 844]]) {
    await page.setViewportSize({ width, height });
    await picture.locator('img').evaluate((image: HTMLImageElement) => image.decode());
    const on = await light();
    const count = requests.length;
    await lamp.click();
    const off = await light();
    expect(on.shade).toBeGreaterThan(160);
    expect(off.shade).toBeLessThan(on.shade * 0.45);
    expect(off.face).toBeLessThan(on.face * 0.86);
    expect(off.window).toBeGreaterThan(on.window * 0.54);
    await lamp.press('Space');
    expect((await light()).shade).toBeCloseTo(on.shade, -1);
    expect(requests).toHaveLength(count);
  }
});

test('首页只保留雪夜灯光开关，反复切换不重载图片，环境偏好刷新后生效', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 24, 23));
  const files: string[] = [];
  page.on('request', request => {
    if (/\/manor\/(lit|night)-.*\.avif/.test(request.url())) files.push(request.url());
  });
  await page.goto('/');
  const night = page.locator('.snow-night');
  const lamp = night.getByRole('switch', { name: '洋馆窗灯' });
  await expect(night.locator('button')).toHaveCount(1);
  await expect(lamp).toBeChecked();
  await expect.poll(() => night.locator('img').evaluateAll(nodes =>
    nodes.every(img => (img as HTMLImageElement).naturalWidth > 0))).toBe(true);
  await lamp.click();
  await expect(night.locator('img').last()).toHaveCSS('opacity','0');
  await lamp.press('Space');
  await expect(night.locator('img').last()).toHaveCSS('opacity','1');
  expect(files).toHaveLength(2);
  await expect(page.locator('.study-book')).toHaveAttribute('href','/bangumi');
  await expect(page.locator('.study-frame')).toHaveAttribute('href','/photowall');
  await expect(page.locator('.study-record')).toHaveAttribute('href','/music');
  await expect(page.locator('html')).toHaveAttribute('data-christmas', '');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'late');
  await page.getByRole('button', { name: '切换角色主题' }).click();
  await page.getByRole('switch', { name: '环境动效' }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-still', '');
  expect(await page.locator('.study-window').evaluate(node => getComputedStyle(node,'::before').animationName)).toBe('none');
  await page.clock.setFixedTime(new Date(2026, 6, 7, 12));
  await page.reload();
  await expect(page.getByLabel('魔夜角色语录')).toContainText('生日书签 · 苍崎青子');
});
