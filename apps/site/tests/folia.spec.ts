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

// A valid scene name did not mean the canvas was visible, or that the pen was running.
test('减少透明度保留音乐画面与雾笺笔画，减少动态保留静态画面', async ({page}) => {
  const cdp = await page.context().newCDPSession(page);
  const reduced = {name:'prefers-reduced-transparency', value:'reduce'};
  await cdp.send('Emulation.setEmulatedMedia', {features:[reduced]});
  const requests = await sample(page, true);
  const surface = page.locator('.music-backdrop');
  await expect(surface).toBeVisible();
  await page.getByRole('button',{name:'播放设置',exact:true}).click();
  const dialog = page.getByRole('dialog',{name:'播放设置'});
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  await dialog.getByRole('button',{name:'雾笺',exact:true}).click();
  const ink = surface.locator('canvas.mist-glass[data-ready]');
  await expect(ink).toBeVisible();
  await expect(page.locator('.scene-word').first()).toBeHidden();
  await cdp.send('Emulation.setEmulatedMedia', {features:[reduced,{name:'prefers-reduced-motion',value:'reduce'}]});
  await expect(surface.locator('.street-lights')).toBeVisible();
  await expect(surface.locator('.folia-surface, .mist-glass[data-ready]')).toHaveCount(0);
  await expect(page.locator('.scene-word').first()).toBeVisible();
  await cdp.send('Emulation.setEmulatedMedia', {features:[reduced]});
  await expect(ink).toBeVisible();
  await dialog.getByRole('button',{name:'莫奈',exact:true}).click();
  await dialog.getByRole('tab',{name:'背景类型'}).click();
  for (const name of ['通用','莫奈','漫游','隐现','空']) {
    await dialog.getByRole('button',{name,exact:true}).click();
    await expect(surface).toHaveAttribute('data-moving','true');
    await expect(surface.locator('canvas:visible').first()).toBeVisible();
  }
  await cdp.send('Emulation.setEmulatedMedia', {features:[reduced,{name:'forced-colors',value:'active'}]});
  await expect(surface).toBeHidden();
  await expect(surface.locator('.folia-surface')).toHaveCount(0);
  expect(requests).toEqual({cover:1,source:1,media:0});
});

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

// The original checks covered overlap only. A spanning square sleeve could
// squeeze a 468px rail to 171px and still leave a gap between the two lines.
test('莫奈保留完整歌词区，封面可拖动、复位，设置不显示源码入口', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  const requests = await sample(page,true);
  const stage = page.getByRole('region',{name:'播放器'});
  const rail = stage.getByRole('region',{name:'同步歌词'});
  const cover = stage.locator('.music-disc');
  const handle = stage.getByRole('slider',{name:'封面水平位置'});
  const start = (await cover.boundingBox())!;
  expect((await rail.boundingBox())!.height).toBeCloseTo(468,0);
  const grip = (await handle.boundingBox())!;
  await page.mouse.move(grip.x+15,grip.y+36);
  await page.mouse.down();
  await page.mouse.move(grip.x-90,grip.y+36,{steps:6});
  await page.mouse.up();
  await expect.poll(async()=>start.x-(await cover.boundingBox())!.x).toBeCloseTo(105,0);
  await page.reload();
  await expect.poll(async()=>start.x-(await cover.boundingBox())!.x).toBeCloseTo(105,0);
  await handle.press('End');
  await expect.poll(async()=>(await cover.boundingBox())!.x).toBeCloseTo(start.x,0);
  await stage.getByRole('button',{name:'播放设置',exact:true}).click();
  await expect(page.getByRole('dialog',{name:'播放设置'})).not.toContainText(/Folia|源码|许可/);
  expect(requests.media).toBe(0);
});

// A page with a hidden play button used to keep receiving pointer events
// from the glass, making the first hover after collapse impossible to use.
test('播放条随悬停展开，预览不切歌，收起时播放继续', async ({page}) => {
  await page.setViewportSize({width:1440,height:900});
  const requests = await sample(page,true);
  const stage = page.getByRole('region',{name:'播放器'});
  const capsule = stage.locator('.music-capsule');
  const width = async () => (await capsule.locator('.capsule-glass').boundingBox())!.width;
  await stage.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio')!.currentTime > .03);
  await page.mouse.move(20,200);
  await expect.poll(width).toBeCloseTo(288,0);
  const song = await stage.locator('h2').textContent();
  await capsule.hover();
  await expect.poll(width).toBeCloseTo(480,0);
  await stage.getByRole('button',{name:'下一首'}).hover();
  await expect(stage.locator('.track-navigator')).toHaveAttribute('data-preview','true');
  await expect(stage.locator('h2')).toHaveText(song!);
  await stage.getByRole('button',{name:'暂停播放'}).click();
  expect(await page.locator('audio').evaluate((node:HTMLAudioElement)=>node.paused)).toBe(true);
  expect(requests.media).toBe(1);
  await expect(page.locator('audio')).toHaveCount(1);
});

// Checking the subtitle box alone misses a translation painted far beneath
// the ring or frozen at its old angle after a paused seek.
test('回环短译文随原文转动，暂停拖动后仍同步，减少动态时恢复横排', async ({page}) => {
  await page.setViewportSize({width:1440, height:900});
  await sample(page,true);
  const stage = page.getByRole('region',{name:'播放器'});
  await stage.getByRole('button',{name:'播放设置'}).click();
  await page.getByRole('dialog',{name:'播放设置'}).getByRole('button',{name:'回环', exact:true}).click();
  await page.keyboard.press('Escape');
  const subtitle = stage.locator('.scene-translation');
  await expect(subtitle).toHaveText('Moonlight streams in');
  const line = stage.locator('.scene-words');
  const main = line.locator('[data-character]').nth(2);
  const sub = subtitle.locator('span').nth(10);
  const y = async () => (await sub.boundingBox())!.y;
  await expect(line).toHaveAttribute('data-motion-source','folia');
  await stage.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio')!.currentTime > .05);
  await stage.getByRole('button',{name:'暂停播放'}).click();
  const seek = (value:number) => page.locator('audio').evaluate((a:HTMLAudioElement, t)=>{a.currentTime=t;},value);
  await seek(.4);
  await expect.poll(() => page.locator('audio').evaluate((a: HTMLAudioElement)=>a.seeking)).toBe(false);
  const start = await y();
  await seek(2.7);
  await expect.poll(async()=>Math.abs((await y()) - start)).toBeGreaterThan(30);
  const a = (await main.boundingBox())!, b = (await sub.boundingBox())!;
  expect(Math.hypot(a.x+a.width/2-b.x-b.width/2, a.y+a.height/2-b.y-b.height/2)).toBeLessThan(115);
  await page.setViewportSize({width:390,height:844});
  await expect(subtitle).toHaveText('Moonlight streams in');
  await expect.poll(() => subtitle.evaluate(el => {
    const area = el.closest('.lyric-scene')!.getBoundingClientRect();
    return [...el.querySelectorAll('span')].every(node => {
      const box = node.getBoundingClientRect();
      return box.left >= area.left && box.right <= area.right && box.top >= area.top && box.bottom <= area.bottom;
    });
  })).toBe(true);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(subtitle.locator('span')).toHaveCount(0);
  await expect(subtitle).toHaveText('Moonlight streams in');
  await expect(main).toHaveCSS('transform','none');
  await expect(main).toHaveCSS('filter','none');
});
