import { newQuickJSWASMModuleFromVariant } from 'quickjs-emscripten-core';
import variant from '@jitl/quickjs-singlefile-cjs-release-sync';
import { setTimeout as wait } from 'node:timers/promises';
import { createHash } from 'node:crypto';
import { lxBridge } from './lx-bridge';
import { isLibrary, SourceVersionError } from './libraries';
import { sourceRequest, type SourceRequest } from './network';

const engine = newQuickJSWASMModuleFromVariant(variant);
type Run = { input: { action?:string; [key:string]:unknown }; hosts: string[] };
type Pending = { id: number; url: string; options?: SourceRequest };
type GuestState = { result: string | null; failed: boolean; queue: Pending[]; timer: number | null };

export async function runLx(code: string, run?: Run) {
  const runtime = (await engine).newRuntime();
  runtime.setMemoryLimit(12 * 1024 * 1024);
  runtime.setMaxStackSize(384 * 1024);
  const vm = runtime.newContext();
  const controller = new AbortController();
  const stop = AbortSignal.any([controller.signal, AbortSignal.timeout(7500)]);
  let cpuBudget = 250,
    sliceEnd = 0;
  runtime.setInterruptHandler(() => performance.now() >= sliceEnd || stop.aborted);
  function slice<T>(task: () => T): T {
    const start = performance.now();
    sliceEnd = start + cpuBudget;
    try {
      return task();
    } finally {
      cpuBudget -= performance.now() - start;
    }
  }
  function evaluate(source: string, read = false) {
    const result = slice(() => vm.evalCode(source, 'source.js', { type: 'global' }));
    if (result.error) {
      result.error.dispose();
      throw Error('script');
    }
    try {
      return read ? vm.getString(result.value) : '';
    } finally {
      result.value.dispose();
    }
  }
  function jobs() {
    for (let i = 0; i < 16; i++) {
      const result = slice(() => runtime.executePendingJobs(64));
      if (result.error) {
        result.error.dispose();
        throw Error('script');
      }
      if (result.value < 64) return;
    }
    throw Error('jobs');
  }
  try {
    // LX uses MD5 for its request protocol. Pass only bounded strings across
    // the VM boundary, without exposing a Node crypto object to guest code.
    const digest = vm.newFunction('lxDigest', (value, encoding) => {
      const input = vm.getString(value);
      if (input.length > 1048576) throw Error('digest size');
      return vm.newString(createHash('md5').update(input, vm.getString(encoding) === 'hex' ? 'hex' : 'utf8').digest('hex'));
    });
    vm.setProp(vm.global, 'lxDigest', digest);
    digest.dispose();
    evaluate(lxBridge);
    const version = /^[ \t*]*@version[ \t]+([^\s*]{1,64})/m.exec(code)?.[1];
    if (version) evaluate('lx.currentScriptInfo.version=' + JSON.stringify(version));
    evaluate('lx.currentScriptInfo.rawScript=' + JSON.stringify(code));
    if (run) evaluate('bridge.allowRequests()');
    evaluate(code);
    const search = run?.input.action === 'search';
    let platforms: string[] = [];
    const work = new Map<number, Promise<{ id: number; response: object | null }>>();
    let requests = 0;
    let networkRequests = 0;
    let missingHost = '';
    let versionRejected = false;
    async function fetchJob(job: Pending) {
      try {
        const url = new URL(job.url);
        if (!run!.hosts.includes(url.hostname)) {
          if (/^[a-z0-9.-]{1,253}$/.test(url.hostname)) missingHost = url.hostname;
          throw Error('host');
        }
        // Xinghai starts five connectivity probes alongside its token lookup.
        // Leave room for the address and fallback requests, still within the
        // same 7.5-second deadline and bounded response sizes/connections.
        if (++networkRequests > 16) throw Error('network budget');
        const res = await sourceRequest(url, job.options || {}, stop, 131072);
        let body: unknown = await res.text();
        try {
          body = JSON.parse(body as string);
        } catch {
          /* LX also accepts text responses. */
        }
        // V8 reports an obsolete client in an HTTP 200 body. Its own callback
        // discards that reason. Do not echo untrusted response text to Studio.
        if (body && typeof body === 'object' && 'code' in body && body.code === 6 &&
            'msg' in body && typeof body.msg === 'string' && body.msg.includes('脚本版本过低'))
          versionRejected = true;
        return {
          id: job.id,
          response: { statusCode: res.status, headers: Object.fromEntries(res.headers), body },
        };
      } catch {
        return { id: job.id, response: null };
      }
    }
    for (let rounds = 0; rounds < 64; rounds++) {
      stop.throwIfAborted();
      evaluate('bridge.tick()');
      jobs();
      // Some LX files register after their initial metadata request completes.
      // Initialization shares the guest's original time, CPU and network budgets.
      if (!platforms.length) {
        const declared: unknown = JSON.parse(evaluate('JSON.stringify(bridge.ready()?bridge.platforms():[])', true));
        if (!Array.isArray(declared)) throw Error('platform');
        platforms = declared.filter((p): p is string => typeof p === 'string' && /^[a-z0-9_-]{1,16}$/i.test(p)).slice(0, 32);
        if (platforms.length || !run) {
          if (!platforms.some(isLibrary)) throw Error('platform');
          if (!run) return { platforms, url: '' };
          if (search) {
            const platform = platforms.find(p => isLibrary(p) && (!run?.input.source || run.input.source === p) &&
              evaluate('String(bridge.canSearch('+JSON.stringify(p)+'))',true)==='true');
            if (!platform) return {platforms,url:'',searchUnsupported:true};
            run = {...run,input:{...run.input,source:platform}};
          }
          evaluate('bridge.start(' + JSON.stringify(run.input) + ')');
          jobs();
        }
      }
      const raw = evaluate('JSON.stringify(bridge.state())', true);
      if (raw.length > 65536) throw Error('result size');
      const state: GuestState = JSON.parse(raw);
      if (search && state.result) return {platforms,url:'',list:JSON.parse(state.result) as Record<string,string>[],platform:String(run!.input.source)};
      if (state.result && state.result.length < 8192) return { platforms, url: state.result };
      if (state.failed) {
        if (versionRejected) throw new SourceVersionError();
        throw Error(missingHost ? 'unlisted ' + missingHost : 'source');
      }
      for (const job of state.queue) {
        if (++requests > 24) throw Error('requests');
        work.set(job.id, fetchJob(job));
      }
      // An optional update check can be slower than the address lookup.
      // Deliver each completed LX callback independently, and abort extras after selection.
      if (work.size) {
        const next = Promise.race(work.values());
        const result =
          state.timer === null
            ? await next
            : await Promise.race([
                next,
                wait(Math.max(1, Math.min(7500, state.timer - Date.now())), null, { signal: stop }),
              ]);
        if (result) {
          work.delete(result.id);
          evaluate(
            'bridge.deliver(' +
              JSON.stringify(result.id) +
              ',' +
              (result.response === null) +
              ',' +
              JSON.stringify(result.response) +
              ')',
          );
        }
      } else if (state.timer !== null) {
        await wait(Math.max(1, Math.min(7500, state.timer - Date.now())), undefined, { signal: stop });
      } else throw Error('no result');
    }
    throw Error('runtime');
  } finally {
    controller.abort();
    vm.dispose();
    runtime.dispose();
  }
}
