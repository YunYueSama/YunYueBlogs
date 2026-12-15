/** This bridge runs inside the guest VM. Its only I/O is a bounded queue drained by the host. */
export const lxBridge = String.raw`
globalThis.window = globalThis;
globalThis.console = { log(){}, info(){}, warn(){}, error(){}, debug(){}, group(){}, groupEnd(){} };
const bridge = (() => {
  const digest = globalThis.lxDigest;
  delete globalThis.lxDigest;
  let handler, manifest, result, failed = false, active = false, seq = 0;
  const queue = [], callbacks = new Map(), timers = new Map();
  globalThis.setTimeout = (fn, ms=0) => {
    if (timers.size >= 16) throw Error('timers');
    const id = ++seq; timers.set(id, [Date.now()+Math.max(0, Number(ms)||0),fn]); return id;
  };
  globalThis.clearTimeout = id => timers.delete(id);
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  globalThis.btoa = str => {
    let out = '';
    for(let i=0;i<str.length;i+=3) {
      const v=(str.charCodeAt(i)<<16)|((str.charCodeAt(i+1)||0)<<8)|(str.charCodeAt(i+2)||0);
      out += alphabet[v>>>18]+alphabet[(v>>>12)&63]+(i+1<str.length?alphabet[(v>>>6)&63]:'=')+(i+2<str.length?alphabet[v&63]:'=');
    } return out;
  };
  globalThis.atob = str => {
    let bits=0, count=0, out='';
    for(const c of str.replace(/\s/g,'')) {
      if(c==='=') break;
      const value=alphabet.indexOf(c);
      if(value<0)throw Error('base64');
      bits=(bits<<6)|value; count+=6;
      if(count>=8){count-=8;out+=String.fromCharCode((bits>>>count)&255);}
    }
    return out;
  };
  const buffer = {
    from(input,encoding='utf8') {
      if(typeof input!=='string')return new Uint8Array(input);
      if(encoding==='hex')return Uint8Array.from(input.match(/../g)||[],s=>parseInt(s,16));
      const s=encoding==='base64'?atob(input):unescape(encodeURIComponent(input));
      return Uint8Array.from(s,c=>c.charCodeAt(0));
    },
    bufToString(input,encoding='utf8') {
      const bytes=new Uint8Array(input);
      if(encoding==='hex')return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
      const s=Array.from(bytes,b=>String.fromCharCode(b)).join('');
      return encoding==='base64'?btoa(s):decodeURIComponent(escape(s));
    }
  };
  const request = (url, options, cb) => {
    if (!active) { Promise.resolve().then(()=>cb(Error('initialization offline'))); return ()=>{}; }
    if (seq>128 || queue.length>=8) throw Error('requests');
    const id=++seq; callbacks.set(id,cb); queue.push({id,url,options}); return ()=>callbacks.delete(id);
  };
  globalThis.lx = {
    EVENT_NAMES:{request:'request',inited:'inited',updateAlert:'updateAlert'},
    env:'desktop', version:'2.0.0', currentScriptInfo:{name:'Music source'},
    utils:{buffer,crypto:{md5:input=>typeof input==='string'
      ?digest(input,'utf8'):digest(buffer.bufToString(input,'hex'),'hex')}},
    request, on:(event,fn)=>{ if(event==='request')handler=fn; },
    send:async(event,data)=>{ if(event==='inited' && data?.status!==false) manifest=data?.sources; }
  };
  return {
    platforms:()=>Object.entries(manifest||{}).filter(([,v])=>v.actions?.includes('musicUrl') && v.qualitys?.includes('320k')).map(([k])=>k),
    canSearch:platform=>manifest?.[platform]?.actions?.includes("search") === true,
    ready:()=>typeof handler==='function',
    allowRequests:()=>{ active=true; },
    start:input=>{ active=true; Promise.resolve().then(()=>handler(input)).then(v=>{
      if(input.action !== 'search'){result=v;return;}
      const list=Array.isArray(v) ? v : v?.list;
      if(!Array.isArray(list)){failed=true;return;}
      result=JSON.stringify(list.slice(0,15).map(row=>{
        const out={};
        for(const key of ['id','songmid','hash','name','singer','albumName','duration','interval','pic','albumId']){
          const val=row?.[key];
          if(typeof val==='string' || typeof val==='number')out[key]=String(val).slice(0,key==='pic'?2000:256);
        }
        const high=row?._types?.['320k']?.hash;
        if(typeof high==='string')out.highHash=high.slice(0,64);
        return out;
      }));
    }).catch(()=>{failed=true}); },
    state:()=>({result:typeof result==='string'?result:null,failed:failed || (result!==undefined && typeof result!=='string'),queue:queue.splice(0), timer:timers.size?Math.min(...Array.from(timers.values(),v=>v[0])):null}),
    tick:()=>{for(const [id,[when,fn]] of timers)if(when<=Date.now()){timers.delete(id);fn();}},
    deliver:(id,err,res)=>{const cb=callbacks.get(id);callbacks.delete(id);if(cb)cb(err?Error('source request failed'):null,res,res?.body);}
  };
})();
`;
