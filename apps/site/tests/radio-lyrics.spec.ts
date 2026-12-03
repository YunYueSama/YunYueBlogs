import { expect, test } from './browser';

test('手动浏览歌词不显示跟随按钮，最后一次滚动三秒后自动平滑回到当前句', async ({ page }) => {
  await page.route('**/api/music/*', route => route.fulfill({json:
    new URL(route.request().url()).searchParams.get('part') === 'lyrics'
      ? {original:'[00:00.00]当前这一句\n[00:10.00]往后的第一句\n[00:20.00]往后的第二句\n[00:30.00]往后的第三句\n[00:40.00]最后一句'}
      : {url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  const panel = page.getByRole('region',{name:'同步歌词'});
  const current = panel.locator('[aria-current="true"]');
  const distance = () => current.evaluate(el => {
    const row=el.getBoundingClientRect(), viewport=el.parentElement!.getBoundingClientRect();
    return Math.abs(row.top+row.height/2-viewport.top-viewport.height/2);
  });
  await expect.poll(distance).toBeLessThan(3);
  await panel.hover();
  await page.mouse.wheel(0,120);
  await expect.poll(distance).toBeGreaterThan(80);
  await expect(panel.getByRole('button',{name:'跟随播放'})).toHaveCount(0);
  await page.waitForTimeout(1500);
  await page.mouse.wheel(0,100);
  await page.waitForTimeout(2100);
  expect(await distance()).toBeGreaterThan(80);
  await expect.poll(distance,{timeout:1500,intervals:[100]}).toBeLessThan(3);
});

test('合并面板共享全宽进度区，手机首屏保留歌词和播放控制，切换歌单不打断播放', async ({ page }) => {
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
    const progress = (await player.getByLabel('播放进度').boundingBox())!;
    const play = (await player.getByRole('button',{name:'播放',exact:true}).boundingBox())!;
    const text = (await lyrics.boundingBox())!;
    expect(progress.width).toBeGreaterThan(panel.width * .8);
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
});

test('旧版歌词居中并突出当前句，首末句可定位，保留译文与逐字扫色', async ({ page }) => {
  await page.route('**/api/music/*', async route => {
    const url = new URL(route.request().url());
    return route.fulfill({json: url.searchParams.get('part') === 'lyrics'
      ? {original:'[0,3000]<0,1500,0>第一<1500,1500,0>句\n[00:03.00]第二句\n[00:06.00]第三句',translation:'[00:00.00]First line'}
      : {url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const panel=page.getByRole('region',{name:'同步歌词'});
  const current=panel.locator('[aria-current="true"]');
  const centered=()=>current.evaluate(el=>{const r=el.getBoundingClientRect(),box=el.parentElement!.getBoundingClientRect();return Math.abs(r.top+r.height/2-box.top-box.height/2);});
  await expect(current).toContainText('第一句');
  await expect.poll(centered).toBeLessThan(3);
  await expect(current.locator('small')).toHaveText('First line');
  await expect(current.locator('.sung-word')).toHaveCount(3);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!.currentTime>0.1);
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'暂停播放'}).click();
  await panel.getByRole('button',{name:'第三句',exact:true}).click();
  await expect(current).toContainText('第三句');
  await expect.poll(centered).toBeLessThan(3);
  await page.setViewportSize({width:390,height:844});
  await expect.poll(centered).toBeLessThan(3);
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


test('逐字和换句读取媒体时钟，居中动画连续推进，不依赖 timeupdate',async({page})=>{
 await page.route('**/api/music/*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.get('part')==='lyrics'
   ?{original:'[0,3000]<0,1500,0>第一<1500,1500,0>句\n[3000,2000]<0,2000,0>第二句\n[00:06.00]第三句'}:{url:'/studio-audio/study-1.wav'}}));
 await page.goto('/music');
 const panel=page.getByRole('region',{name:'同步歌词'});await expect(panel.locator('[aria-current]')).toContainText('第一句');
 await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'播放',exact:true}).click();
 await page.waitForFunction(()=>!document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!.paused);
 await page.evaluate(()=>{
   const audio=document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!;
   Object.defineProperty(audio,'currentTime',{configurable:true,get:()=>Number(audio.dataset.testClock||'0.375')});
   audio.addEventListener('timeupdate',e=>e.stopImmediatePropagation(),true);
 });
 await expect.poll(()=>panel.locator('.sung-word').first().evaluate(el=>parseFloat((el as HTMLElement).style.getPropertyValue('--character-progress')))).toBeCloseTo(50,1);
 const samples=await page.evaluate(async()=>{
   const audio=document.querySelector<HTMLAudioElement>('audio[data-yunyue-audio]')!,list=document.querySelector<HTMLElement>('.lyric-list')!;
   const start=list.scrollTop;audio.dataset.testClock='3.05';
   const result:number[]=[];const began=performance.now();
   await new Promise<void>(resolve=>{const tick=()=>{result.push(list.scrollTop-start);if(performance.now()-began<450)requestAnimationFrame(tick);else resolve();};requestAnimationFrame(tick);});
   return result;
 });
 await expect(panel.locator('[aria-current]')).toContainText('第二句');
 expect(new Set(samples.map(Math.round)).size).toBeGreaterThan(5);
 expect(samples.at(-1)!).toBeGreaterThan(30);
 await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'暂停播放'}).click();
});
