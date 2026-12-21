import { expect, test } from './browser';

test('悬浮控制条在歌词下居中，切换歌单不断播，手机可拖动进度', async ({ page }) => {
  let lyricRequests = 0;
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.get('part') === 'lyrics') {
      lyricRequests++;
      return route.fulfill({json:{original:'[0,3000]<0,1500,0>微光<1500,1500,0>漫过窗台\n[3000,3000]<0,3000,0>下一句缓缓响起\n[00:06.00]夜色渐深',translation:'[00:00.00]Light through the window'}});
    }
    return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const player = page.getByRole('region',{name:'播放器'});
  const lyrics = player.getByRole('region',{name:'同步歌词'});
  await expect(lyrics).toContainText('微光漫过窗台');
  for (const size of [{width:1440,height:900},{width:768,height:900},{width:390,height:844}]) {
    await page.setViewportSize(size);
    const panel = (await player.boundingBox())!;
    const capsule = (await player.locator('.music-capsule').boundingBox())!;
    const progress = (await player.getByLabel('播放进度').boundingBox())!;
    const play = (await player.getByRole('button',{name:'播放',exact:true}).boundingBox())!;
    const text = (await lyrics.boundingBox())!;
    // Folia uses a 480px transport row. Mobile keeps the music page's side gutters.
    expect(capsule.width).toBeCloseTo(size.width === 390 ? 350 : 480, 0);
    expect(capsule.x + capsule.width / 2).toBeCloseTo(panel.x + panel.width / 2, 0);
    expect(progress.x).toBeGreaterThan(capsule.x);
    expect(progress.x + progress.width).toBeLessThan(capsule.x + capsule.width);
    expect(progress.width).toBeGreaterThan(180);
    expect(progress.y).toBeGreaterThanOrEqual(text.y + text.height - 1);
    expect(play.y + play.height).toBeLessThan(size.height);
    expect(text.height).toBeGreaterThan(230);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  }
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime>.1);
  const before = await page.evaluate(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime);
  await player.getByRole('tab',{name:'歌单',exact:true}).click();
  await expect(player.getByRole('searchbox',{name:'查找歌单'})).toBeVisible();
  await player.getByRole('tab',{name:'歌词',exact:true}).click();
  await expect(lyrics).toBeVisible();
  expect(lyricRequests).toBe(1);
  expect(await page.locator('audio').count()).toBe(1);
  await expect.poll(()=>page.evaluate(()=>document.querySelector<HTMLAudioElement>('audio')!.currentTime)).toBeGreaterThan(before);
  await player.getByRole('button',{name:'暂停播放'}).click();
  const bar = (await player.getByLabel('播放进度').boundingBox())!;
  const y = bar.y + bar.height / 2;
  await page.mouse.move(bar.x + bar.width * .2, y);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.width * .5, y, {steps: 6});
  await page.mouse.up();
  await expect.poll(() => page.locator('audio').evaluate((a: HTMLAudioElement) => a.currentTime / a.duration)).toBeCloseTo(.5, 2);
});

test('莫奈普通视图按原版 46% 焦点排版，邻句可定位，保留译文与逐字扫色', async ({ page }) => {
  await page.route('**/api/music/*', async route => {
    const url = new URL(route.request().url());
    return route.fulfill({json: url.searchParams.get('part') === 'lyrics'
      ? {original:'[0,3000]<0,1500,0>第一<1500,1500,0>句\n[00:03.00]第二句\n[00:06.00]第三句',translation:'[00:00.00]First line'}
      : {url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const panel=page.getByRole('region',{name:'同步歌词'});
  const current=panel.locator('[aria-current="true"]');
  // Folia monetRailLayout.ts anchors the active line at 46%. Fullscreen has its own centring test.
  const focusError = () => current.evaluate(el => {
    const r = el.getBoundingClientRect(), box = el.parentElement!.getBoundingClientRect();
    return Math.abs(r.top + r.height / 2 - box.top - box.height * .46);
  });
  await expect(current).toContainText('第一句');
  await expect.poll(focusError).toBeLessThan(3);
  await expect(current.locator('small')).toHaveText('First line');
  await expect(current.locator('.sung-word')).toHaveCount(3);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!.currentTime>0.1);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'暂停播放'}).click();
  await panel.getByRole('button',{name:'第二句',exact:true}).click();
  await expect(current).toContainText('第二句');
  await panel.getByRole('button',{name:'第三句',exact:true}).click();
  await expect(current).toContainText('第三句');
  await expect.poll(focusError).toBeLessThan(3);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(focusError).toBeLessThan(3);
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(current).toHaveCSS('transition-duration','0s');
});

test('已确认器乐直接返回纯音乐，未知空歌词和加载失败不会被误标', async ({page,request})=>{
  const pure=await request.get('/api/music/netease%3A501638?part=lyrics');
  expect(pure.ok()).toBeTruthy();expect((await pure.json()).original).toBe('[00:00.00]纯音乐');
  const vocal=await request.get('/api/music/netease%3A501886?part=lyrics');
  expect((await vocal.json()).original).not.toContain('纯音乐');
  let kind='pure';
  await page.route('**/api/music/*',async route=>{
    if(new URL(route.request().url()).searchParams.get('part')!=='lyrics')return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
    if(kind==='error')return route.fulfill({status:502,json:{error:'unavailable'}});
    return route.fulfill({json:{original:kind==='pure'?'[00:00.00]作曲：测试\n[00:05.00]纯音乐，请欣赏':''}});
  });
  for(const state of ['pure','empty','error']){
    kind=state;await page.goto('/music');
    const panel=page.getByRole('region',{name:'同步歌词'});
    await expect(panel.getByText(state==='pure'?'纯音乐':state==='empty'?'暂时没有同步歌词':'歌词暂时无法加载。',{exact:true})).toBeVisible();
    if(state!=='pure')await expect(panel.getByText('纯音乐',{exact:true})).toHaveCount(0);
  }
});


// A 200 response with no timed text previously stayed in the player cache.
// Retrying it must replace the empty result without restarting the audio.
test('空歌词可以重新获取，恢复后切换歌单和歌词不再重复请求', async ({page}) => {
  let requests = 0;
  await page.route('**/api/music/*', route => {
    if (!new URL(route.request().url()).searchParams.has('part'))
      return route.fulfill({ json: { url: '/studio-audio/study-1.wav' } });
    const original = ++requests === 1 ? '' : '[0,2000]<0,600,0>晨<600,800,0>风';
    return route.fulfill({ json: { original, translation: '', romaji: '' } });
  });
  await page.goto('/music');
  const panel = page.getByRole('region', { name: '同步歌词' });
  await expect(panel.getByText('暂时没有同步歌词')).toBeVisible();
  const retry = panel.getByRole('button', { name: '重试' });
  await expect(retry).toBeVisible({ timeout: 2500 });
  await retry.click();
  await expect(panel.locator('[aria-current]')).toContainText('晨风');
  const player = page.getByRole('region', { name: '播放器' });
  await player.getByRole('tab', { name: '歌单' }).click();
  await player.getByRole('tab', { name: '歌词' }).click();
  await expect(panel.locator('[aria-current]')).toContainText('晨风');
  expect(requests).toBe(2);
  expect(await page.locator('audio').evaluate(a => (a as HTMLAudioElement).paused)).toBe(true);
});

test('逐字和换句读取媒体时钟，不依赖 timeupdate，暂停后停止动画',async({page})=>{
 await page.route('**/api/music/*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.get('part')==='lyrics'
   ?{original:'[0,3000]<0,1500,0>第一<1500,1500,0>句\n[3000,2000]<0,2000,0>第二句\n[00:06.00]第三句'}:{url:'/studio-audio/study-1.wav'}}));
 await page.goto('/music');
 const panel=page.getByRole('region',{name:'同步歌词'});await expect(panel.locator('[aria-current]')).toContainText('第一句');
 await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector<HTMLAudioElement>('audio')!.paused);
 await page.evaluate(()=>{
   const audio=document.querySelector<HTMLAudioElement>('audio')!;
   Object.defineProperty(audio,'currentTime',{configurable:true,get:()=>Number(audio.dataset.testClock||'0.375')});
   audio.addEventListener('timeupdate',e=>e.stopImmediatePropagation(),true);
 });
 await expect.poll(()=>panel.locator('.sung-word').first().evaluate(el=>parseFloat((el as HTMLElement).style.getPropertyValue('--character-progress')))).toBeCloseTo(50,1);
 // A single midpoint could pass while every other high-refresh frame repeated.
 // Advance the media and display clocks by one 120 Hz interval per frame.
 const fills=await page.evaluate(async()=>{
   const audio=document.querySelector('audio')!;
   const char=document.querySelector<HTMLElement>('.scene-words [data-character]')!;
   const native=window.requestAnimationFrame;
   const start=performance.now()+100;
   let last=-1,step=0,driving=true;
   window.requestAnimationFrame=callback=>native(stamp=>{
     // The last queued callback must not overwrite the following seek.
     if(!driving)return callback(stamp);
     if(last!==stamp){
       last=stamp;
       step++;
       audio.dataset.testClock=String(.375+step/120);
     }
     callback(start+step*1000/120);
   });
   const values:number[]=[];
   try {
     // The first callback still belongs to the previous frame clock.
     await new Promise(requestAnimationFrame);
     for(let i=0;i<7;i++){
       await new Promise(requestAnimationFrame);
       values.push(parseFloat(char.style.getPropertyValue('--character-progress')));
     }
   } finally {driving=false;window.requestAnimationFrame=native;}
   return values;
 });
 expect(fills.slice(1).every((fill,i)=>fill>fills[i])).toBe(true);
 await page.evaluate(()=>{document.querySelector<HTMLAudioElement>('audio')!.dataset.testClock='3.05';});
 await expect(panel.locator('[aria-current]')).toContainText('第二句');
 await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'暂停播放'}).click();
 await expect(panel.locator('.lyric-scene')).toHaveAttribute('data-moving','false');
 const fill=await panel.locator('.sung-word').first().getAttribute('style');
 await page.waitForTimeout(150);
 expect(await panel.locator('.sung-word').first().getAttribute('style')).toBe(fill);
});
