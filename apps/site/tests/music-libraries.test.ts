import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runLx } from '../src/lib/music-sources/runtime';
import { createXinghaiPlayback } from '../src/components/public/xinghai-playback';

test('导入只有 QQ 和酷我曲库的音源，按所选曲库搜索，未声明的曲库不能代搜', async () => {
  const code = "const config={actions:['musicUrl','search'],qualitys:['320k']};lx.send('inited',{sources:{tx:config,kw:config}});lx.on('request',({source})=>[{name:source,id:1}]);";
  assert.deepEqual((await runLx(code)).platforms, ['tx','kw']);
  const search = (source:string) => runLx(code, {hosts:[],input:{action:'search',source,info:{text:'月光'}}});
  assert.equal((await search('kw')).list?.[0]?.name, 'kw');
  assert.equal((await search('tx')).list?.[0]?.name, 'tx');
  assert.ok((await search('kg')).searchUnsupported);
});

test('星海在不同曲库的相同编号分别取址，不会命中另一个曲库的音频', async () => {
  const hosts:Record<string,string>={wy:'m.music.126.net',kw:'a.kuwo.cn',mg:'a.migu.cn',tx:'a.stream.qqmusic.qq.com'};
  const play = createXinghaiPlayback(async input => {
    const u=new URL(String(input));
    if(u.pathname.endsWith('token.php'))return Response.json({data:{token:'test'}});
    if(u.pathname.startsWith('/lx/api/')){
      const library=u.searchParams.get('source')!;
      assert.equal(u.searchParams.get('songmid'),'123');
      assert.equal(u.searchParams.get('quality'),'320k');
      return Response.json({code:200,br:320,url:'https://'+hosts[library]+'/track.mp3'});
    }
    const bytes=new Uint8Array(4096);bytes.set([255,251,224,0]);
    return new Response(bytes,{status:206,headers:{'content-range':'bytes 0-4095/6400000'}});
  });
  for (const platform of ['wy','tx','kw','mg'] as const) {
    const row = {id:'123',title:'测试',artist:'歌手',durationMs:160000,platform};
    const address = await play(row);
    assert.equal(new URL(address.url).hostname,hosts[platform]);
  }
});
test('星海主站断连后只向自带备用站重新申请会话，明确拒绝不会切站', async () => {
  for (const problem of ['offline','rejected']) {
    const origins = new Set<string>();
    const play = createXinghaiPlayback(async (input, options) => {
      const url=new URL(String(input));
      if(url.hostname.endsWith('.music.126.net')){
        const bytes=new Uint8Array(4096);bytes.set([255,251,224,0]);
        return new Response(bytes,{status:206,headers:{'content-range':'bytes 0-4095/6400000'}});
      }
      origins.add(url.hostname);
      if(url.pathname.endsWith('token.php'))return Response.json({data:{token:url.hostname}});
      assert.equal(new Headers(options?.headers).get('X-Token'),url.hostname);
      if(url.hostname==='yy1.zddyr.top'){
        if(problem==='offline')throw new TypeError('fetch failed');
        return Response.json({code:403},{status:403});
      }
      return Response.json({code:200,br:320,url:'https://m.music.126.net/sample.mp3'});
    });
    const request = play({id:'1',title:'示例',artist:'歌手',durationMs:160000});
    if(problem==='offline'){
      assert.equal((await request).quality,'320 kbps');
      assert.deepEqual([...origins],['yy1.zddyr.top','zrcdy.dpdns.org']);
    }else{
      await assert.rejects(request);
      assert.equal(origins.size,1);
    }
  }
});

test('网易云同一录音的标准版需要曲库明示极高版为空，取址后仍校验 MP3 大小和时长', async () => {
  const {verifiedLowerTier} = await import('../src/lib/music-sources/public-catalog');
  const native={platform:'wy',checkStandard:true,musicInfo:{songmid:'42'}};
  const recording={id:42,hMusic:null,duration:160000,fee:0,lMusic:{bitrate:128000,extension:'mp3',size:2560000,playTime:160000}};
  const size = (changes:object) => verifiedLowerTier(native,160000,async ()=>
    Response.json({code:200,songs:[{...recording,...changes}]}));
  for(const changes of [{hMusic:undefined},{hMusic:{bitrate:320000}},{id:43},{duration:20000},{fee:1},{lMusic:null}])
    assert.equal(await size(changes),undefined);
  const tier = await size({});
  assert.deepEqual(tier,{bitrate:128,size:2560000});
  assert.deepEqual(await size({mMusic:{...recording.lMusic,bitrate:192000,size:3840000}}),{bitrate:192,size:3840000});
  let actual=480000;
  const play=createXinghaiPlayback(async input=>{
    const url=new URL(String(input));
    if(url.pathname.endsWith('token.php'))return Response.json({data:{token:'fixture'}});
    if(url.pathname.startsWith('/lx/api/')){
      assert.equal(url.searchParams.get('source'),'wy');
      assert.equal(url.searchParams.get('quality'),'128k');
      return Response.json({code:200,br:128000,url:'https://m.music.126.net/test.mp3'});
    }
    const bytes=new Uint8Array(4096);bytes.set([255,251,144,0]);
    return new Response(bytes,{status:206,headers:{'content-range':'bytes 0-4095/'+actual,'content-type':'audio/mpeg'}});
  });
  const item={id:'42',title:'示例',artist:'歌手',durationMs:160000,tier};
  await assert.rejects(play(item));
  actual=2560000;
  assert.equal((await play(item)).quality,'128 kbps');
});
