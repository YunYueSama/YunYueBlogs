import { expect, test } from './browser';

// The tabs paint before React can handle clicks. Waiting for page load in the
// normal appearance tests misses a reader tapping the tab on a cold connection.
test('音乐脚本加载期间选择歌单会保留最后一次选择，不会触发播放', async ({ page }) => {
  let media = 0;
  page.on('request', request => { if (request.resourceType() === 'media') media++; });
  await page.route('**/api/music/*', route => route.fulfill({json:{}}));
  const player = page.getByRole('region', { name: '播放器' });
  const list = player.getByRole('tab', { name: '歌单' });
  const lyrics = player.getByRole('tab', { name: '歌词' });
  const swap = player.getByRole('button', { name: '切换歌单与歌词' });
  const scripts = /\/_next\/static\/.*\.js(?:\?|$)/;
  for (const showList of [true, false]) {
    let resume!: () => void;
    const ready = new Promise<void>(done => { resume = done; });
    await page.route(scripts, async route => { await ready; await route.continue(); });
    try {
      await page.goto('/music', { waitUntil: 'commit' });
      await expect(player.getByRole('button', { name: '播放器准备中' })).toBeDisabled();
      await list.click();
      if (!showList) await swap.click();
    } finally {
      resume();
    }
    await expect(player.getByRole('button', { name: '播放', exact: true })).toBeEnabled();
    await expect(showList ? list : lyrics).toHaveAttribute('aria-selected', 'true');
    await expect(player.getByRole('tabpanel', { name: showList ? '歌单' : '歌词' })).toBeVisible();
    await swap.click();
    await expect(showList ? lyrics : list).toHaveAttribute('aria-selected', 'true');
    await page.unroute(scripts);
  }
  expect(media).toBe(0);
});

// Switching settings didn't catch a clipped selected tile on desktop or
// cropped thumbnail text and unreachable tuning controls on a short phone.
test('播放设置在常用窗口完整展示九种预览，窄屏可以用方向键切到背景调节', async ({page}) => {
  await page.route('**/api/music/*', route => route.fulfill({json:{}}));
  await page.goto('/music');
  const player = page.getByRole('region', {name:'播放器'});
  const settings = page.getByRole('dialog', {name:'播放设置'});
  for (const [width, height] of [[1440,900], [1024,600], [390,844], [320,660]]) {
    await page.setViewportSize({width,height});
    await player.getByRole('button',{name:'播放设置',exact:true}).click();
    const lyrics = settings.getByRole('tab',{name:'歌词样式'});
    await lyrics.click();
    const previews = settings.locator('.music-style-preview');
    await expect(previews).toHaveCount(9);
    await expect.poll(() => previews.evaluateAll(tiles => tiles.every(tile => {
      const box = tile.getBoundingClientRect();
      return [...tile.children].every(child => {
        const text = child.getBoundingClientRect();
        return text.left >= box.left - 1 && text.right <= box.right + 1 &&
          text.top >= box.top - 1 && text.bottom <= box.bottom + 1;
      });
    }))).toBe(true);
    const options = settings.getByRole('group',{name:'歌词外观'});
    expect(await options.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await lyrics.press('ArrowRight');
    await expect(settings.getByRole('tab',{name:'背景类型'})).toBeFocused();
    await expect(settings.getByRole('button',{name:'恢复此背景默认值'})).toBeInViewport({ratio:1});
    await page.keyboard.press('Escape');
  }
});

// The old two-choice picker did not exercise distinct renderers or cover-wall pointer gestures.
test('九种歌词与五种背景即时切换并保存，选择样式不会重新取址或下载音频', async ({page}) => {
  let sources=0,media=0;
  page.on('request',r=>{if(r.resourceType()==='media')media++;});
  await page.route('**/api/music/*',route=>{
    if(new URL(route.request().url()).searchParams.get('part')==='lyrics')return route.fulfill({json:{original:'[0,12000]<0,3000,0>月光漫过窗台与书页<3000,3000,0>风从遥远的<6000,3000,0>花园里<9000,3000,0>轻轻经过\n[12000,4000]<0,4000,0>下一句',translation:'[00:00.00]Moonlight across the page, the wind from the garden turning the pages of the book that you left beside the open window.\n[00:12.00]The next line.'}});
    sources++;return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music');
  const player=page.getByRole('region',{name:'播放器'}),panel=page.getByRole('region',{name:'同步歌词'});
  await expect(panel).toContainText('月光漫过窗台与书页');
  // The poster used to spend an extra row and separator on the artist.
  const heading=player.locator('.music-page-track-heading');
  await expect(heading.locator(':scope > :visible:not([role="status"])')).toHaveCount(2);
  expect(await heading.locator('h2').evaluate(node=>parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(34);
  expect(await heading.locator('p').evaluate(node=>parseFloat(getComputedStyle(node).fontSize))).toBeLessThanOrEqual(15);
  await player.getByRole('button',{name:'播放设置',exact:true}).click();
  const settings=page.getByRole('dialog',{name:'播放设置'});
  for(const [id,name] of [['classic','流光'],['partita','云阶'],['still','静止'],['tilt','倾诉'],['claddagh','回环'],['cadenza','心象'],['nebbia','雾笺'],['lumiere','绘光'],['monet','莫奈']]) {
    await settings.getByRole('group',{name:'歌词外观'}).getByRole('button',{name,exact:true}).click();
    await expect(panel.locator('.lyric-scene')).toHaveAttribute('data-style',id);
    await expect(panel).toContainText('月光漫过窗台与书页');
    await expect(panel).toContainText('Moonlight across the page');
    expect(await panel.locator('.lyric-scene').count()).toBe(1);
    // A mounted scene can still have the wrong backdrop or paint a transparent active line.
    const surface=player.locator('.music-backdrop');
    await expect(surface).toHaveAttribute('data-scene',id==='still'||id==='nebbia'?id:'latent');
    if(id==='still'){
      const text=panel.locator('[aria-current] .scene-words');
      await expect(text).toHaveText('月光漫过窗台与书页风从遥远的花园里轻轻经过');
      expect(await text.evaluate(node=>getComputedStyle(node).color)).not.toBe('rgba(0, 0, 0, 0)');
      await expect(surface.locator('canvas')).toHaveCount(0);
    }
    // Short fixtures missed the word-cloud/tilted layouts clipping long lines and their translation.
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:844});
      if(id==='monet'){
        const portrait=player.locator('.music-disc');
        if(width>=768){
          const art=(await portrait.boundingBox())!,rail=(await panel.boundingBox())!;
          expect(art.x).toBeGreaterThanOrEqual(rail.x+rail.width);
        } else await expect(portrait).toBeHidden();
      }
      await expect.poll(()=>panel.locator('.lyric-scene').evaluate(el=>{
        const current=el.querySelector('.scene-current')||el.querySelector('[aria-current]');
        const box=el.getBoundingClientRect(),r=current!.getBoundingClientRect();
        const inside = Array.from(current!.querySelectorAll('[data-character]')).every(char => {
          const bounds = char.getBoundingClientRect();
          return bounds.left >= box.left - 1 && bounds.right <= box.right + 1 &&
            bounds.top >= box.top - 1 && bounds.bottom <= box.bottom + 1;
        });
        return r.top>=box.top-1 && r.bottom<=box.bottom+1 && (el.getAttribute('data-style')==='claddagh' || inside);
      })).toBe(true);
      if (id === 'monet' || id === 'still') {
        await expect.poll(() => panel.locator('.scene-neighbors').evaluate(rail => {
          const current = rail.querySelector('[aria-current]')!.getBoundingClientRect();
          const next = rail.querySelector('[data-distance="1"]')!.getBoundingClientRect();
          return next.top - current.bottom;
        })).toBeGreaterThan(1);
      } else {
        const subtitle = panel.locator('.scene-translation');
        await expect(subtitle).toHaveCSS('text-align','center');
        await expect.poll(() => subtitle.evaluate(el => {
          if (!(el instanceof HTMLElement)) return false;
          const words = el.previousElementSibling as HTMLElement | null;
          if (!words?.matches('.scene-words') || !el.parentElement?.matches('.scene-fit')) return false;
          const gap = el.offsetTop - words.offsetTop - words.offsetHeight;
          const pair = el.parentElement.getBoundingClientRect();
          const line = el.getBoundingClientRect();
          const style = el.closest('.lyric-scene')?.getAttribute('data-style');
          const [min,max] = style === 'claddagh' ? [11,13] : [6,13];
          return gap >= min && gap <= max && Math.abs(line.left + line.width/2 - pair.left - pair.width/2) < 2;
        })).toBe(true);
      }
    }
  }
  // The disabled external network in this suite exposes retries of failed covers.
  let repeatCovers = 0;
  page.on('request', r => {
    if (r.resourceType() === 'image' && /music\.126\.net|kugou\.com/.test(r.url())) repeatCovers++;
  });
  await settings.getByRole('tab',{name:'背景类型',exact:true}).click();
  await settings.getByRole('tab',{name:'歌词样式',exact:true}).click();
  await settings.getByRole('tab',{name:'背景类型',exact:true}).click();
  for(const [id,name,layer] of [['monet','莫奈','.backdrop-field'],['nomand','漫游','.backdrop-texture'],['latent','隐现','.latent-mesh'],['common','通用','.backdrop-field'],['sora','空','.backdrop-field']]){
    await settings.getByRole('group',{name:'背景类型'}).getByRole('button',{name,exact:true}).click();
    await expect(player.locator('.music-backdrop')).toHaveAttribute('data-background',id);
    if (id === 'latent') {
      await expect(player.locator('.latent-mesh')).toHaveCount(2);
      for (const field of await player.locator('.latent-mesh').all()) await expect(field).toBeVisible();
    }
    const transform = () => player.locator(layer).first().evaluate(el => getComputedStyle(el).transform);
    const start = await transform();
    await expect.poll(transform).not.toBe(start);
  }
  expect(sources).toBe(1);expect(media).toBe(0);expect(repeatCovers).toBe(0);
  await expect(panel.locator('.lyric-list')).toHaveCount(0);
  const stars = player.locator('.backdrop-field');
  await expect(stars).toHaveCSS('animation-play-state','paused');
  await page.keyboard.press('Escape');
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await expect(stars).toHaveCSS('animation-play-state','running');
  await player.getByRole('button',{name:'暂停播放',exact:true}).click();
  await expect(stars).toHaveCSS('animation-play-state','paused');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(stars).toHaveCSS('animation-name','none');
  await page.reload();
  await expect(player).toHaveAttribute('data-appearance','monet');
  await expect(player.locator('.music-backdrop')).toHaveAttribute('data-background','sora');
});

test('平铺小封面下方显示标题，横向拖动不误播，切页签保留位置', async ({page})=>{
  await page.setViewportSize({width:1440,height:900});
  let media=0;
  page.on('request',r=>{if(r.resourceType()==='media')media++;});
  await page.route('**/api/music/*',route=>route.fulfill({json:new URL(route.request().url()).searchParams.has('part')?{original:'[00:00.00]歌词'}:{url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  const wall=page.getByRole('list',{name:'歌曲卡片'});
  expect((await wall.locator('button').first().boundingBox())!.width).toBeLessThan(160);
  const covers=await wall.locator('.radio-cover').evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {w:r.width,h:r.height};}));
  expect(covers.every(cover=>cover.w>=96&&cover.w<=144&&Math.abs(cover.w-cover.h)<1)).toBe(true);
  // A fixed two-row wall used to clip the second row at laptop heights.
  for (const [width,height] of [[1440,900],[1280,720],[390,844],[768,900]]) {
    await page.setViewportSize({width,height});
    await expect.poll(()=>wall.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return [...el.querySelectorAll('li')].every(item=>{
        const rect=item.getBoundingClientRect();
        return rect.height>0 && rect.top>=box.top-1 && rect.bottom<=box.bottom+1;
      });
    })).toBe(true);
  }
  await page.setViewportSize({width:1440,height:900});
  const first=wall.locator('button').first();
  expect((await first.locator('.music-tile-copy').boundingBox())!.y).toBeGreaterThanOrEqual((await first.locator('.radio-cover').boundingBox())!.y+covers[0].h);
  // The fixture now fits on a wide screen; use a tablet viewport to exercise actual overflow.
  await page.setViewportSize({width:768,height:900});
  const box=(await wall.boundingBox())!;
  expect(await wall.evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
  await page.mouse.move(box.x+box.width*.75,box.y+70);await page.mouse.down();
  await page.mouse.move(box.x+40,box.y+70,{steps:10});await page.mouse.up();
  await expect.poll(()=>wall.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
  expect(media).toBe(0);
  await page.getByRole('tab',{name:'歌词',exact:true}).click();
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  expect(await wall.evaluate(el=>el.scrollLeft)).toBeGreaterThan(50);
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect((await wall.locator('button').first().boundingBox())!.width).toBeLessThan(120);
  const mobile=(await wall.boundingBox())!;
  await page.mouse.move(mobile.x+mobile.width*.8,mobile.y+45);await page.mouse.down();
  await page.mouse.move(mobile.x+25,mobile.y+45,{steps:10});await page.mouse.up();
  await expect.poll(()=>wall.evaluate(el=>el.scrollLeft)).toBeGreaterThan(60);
  expect(media).toBe(0);
});

test('拖动调整歌单后保持当前播放、按新顺序切歌并跨刷新保存', async ({page}) => {
  await page.route('**/api/music/*', route => route.fulfill({json: new URL(route.request().url()).searchParams.has('part')
    ? {original:'[00:00.00]排序测试'} : {url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  await page.getByRole('button',{name:'列表视图'}).click();
  const list = page.getByRole('list',{name:'歌曲卡片'});
  const titles = list.locator('strong');
  const [first, second, third] = await titles.allTextContents();
  await list.locator('.music-playlist-track').first().click();
  const audio = page.locator('audio');
  await expect.poll(()=>audio.evaluate(a=>(a as HTMLAudioElement).currentTime)).toBeGreaterThan(0);
  const sort = page.getByRole('button',{name:'调整顺序'});
  await sort.click();
  await list.locator('li').nth(2).dragTo(list.locator('li').nth(1));
  await expect(titles.nth(1)).toHaveText(third);
  await expect(list.locator('[aria-current] strong')).toHaveText(first);
  expect(await audio.evaluate(a=>(a as HTMLAudioElement).paused)).toBe(false);
  await sort.click();
  await page.getByRole('region',{name:'播放器'}).getByRole('button',{name:'下一首'}).click();
  await expect(list.locator('[aria-current] strong')).toHaveText(third);
  await page.reload();
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  await expect(titles.nth(1)).toHaveText(third);
  await sort.click();
  await list.locator('button').nth(2).press('ArrowLeft');
  await expect(titles.nth(1)).toHaveText(second);
});

test('手机触摸拖动列表行调整顺序，全程不触发播放', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto('/music');
  await page.getByRole('tab',{name:'歌单',exact:true}).click();
  await page.getByRole('button',{name:'列表视图'}).click();
  await page.getByRole('button',{name:'调整顺序'}).click();
  const rows = page.locator('.music-playlist-row');
  const title = await rows.first().locator('strong').innerText();
  await rows.nth(1).scrollIntoViewIfNeeded();
  const boxes = await Promise.all([rows.first().boundingBox(),rows.nth(1).boundingBox()]);
  const [a,b] = boxes.map(box => ({x:box!.x+box!.width/2,y:box!.y+box!.height/2}));
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[a]});
  await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[b]});
  await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await expect(rows.nth(1).locator('strong')).toHaveText(title);
  expect(await page.locator('audio').getAttribute('src')).toBe(null);
});


test('恢复雾笺时等笔画到位再显示书写，刷新和慢加载不闪现普通字体', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('yunyue:lyric-style','nebbia'));
  let loads = 0;
  let lyrics = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/nebbia/nebbia-strokes.*', async route => {
    loads++;
    await pending;
    await route.continue();
  });
  await page.route('**/api/music/*', route => {
    if (new URL(route.request().url()).searchParams.has('part')) {
      lyrics++;
      return route.fulfill({json:{original:'[0,3600]<0,200,0>山<200,400,0>间<900,700,0>风<1600,2000,0>雨'}});
    }
    return route.fulfill({json:{url:'/studio-audio/study-1.wav'}});
  });
  await page.goto('/music',{waitUntil:'domcontentloaded'});
  const words=page.locator('.synced-lyrics .scene-word');
  const ready=page.locator('canvas.mist-glass[data-ready]');
  try {
    await expect.poll(()=>loads).toBe(1);
    await expect(page.locator('.music-page-stage')).toHaveAttribute('data-appearance','nebbia');
    expect(await words.first().isVisible()).toBe(false);
    await expect(page.locator('.synced-lyrics [role=status]')).toBeVisible();
  } finally { release(); }
  await expect(ready).toBeVisible();
  await expect(words.first()).toBeHidden();
  expect(lyrics).toBe(1);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(ready).toBeVisible();
  await expect(words.first()).toBeHidden();
  expect(lyrics).toBe(2);
  expect(loads).toBe(2);
});

test('雾笺常用歌词只下载小字库，遇到未收录的字才补齐完整笔顺', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('yunyue:lyric-style','nebbia'));
  const packs: number[] = [];
  let content='半生热闹愿换一身冷清';
  await page.route('**/nebbia/nebbia-strokes.*',async route=>{
    const response=await route.fetch();
    packs.push((await response.body()).length);
    await route.fulfill({response});
  });
  await page.route('**/api/music/*',route=>route.fulfill({json:
    new URL(route.request().url()).searchParams.has('part')
      ? {original:'[0,3000]<0,3000,0>'+content}
      : {url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  const ready=page.locator('canvas.mist-glass[data-ready]');
  await expect(ready).toBeVisible();
  expect(packs).toHaveLength(1);
  expect(packs[0]).toBeLessThan(100*1024);
  content='海龟';
  await page.reload();
  await expect(ready).toBeVisible();
  expect(packs.slice(1)).toEqual([packs[0],1368859]);
});

test('笔画请求失败仍能读词，切换回雾笺可重新加载并接续当前进度', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('yunyue:lyric-style','nebbia'));
  let loads=0;
  await page.route('**/nebbia/nebbia-strokes.*', route => ++loads===1 ? route.abort() : route.continue());
  await page.route('**/api/music/*', route => route.fulfill({json:
    new URL(route.request().url()).searchParams.has('part')
      ? {original:'[0,3500]<0,400,0>半<400,200,0>生<1000,2000,0>风 <3000,500,0>雨'}
      : {url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  const player=page.getByRole('region',{name:'播放器'});
  const words=player.locator('.scene-word');
  await expect(words.first()).toBeVisible();
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio')!.currentTime>0);
  await player.getByRole('button',{name:'暂停播放',exact:true}).click();
  const seek=(t:number)=>page.locator('audio').evaluate((a:HTMLAudioElement,t)=>{a.currentTime=t;},t);
  const progress=()=>player.locator('[data-character]').evaluateAll(nodes=>
    nodes.map(node=>parseFloat((node as HTMLElement).style.getPropertyValue('--character-progress'))));
  await seek(2);
  await expect.poll(progress).toEqual([100,100,50,0,0]);
  await player.getByRole('button',{name:'播放设置',exact:true}).click();
  const settings=page.getByRole('dialog',{name:'播放设置'});
  await settings.getByRole('button',{name:'莫奈',exact:true}).click();
  await expect(words.first()).toHaveText('半');
  await seek(.8);
  await expect.poll(progress).toEqual([100,100,0,0,0]);
  await seek(.5);
  await expect.poll(progress).toEqual([100,50,0,0,0]);
  await settings.getByRole('button',{name:'雾笺',exact:true}).click();
  await expect(player.locator('canvas.mist-glass[data-ready]')).toBeVisible();
  await expect(words.first()).toBeHidden();
  expect(loads).toBe(2);
});

// Equal text and in-bounds boxes did not distinguish horizontal text from vertical
// light columns or a real, time-driven staircase from three static rows.
test('绘光竖列、雾笺错落排字、云阶随音频时钟入场且可回退', async ({page}) => {
  let strokeRequests = 0;
  page.on('request',request=>{ if (request.url().includes('/nebbia/nebbia-strokes.')) strokeRequests++; });
  await page.setViewportSize({width:1200,height:800});
  await page.route('**/api/music/*',route=>route.fulfill({json:
    new URL(route.request().url()).searchParams.has('part')
      ? {original:'[0,9000]<0,1500,0>自分<1500,900,0>を<2400,1500,0>愛す<3900,1800,0>ること<5700,3200,0>ほど\n[9000,1200]<0,1200,0>夜の空',translation:'[00:00.00]像爱自己一样'}
      : {url:'/studio-audio/study-1.wav'}}));
  await page.goto('/music');
  const player=page.getByRole('region',{name:'播放器'}), settings=page.getByRole('dialog',{name:'播放设置'});
  const scene=player.locator('.lyric-scene');
  await expect(scene).toContainText('自分');
  await player.getByRole('button',{name:'播放',exact:true}).click();
  await page.waitForFunction(()=>document.querySelector('audio')!.currentTime>0.05);
  await player.getByRole('button',{name:'暂停播放',exact:true}).click();
  const seek=async (t:number)=>page.locator('audio').evaluate((el:HTMLAudioElement,t)=>{el.currentTime=t;},t);
  await seek(3.2);
  await player.getByRole('button',{name:'播放设置',exact:true}).click();
  const choose=async (name:string)=>settings.getByRole('button',{name,exact:true}).click();
  const geometry=()=>scene.locator('[data-character]').evaluateAll(chars=>chars.map(node=>{
    const r=node.getBoundingClientRect();
    return {x:r.x+r.width/2,y:r.y+r.height/2,size:parseFloat(getComputedStyle(node).fontSize)};
  }));
  await choose('绘光');
  await expect.poll(async()=>{
    const glyphs=await geometry();
    return glyphs[1].y>glyphs[0].y+15 && Math.abs(glyphs[1].x-glyphs[0].x)<6 && glyphs.at(-1)!.x<glyphs[0].x-18;
  }).toBe(true);
  expect(strokeRequests).toBe(0);
  await choose('雾笺');
  // A word-shaped fill could pass the DOM checks without ever clearing the glass.
  // Check actual transparent pixels, including an unfinished first character.
  const erased = () => player.locator('canvas.mist-glass').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
    let holes = 0;
    for(let i=3; i<pixels.length; i+=4) if(pixels[i]<128) holes++;
    return holes;
  });
  await expect(player.locator('canvas.mist-glass[data-ready]')).toBeVisible();
  await seek(.34);
  await expect.poll(erased).toBeLessThan(2600);
  const partial=await erased();
  expect(partial).toBeGreaterThan(10);
  await seek(6.4);
  await expect.poll(erased).toBeGreaterThan(partial*2);
  await seek(.34);
  await expect.poll(erased).toBe(partial);
  expect(strokeRequests).toBe(1);
  await expect.poll(async()=>{
    const glyphs=await geometry();
    return Math.max(...glyphs.map(g=>g.size))>1.4*Math.min(...glyphs.map(g=>g.size)) &&
      glyphs.some((g,i)=>i>0 && g.y>glyphs[i-1].y+15 && Math.abs(g.x-glyphs[i-1].x)<10);
  }).toBe(true);
  // A uniformly scaled verse could still pass the relative-size and erase checks
  // with its smallest column squeezed into a 12px box in landscape.
  for (const [width,height] of [[390,844],[844,390]]) {
    await page.setViewportSize({width,height});
    await expect.poll(()=>scene.locator('[data-character]').evaluateAll(nodes=>Math.min(...nodes.map(node=>{
      const r=node.getBoundingClientRect();
      return Math.min(r.width,r.height);
    })))).toBeGreaterThanOrEqual(28);
  }
  await page.setViewportSize({width:1200,height:800});
  await choose('云阶');
  const rows=scene.locator('.scene-word-row');
  const visible=()=>rows.evaluateAll(nodes=>nodes.filter(n=>Number(getComputedStyle(n).opacity)>.1).length);
  await seek(0.35);
  await expect.poll(visible).toBe(1);
  await seek(7.6);
  await expect.poll(visible).toBeGreaterThanOrEqual(3);
  await seek(0.35);
  await expect.poll(visible).toBe(1);
  // Previously the ring was practically horizontal and the centre word could be
  // a particle. Verify geometry and visible emphasis at an actual playback time.
  await seek(3.4);
  await choose('回环');
  await expect.poll(async () => {
    const glyphs=await geometry();
    return glyphs[2].y - glyphs[5].y > 45 && glyphs[5].x > glyphs[2].x;
  }).toBe(true);
  await choose('心象');
  const hero=scene.locator('[data-hero]');
  await expect(hero).not.toHaveText(/^(を|の|が|は)$/);
  await expect(hero).toBeVisible();
  await choose('倾诉');
  await expect(scene.locator('[data-emphasis]')).not.toHaveCSS('transform','none');
  await seek(.35);
  await expect.poll(visible).toBe(1);
  await choose('云阶');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect.poll(visible).toBe(await rows.count());
  await expect(scene.locator('.scene-translation')).toHaveText('像爱自己一样');
});
