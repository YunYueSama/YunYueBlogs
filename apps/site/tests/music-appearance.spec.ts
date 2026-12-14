import { expect, test } from './browser';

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
  expect(sources).toBe(1);expect(media).toBe(0);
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
