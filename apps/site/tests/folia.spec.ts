import { expect, test } from './browser';
import type { Page } from '@playwright/test';

const art = /^https:\/\/(?:p[1-4]\.music\.126\.net|imge\.kugou\.com)\//;

async function sample(page: Page, readable: boolean) {
  const requests = { cover: 0, media: 0, source: 0 };
  page.on('request', request => { if (request.resourceType() === 'media') requests.media++; });
  await page.route(art, route => {
    // Chromium also requests lock-screen artwork as "other" after playback starts.
    // Count the image fetches originating from the player and its backdrop.
    if (route.request().resourceType() === 'image') requests.cover++;
    return route.fulfill({
      path: 'public/images/home-hero.avif',
      contentType: 'image/avif',
      headers: { 'Access-Control-Allow-Origin': readable ? '*' : 'https://denied.invalid' },
    });
  });
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.has('part'))
      return route.fulfill({json:{
        original: '[0,4600]<0,1000,0>月<1000,3600,0>穿过窗棂\n[00:04.60]夜风轻轻地吹\n[00:08.00]归去',
        translation: '[00:00.00]Moonlight streams in',
      }});
    requests.source++;
    return route.fulfill({ json: { url: '/studio-audio/study-1.wav' } });
  });
  await page.goto('/music');
  await expect(page.locator('.scene-words').first()).toContainText('月穿过窗棂');
  return requests;
}

// The external hosts are blocked in the normal appearance matrix. A visible fallback
// there cannot prove the browser accepted the shaders or reused the decoded cover.
test('已缓存封面驱动三种着色器，预览和切换不会重复下载', async ({page}) => {
  const requests = await sample(page,true);
  const gpu = await page.evaluate(async () => {
    const {gpu} = navigator as Navigator & {gpu?: { requestAdapter(): Promise<unknown> }};
    return Boolean(await gpu?.requestAdapter());
  });
  test.skip(!gpu, '本机没有 WebGPU 适配器');
  const stage = page.getByRole('region',{name:'播放器'});
  const surface = stage.locator('.music-backdrop');
  await expect(surface).toHaveAttribute('data-renderer','folia');
  const canvas = surface.locator('.folia-surface canvas');
  await expect(canvas).toBeVisible();
  const pixels = await canvas.evaluate((el: HTMLCanvasElement) => el.width * el.height);
  expect(pixels).toBeGreaterThan(10000);
  expect(pixels).toBeLessThan(924000);
  await stage.getByRole('button',{name:'播放设置',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'播放设置'});
  await dialog.getByRole('tab',{name:'背景类型'}).click();
  for (const [label, file] of [['莫奈','monet'],['漫游','halftone-dots']]) {
    const received = page.waitForResponse(r => r.url().endsWith('/'+file+'.wgsl'));
    await dialog.getByRole('button',{name:label,exact:true}).click();
    expect((await received).ok()).toBe(true);
    await expect(surface).toHaveAttribute('data-renderer','folia');
    await expect(canvas).toHaveCount(1);
  }
  expect(requests).toEqual({cover:1,source:1,media:0});
  await page.keyboard.press('Escape');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(canvas).toHaveCount(0);
  await expect(stage.locator('.music-disc img')).toBeVisible();
});

// Simulate a CDN granting pixel access only to a different origin. The sleeve must still work,
// and the lyrics must be independent of the graphics device.
test('封面不允许读像素时仍显示原图，暂停拖动按音频时间重算莫奈发光', async ({page}) => {
  const requests = await sample(page,false);
  const stage = page.getByRole('region',{name:'播放器'});
  await expect.poll(()=>stage.locator('.music-disc img').evaluate((img: HTMLImageElement)=>img.naturalWidth)).toBeGreaterThan(0);
  await expect(stage.locator('.music-backdrop')).toHaveAttribute('data-renderer','fallback');
  await expect(stage.locator('.scene-words')).toHaveAttribute('data-motion-source','folia');
  const audio = page.locator('audio');
  expect(requests.cover).toBe(2);
  await stage.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio')!.currentTime > .05);
  await stage.getByRole('button',{name:'暂停播放',exact:true}).click();
  const pulse = () => stage.locator('[data-word]').first().evaluate(node =>
    Number.parseFloat(getComputedStyle(node).getPropertyValue('--pulse')));
  await audio.evaluate((node: HTMLAudioElement)=>{node.currentTime=1.18;});
  await expect.poll(pulse).toBeCloseTo(1,2);
  await audio.evaluate((node: HTMLAudioElement)=>{node.currentTime=.59;});
  await expect.poll(pulse).toBeCloseTo(.5,2);
  expect(requests.cover).toBe(2);
  await expect(audio).toHaveCount(1);
});
