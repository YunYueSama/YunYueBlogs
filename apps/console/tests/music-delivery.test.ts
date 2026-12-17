import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import { Miniflare, Response as WorkerResponse, convertV4MiniflareOptions } from 'miniflare';
import { build } from 'esbuild';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash, createHmac } from 'node:crypto';
import { mockMusicOperation,decodeMusicInput } from './mock-integrations.mjs';

let mf: Miniflare; let db: D1Database;
let mediaRequests=0;let resolutions=0;let manifestRequests=0;let lastResolve:Record<string,unknown>={};
const delayedRanges: (string | null)[] = [];
const resolutionBehaviors=new Map<string,{delay?:number;fail?:boolean;result?:Record<string,unknown>}>();
const base='https://studio.example.test',secret='c'.repeat(64),csrf='acceptance-csrf',session='a'.repeat(64);
const audio=new Uint8Array(400000).map((_,i)=>i%251);
const published={tracks:[{key:'kugou:'+ 'D'.repeat(32),source:'kugou',id:'D'.repeat(32),name:'公开歌曲',artist:'公开作者'}],quality:'320k'};
const publication={version:1,...published,revision:createHash('sha256').update(JSON.stringify(published)).digest('hex')};
function sign(data:object){const ticket=Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+600,...data})).toString('base64url');return {ticket,signature:createHmac('sha256',Buffer.from(secret,'hex')).update(ticket).digest('base64url')};}
const stream=(data:object)=>'/public/music/stream?'+new URLSearchParams(sign({source:'kugou',id:'A'.repeat(32),url:'http://fs.youthandroid2.kugou.com/test.mp3',quality:'320 kbps',size:audio.length,...data}));
const call=(path:string,method='GET',body?:object,headers:Record<string,string>={})=>mf.dispatchFetch(base+path,{method,headers:{Cookie:`__Host-yunyue-session=${session}`,Origin:base,'Content-Type':'application/json','X-CSRF-Token':csrf,...headers},body:body?JSON.stringify(body):undefined});
const publicPath=(id:string,preference='320k')=>'/public/music/play?'+new URLSearchParams(sign({action:'play',track:{source:'netease',id},preference}));
const resolutionKey=(id:string,preference='320k')=>createHash('sha256').update(JSON.stringify(['https://site.example.test',{source:'netease',id},preference,''])).digest('hex');
const resolutionCount=async()=>Number((await db.prepare("SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'public-music-resolution:%'").first<{n:number}>())?.n)||0;
const cachedRow=(id:string,preference='320k')=>db.prepare('SELECT result_json,expires_at,lease_until,failure_until FROM music_resolutions WHERE cache_key=? ORDER BY source_revision DESC LIMIT 1').bind(resolutionKey(id,preference)).first<{result_json:string|null;expires_at:number;lease_until:number;failure_until:number}>();
beforeAll(async()=>{
  const bundle=await build({entryPoints:[resolve('worker/index.ts')],bundle:true,write:false,format:'esm',platform:'browser'});
  mf=new Miniflare(convertV4MiniflareOptions({modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-11-03',d1Databases:['DB'],r2Buckets:['MEDIA'],bindings:{SETTINGS_ENCRYPTION_KEY:secret,MUSIC_DELIVERY_KEY:secret,MUSIC_DELIVERY_BUDGET_BYTES:'2000000',MUSIC_STREAM_ORIGIN:'https://audio.example.test',PASSWORD_SERVICE_URL:'https://internal.test/api/password',PASSWORD_SERVICE_KEY:'test',SITE_URL:'https://site.example.test'},outboundService:async request=>{
    const url=new URL(request.url);
    if(url.hostname==='internal.test'){
      try{
        const input=decodeMusicInput(await request.json());
        if(input.operation==='resolve'){
          resolutions++;lastResolve=input;
          const behavior=resolutionBehaviors.get(String((input.track as {id?:string}|undefined)?.id||''));
          if(behavior?.delay)await new Promise(resolve=>setTimeout(resolve,behavior.delay));
          if(behavior?.fail)return WorkerResponse.json({error:'upstream_failed'},{status:502});
          return WorkerResponse.json({...await mockMusicOperation(input),...behavior?.result});
        }
        return WorkerResponse.json(await mockMusicOperation(input));
      }
      catch(error){if(error instanceof Error&&error.message==='source_cache_miss')return WorkerResponse.json({error:'source_cache_miss'},{status:409});throw error;}
    }
    if(url.hostname==='site.example.test'&&url.pathname==='/music-catalog.json'){manifestRequests++;return WorkerResponse.json(publication);}
    if(url.hostname==='tu.yunyuesama.cn')return WorkerResponse.json([{src:'/file/test.webp'}]);
    if(url.hostname==='fs.youthandroid2.kugou.com'){
      mediaRequests++;
      const raw=request.headers.get('range'),range=raw?.match(/^bytes=(\d*)-(\d*)$/);
      if (url.pathname === '/delayed.mp3') {
        delayedRanges.push(raw);
        if (delayedRanges.length === 1) {
          await new Promise(resolve => setTimeout(resolve, 2400));
          return new WorkerResponse(null, { status: 504 });
        }
      }
      if (url.pathname === '/denied.mp3') return new WorkerResponse(null, { status: 403 });
      if (url.pathname === '/limited.mp3') return new WorkerResponse(null, { status: 429 });
      const start=range?(range[1]?Number(range[1]):Math.max(0,audio.length-Number(range[2]))):0;
      const end=range?(range[1]&&range[2]?Math.min(Number(range[2]),audio.length-1):audio.length-1):audio.length-1;
      const bytes=audio.slice(start,end+1);return new WorkerResponse(request.method==='HEAD'?null:bytes,{status:range?206:200,headers:{'Content-Length':String(bytes.length),'Content-Type':'application/octet-stream','Accept-Ranges':'bytes',...(range?{'Content-Range':`bytes ${start}-${end}/${audio.length}`}:{})}});
    }
    return new WorkerResponse(null,{status:503});
  }}));db=await mf.getD1Database('DB');
  for(const name of (await readdir(resolve('migrations'))).filter(n=>n.endsWith('.sql')).sort())await db.exec((await readFile(resolve('migrations',name),'utf8')).replace(/\n/g,' '));
  await db.prepare('INSERT INTO admin_users(id,username,password_hash,must_change_password,created_at,updated_at) VALUES (?,?,?,0,?,?)').bind('owner','test','unused',new Date().toISOString(),new Date().toISOString()).run();
  const now=Math.floor(Date.now()/1000);await db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').bind(createHash('sha256').update(session).digest('hex'),'owner',csrf,now,now,now+3600).run();
});
afterAll(async()=>mf?.dispose());
describe.sequential('音乐连接、加密设置与边缘传输',()=>{
  it('移除已签名文件头后首播和拖动读取相同音频字节，HEAD与尾部范围保持一致',async()=>{
    const offset=30000,size=audio.length-offset;
    for(const range of [undefined,'bytes=0-127','bytes=1200-1300','bytes=-128']){
      const response=await call(stream({offset}),'GET',undefined,range?{Range:range}:{});
      expect(response.status).toBe(range?206:200);
      const start=!range?0:range==='bytes=-128'?size-128:range==='bytes=0-127'?0:1200;
      const end=!range||range==='bytes=-128'?size-1:range==='bytes=0-127'?127:1300;
      expect(response.headers.get('content-range')).toBe(range?`bytes ${start}-${end}/${size}`:null);
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(audio.slice(offset+start,offset+end+1));
    }
    const head=await call(stream({offset}),'HEAD');expect(head.status).toBe(200);expect(head.headers.get('content-length')).toBe(String(size));
    expect((await call(stream({offset}),'GET',undefined,{Range:`bytes=${size}-`})).status).toBe(416);
    expect((await call(stream({offset:audio.length}))).status).toBe(403);
    expect((await call(stream({offset,size:audio.length+1}))).status).toBe(502);
    await db.prepare("DELETE FROM rate_limits WHERE key LIKE 'delivery-%'").run();
  });

  it('未登录不可检索，音源未启用时不可检索，旧账号入口已移除',async()=>{
    expect((await call('/api/integrations/music/search','POST',{channel:'qq',query:'半段歌名'},{Cookie:''})).status).toBe(401);
    expect((await call('/api/integrations/music/search','POST',{channel:'qq',query:'半段歌名'})).status).toBe(400);
    expect((await call('/api/integrations/music/accounts')).status).toBe(404);
    expect((await call('/api/integrations/music/qr/create','POST',{})).status).toBe(404);
  });
  it('音源先暂存测试再启用，旧版本不能覆盖且公开摘要不含源码',async()=>{
    const script='/** @name 验收音源 */\nconst PRIVATE_SOURCE_MARKER=1;';
    expect((await call('/api/integrations/music/source/activate','POST',{revision:0})).status).toBe(400);
    const imported=await call('/api/integrations/music/source/import','POST',{revision:0,script});expect(imported.status,await imported.clone().text()).toBe(200);expect(await imported.text()).not.toContain('PRIVATE_SOURCE_MARKER');
    expect((await call('/api/integrations/music/source/activate','POST',{revision:1})).status).toBe(400);
    expect((await call('/api/integrations/music/source/test','POST',{revision:1,track:{source:'kugou',id:'A'.repeat(32)}})).status).toBe(200);
    expect((await call('/api/integrations/music/source/activate','POST',{revision:2})).status).toBe(200);
    expect((await call('/api/integrations/music/source/disable','POST',{revision:1})).status).toBe(409);
    const stored=await db.prepare('SELECT ciphertext FROM private_settings WHERE name=?').bind('music-source').first<{ciphertext:string}>();expect(stored?.ciphertext).not.toContain('PRIVATE_SOURCE_MARKER');
    expect(await (await call('/api/integrations/music/source')).text()).not.toContain('PRIVATE_SOURCE_MARKER');
  });
  it('未签名解析被拒，合法签名只返回 HTTPS 音频地址',async()=>{
    expect((await call('/public/music/resolve','POST',{})).status).toBe(403);
    const response=await call('/public/music/resolve','POST',sign({action:'resolve',track:{source:'kugou',id:'A'.repeat(32)},preference:'320k',exp:Math.floor(Date.now()/1000)+60}));expect(response.status).toBe(200);expect((await response.json() as {url:string}).url).toMatch(/^https:/);
  });
  it('已启用音源可按能力检索五渠道、分页与试听',async()=>{
    const capabilities=await (await call('/api/integrations/music/channels')).json() as {channels:{id:string}[]};expect(capabilities.channels).toHaveLength(5);
    for(const {id:channel} of capabilities.channels){
      const response=await call('/api/integrations/music/search','POST',{channel,query:'半段歌名',page:2});expect(response.status,await response.clone().text()).toBe(200);
      const result=await response.json() as {source:string;items:{source:string;id:string}[];page:number};expect(result.source).toBe(channel);expect(result.page).toBe(2);expect(result.items).toHaveLength(15);
      const preview=await call('/api/integrations/music/preview','POST',{track:result.items[0],preference:'320k'});expect(preview.status,await preview.clone().text()).toBe(200);expect((await preview.json() as {url:string}).url).toMatch(/^https:/);
    }
    expect((await call('/api/integrations/music/search','POST',{channel:'unlisted',query:'a'})).status).toBe(400);
    expect((await call('/api/integrations/music/search','POST',{channel:'qq',query:'a',page:51})).status).toBe(400);
  });
  it('HMAC 篡改、过期、非媒体域名、非法 Range 不会转发',async()=>{
    expect((await call(stream({}).replace(/signature=[^&]+/,'signature=forged'))).status).toBe(403);
    expect((await call(stream({exp:1}))).status).toBe(403);
    expect((await call(stream({url:'http://127.0.0.1/'}))).status).toBe(403);
    expect((await call(stream({}), 'GET',undefined,{Range:'bytes=0-1,4-5'})).status).toBe(416);
  });
  it('首次播放入口验证签名后仅跳转，音频正文不进入管理服务或 Vercel',async()=>{
    const path='/public/music/play?'+new URLSearchParams(sign({action:'play',track:{source:'kugou',id:'A'.repeat(32)},preference:'320k'}));
    const response=await mf.dispatchFetch(base+path,{redirect:'manual'});expect(response.status,await response.clone().text()).toBe(307);expect(response.headers.get('location')).toMatch(/^https:/);expect(await response.text()).toBe('');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect((await call(path.replace(/signature=[^&]+/,'signature=forged'))).status).toBe(403);
    expect((await call('/public/music/play?'+new URLSearchParams(sign({action:'resolve',track:{source:'kugou',id:'A'.repeat(32)},preference:'320k'})))).status).toBe(403);
    expect((await call(path,'POST')).status).toBe(405);
  });
  it('当前歌曲预解析不下载音频，并与同时发生的播放共享取源',async()=>{
    const path='/public/music/play?'+new URLSearchParams(sign({action:'play',track:{source:'kugou',id:'B'.repeat(32)},preference:'320k'}));
    const before=resolutions;
    const [warm,play]=await Promise.all([mf.dispatchFetch(base+path+'&warm=true',{redirect:'manual'}),mf.dispatchFetch(base+path,{redirect:'manual'})]);
    expect(warm.status).toBe(204);expect(await warm.text()).toBe('');expect(play.status).toBe(307);expect(resolutions-before).toBe(1);
  });
  it('失败后的状态查询不再次调用音源，避免一次失败叠加多次慢取源',async()=>{
    const path='/public/music/play?'+new URLSearchParams(sign({action:'play',track:{source:'kugou',id:'C'.repeat(32)},preference:'320k'}))+'&status=true';
    const before=resolutions;const result=await mf.dispatchFetch(base+path);
    expect(result.status).toBe(503);expect(resolutions).toBe(before);
    expect(await result.text()).toContain('稍后刷新音源');
  });
  it('预备播放只返回小型地址 JSON，缓存命中不消耗远程取源额度，刷新可重新取源',async()=>{
    const path='/public/music/play?'+new URLSearchParams(sign({action:'play',track:{source:'netease',id:'987654'},preference:'320k'}));
    const before=resolutions;
    const response=await mf.dispatchFetch(base+path+'&prepare=true');
    expect(response.status).toBe(200);expect(response.headers.get('access-control-allow-origin')).toBe('https://site.example.test');
    const prepared=await response.json() as {url:string;expiresAt:number};
    expect(prepared.url).toMatch(/^https:\/\/m1\.music\.126\.net/);expect(prepared.expiresAt).toBeGreaterThan(Date.now()+100000);
    const count=async()=>Number((await db.prepare("SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'public-music-resolution:%'").first<{n:number}>())?.n);
    const used=await count();
    expect((await mf.dispatchFetch(base+path,{redirect:'manual'})).status).toBe(307);
    expect(resolutions-before).toBe(1);expect(await count()).toBe(used);
    const renewed=path+'&renewal='+Date.now();
    expect((await mf.dispatchFetch(base+renewed,{redirect:'manual'})).status).toBe(307);
    expect(resolutions-before).toBe(2);
    expect((await mf.dispatchFetch(base+renewed,{redirect:'manual'})).status).toBe(307);expect(resolutions-before).toBe(2);
  });
  it('静态歌单仅允许正式清单中的曲目，音质与元数据不信任浏览器',async()=>{
    const path='/public/music/play?'+new URLSearchParams({catalog:publication.revision,track:published.tracks[0].key,quality:'lossless',name:'伪造歌曲'});
    const response=await mf.dispatchFetch(base+path,{redirect:'manual'});expect(response.status,await response.clone().text()).toBe(307);
    expect(lastResolve.preference).toBe('320k');expect(lastResolve.track).toMatchObject({name:'公开歌曲',id:'D'.repeat(32)});
    const before=resolutions;
    expect((await mf.dispatchFetch(base+path.replace(publication.revision,'e'.repeat(64)),{redirect:'manual'})).status).toBe(409);
    expect((await mf.dispatchFetch(base+path.replace('track=kugou%3A'+ 'D'.repeat(32),'track=kugou%3A'+ 'E'.repeat(32)),{redirect:'manual'})).status).toBe(403);
    expect(resolutions).toBe(before);expect(manifestRequests).toBe(1);
  });
  it('同曲多请求只取源一次且只计一次额度，后续请求读取共享数据库地址',async()=>{
    const id='100301',path=publicPath(id)+'&prepare=true',before=resolutions,used=await resolutionCount();
    resolutionBehaviors.set(id,{delay:350});
    const responses=await Promise.all(Array.from({length:4},()=>mf.dispatchFetch(base+path)));
    for(const response of responses)expect(response.status,await response.clone().text()).toBe(200);
    expect(responses.map(r=>r.headers.get('x-music-resolution'))).toContain('fresh');
    expect(responses.map(r=>r.headers.get('x-music-resolution'))).toContain('waiting');
    expect(resolutions-before).toBe(1);expect(await resolutionCount()-used).toBe(1);
    await expect.poll(async()=>(await cachedRow(id))?.lease_until).toBe(0);
    // 直接更新 D1 结果证明新请求使用共享数据库，不能依赖某个节点的内存或 Cache API。
    await db.prepare("UPDATE music_resolutions SET result_json=json_set(result_json,'$.adapter','shared-proof') WHERE cache_key=?").bind(resolutionKey(id)).run();
    const response=await call('/public/music/resolve','POST',sign({action:'resolve',track:{source:'netease',id},preference:'320k'}));
    expect(response.status).toBe(200);expect(response.headers.get('x-music-resolution')).toBe('shared');
    expect((await response.json() as {adapter:string}).adapter).toBe('shared-proof');expect(resolutions-before).toBe(1);
    resolutionBehaviors.delete(id);
  });
  it('临近过期或损坏的共享地址会重新解析，不能重用非法地址',async()=>{
    const id='100302',path=publicPath(id)+'&prepare=true';
    expect((await mf.dispatchFetch(base+path)).status).toBe(200);
    await expect.poll(async()=>(await cachedRow(id))?.expires_at||0).toBeGreaterThan(Date.now());
    const before=resolutions;
    await db.prepare('UPDATE music_resolutions SET expires_at=? WHERE cache_key=?').bind(Date.now()+4000,resolutionKey(id)).run();
    expect((await mf.dispatchFetch(base+path)).status).toBe(200);expect(resolutions-before).toBe(1);
    await expect.poll(async()=>(await cachedRow(id))?.expires_at||0).toBeGreaterThan(Date.now()+5000);
    await db.prepare('UPDATE music_resolutions SET result_json=?,expires_at=? WHERE cache_key=?').bind(JSON.stringify({url:'https://127.0.0.1/private',quality:'320 kbps',mime:'audio/mpeg',size:400000}),Date.now()+600000,resolutionKey(id)).run();
    const result=await mf.dispatchFetch(base+path);expect(result.status).toBe(200);
    expect((await result.json() as {url:string}).url).toMatch(/^https:\/\/m1\.music\.126\.net/);expect(resolutions-before).toBe(2);
  });
  it('同曲上游失败让并发等待者退出，冷却期间不接力重放取源',async()=>{
    const id='100303',path=publicPath(id)+'&prepare=true',before=resolutions;
    resolutionBehaviors.set(id,{delay:350,fail:true});
    const responses=await Promise.all(Array.from({length:3},()=>mf.dispatchFetch(base+path)));
    expect(responses.map(r=>r.status)).toEqual([502,502,502]);expect(resolutions-before).toBe(1);
    expect((await mf.dispatchFetch(base+path)).status).toBe(502);expect(resolutions-before).toBe(1);
    resolutionBehaviors.delete(id);
    await db.prepare('UPDATE music_resolutions SET failure_until=0 WHERE cache_key=?').bind(resolutionKey(id)).run();
    expect((await mf.dispatchFetch(base+path)).status).toBe(200);expect(resolutions-before).toBe(2);
  });
  it('降级音质共享地址最多保留一分钟',async()=>{
    const id='100304',now=Date.now(),response=await mf.dispatchFetch(base+publicPath(id,'lossless')+'&prepare=true');
    expect(response.status).toBe(200);
    const result=await response.json() as {expiresAt:number};
    expect(result.expiresAt).toBeGreaterThan(now+50000);expect(result.expiresAt).toBeLessThanOrEqual(Date.now()+60000);
  });
  it('首段源站长时间无响应时只重连一次，保留偏移且只预留一次流量，明确拒绝不重连', async () => {
    const reserved = async () => Number((await db.prepare(
      "SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'delivery-bytes:%'",
    ).first<{n:number}>())?.n);
    const before = await reserved();
    const request = (name: string) => call(stream({
      url: 'http://fs.youthandroid2.kugou.com/' + name + '.mp3', offset: 30000,
    }), 'GET', undefined, { Range: 'bytes=0-524287' });
    const response = await request('delayed');
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe('bytes 0-369999/370000');
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(audio.slice(30000));
    expect(delayedRanges).toEqual(['bytes=30000-399999', 'bytes=30000-399999']);
    expect(await reserved() - before).toBe(370000 + 4096);
    const requests = mediaRequests;
    expect((await request('denied')).status).toBe(403);
    expect((await request('limited')).status).toBe(429);
    expect(mediaRequests - requests).toBe(2);
  });
  it('MP3/FLAC 正文及 Range 字节保持一致，HEAD 不计字节预留',async()=>{
    await db.prepare("DELETE FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").run();
    const head=await call(stream({}),'HEAD');expect(head.status,await head.clone().text()).toBe(200);expect(await head.text()).toBe('');
    expect((await db.prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").first<{n:number}>())?.n).toBe(0);
    for(const quality of ['320 kbps','FLAC 无损']){
      const response=await call(stream({quality}),'GET',undefined,{Range:'bytes=1024-4095'});expect(response.status).toBe(206);expect(response.headers.get('content-range')).toBe('bytes 1024-4095/400000');expect(response.headers.get('content-type')).toBe(quality==='320 kbps'?'audio/mpeg':'audio/flac');expect(new Uint8Array(await response.arrayBuffer())).toEqual(audio.slice(1024,4096));
    }
  });
  it('带大小的票据覆盖开放范围、后缀与超界；旧票据仍可播放；配额拒绝不取源',async()=>{
    await db.prepare("DELETE FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").run();
    for(const [range,expected] of [['bytes=399000-',audio.slice(399000)],['bytes=-512',audio.slice(-512)],['bytes=399000-999999',audio.slice(399000)]] as const){
      const response=await call(stream({}),'GET',undefined,{Range:range});expect(response.status).toBe(206);expect(new Uint8Array(await response.arrayBuffer())).toEqual(expected);
    }
    const legacy=await call(stream({size:undefined}),'GET',undefined,{Range:'bytes=0-127'});
    expect(legacy.status).toBe(206);expect(new Uint8Array(await legacy.arrayBuffer())).toEqual(audio.slice(0,128));
    const before=mediaRequests;
    for(const range of ['bytes=400000-','bytes=4-2','bytes=-0'])expect((await call(stream({}),'GET',undefined,{Range:range})).status).toBe(416);
    expect(mediaRequests).toBe(before);
    const day=Math.floor(Date.now()/86400000),key=`delivery-requests:${day}`;
    const previous=await db.prepare('SELECT count FROM rate_limits WHERE key=?').bind(key).first<{count:number}>();
    await db.prepare('UPDATE rate_limits SET count=40000 WHERE key=?').bind(key).run();
    const reserved=await db.prepare("SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").first<{n:number}>();
    expect((await call(stream({}))).status).toBe(429);expect(mediaRequests).toBe(before);
    expect((await db.prepare("SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").first<{n:number}>())?.n).toBe(reserved?.n);
    await db.prepare('UPDATE rate_limits SET count=? WHERE key=?').bind(previous!.count,key).run();
  });
  it('预算原子预留并发不能超额；资源变化拒绝播放',async()=>{
    expect((await call(stream({size:audio.length+1}))).status).toBe(502);
    await db.prepare("DELETE FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").run();
    const results=await Promise.all(Array.from({length:6},async()=>{const response=await call(stream({}));return {status:response.status,bytes:new Uint8Array(await response.arrayBuffer())};}));
    expect(results.filter(r=>r.status===200)).toHaveLength(4);expect(results.filter(r=>r.status===429)).toHaveLength(2);
    for(const result of results.filter(r=>r.status===200))expect(result.bytes).toEqual(audio);
    const used=await db.prepare("SELECT SUM(count) AS n FROM rate_limits WHERE key LIKE 'delivery-bytes:%'").first<{n:number}>();expect(used?.n).toBeLessThanOrEqual(2000000);
  });
  it('图床 Token 加密且不回显，上传仅返回公开地址',async()=>{
    const saved=await call('/api/integrations/imagebed','PUT',{revision:0,name:'测试',endpoint:'https://tu.yunyuesama.cn/upload',token:'PRIVATE_TEST_TOKEN'});expect(saved.status).toBe(200);expect(await saved.text()).not.toContain('PRIVATE_TEST_TOKEN');
    const result=await mf.dispatchFetch(base+'/api/integrations/imagebed/upload',{method:'POST',headers:{Cookie:`__Host-yunyue-session=${session}`,Origin:base,'X-CSRF-Token':csrf,'Content-Type':'image/png'},body:new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,0])});expect(result.status,await result.clone().text()).toBe(201);expect((await result.json() as {url:string}).url).toBe('https://tu.yunyuesama.cn/file/test.webp');
  });
  it('有效平台也必须由当前音源声明，换源后旧渠道不可继续检索',async()=>{
    const playback=publicPath('100305')+'&prepare=true';
    expect((await mf.dispatchFetch(base+playback)).status).toBe(200);const before=resolutions;
    const state=await(await call('/api/integrations/music/source')).json() as {revision:number};const r=state.revision;
    expect((await call('/api/integrations/music/source/import','POST',{revision:r,script:'/** @name 单渠道 */ SINGLE_CHANNEL'})).status).toBe(200);
    expect((await call('/api/integrations/music/source/test','POST',{revision:r+1,track:{source:'netease',id:'123'}})).status).toBe(200);
    expect((await call('/api/integrations/music/source/activate','POST',{revision:r+2})).status).toBe(200);
    expect((await call('/api/integrations/music/search','POST',{channel:'qq',query:'有效但未声明渠道'})).status).toBe(400);
    expect((await call('/api/integrations/music/search','POST',{channel:'netease',query:'有效关键词'})).status).toBe(200);
    const updated=await mf.dispatchFetch(base+playback);expect(updated.status).toBe(200);expect(updated.headers.get('x-music-resolution')).toBe('fresh');expect(resolutions-before).toBe(2);
    const current=await(await call('/api/integrations/music/source')).json() as {revision:number};
    expect((await call('/api/integrations/music/source/disable','POST',{revision:current.revision})).status).toBe(200);
    const disabled=await mf.dispatchFetch(base+playback);expect(disabled.status).toBe(503);expect(resolutions-before).toBe(2);
  });

});
