import { Resolver } from 'node:dns/promises';
import { Agent, request } from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';

// A source often asks the same host for a token and then the recording. The
// HTTPS agent keys reuse by the checked address and TLS server name.
const connections = new Agent({
  keepAlive: true,
  maxSockets: 4,
  maxTotalSockets: 16,
  maxFreeSockets: 1,
  timeout: 8000,
});

export function sourceHosts(raw: string) {
  const hosts = [
    ...new Set(
      raw
        .toLowerCase()
        .split(/[\s,，]+/)
        .filter(Boolean),
    ),
  ];
  if (
    hosts.length > 16 ||
    hosts.some(
      (host) =>
        host.length > 253 ||
        isIP(host) ||
        !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,58}[a-z0-9])$/.test(host) ||
        !URL.canParse('https://' + host),
    )
  )
    throw Error('hosts');
  return hosts;
}

export type SourceRequest = {
  method?: string;
  headers?: Record<string, string>;
  body?: string | Record<string, unknown> | unknown[];
  form?: Record<string, string>;
};

// Resolve once and connect to that public address. TLS still verifies the original hostname.
export async function sourceRequest(
  url: URL,
  options: SourceRequest,
  signal: AbortSignal,
  maxBytes: number,
) {
  if (url.protocol !== 'https:' || url.port || url.username || url.password || isIP(url.hostname))
    throw Error('url');
  signal.throwIfAborted();
  const resolver = new Resolver({ timeout: 1100, tries: 2 });
  const cancelDns = () => resolver.cancel();
  signal.addEventListener('abort', cancelDns, { once: true });
  const addresses = await resolver
    .resolve4(url.hostname)
    .finally(() => signal.removeEventListener('abort', cancelDns));
  if (!addresses.length || addresses.some((ip) => ipaddr.parse(ip).range() !== 'unicast'))
    throw Error('address');
  signal.throwIfAborted();
  const headers: Record<string, string> = { host: url.hostname, 'accept-encoding': 'identity' };
  for (const [name, value] of Object.entries(options.headers || {})) {
    if (
      /^(accept|content-type|user-agent|authorization|x-[a-z0-9-]+|range)$/i.test(name) &&
      typeof value === 'string' &&
      value.length < 4096
    )
      headers[name.toLowerCase()] = value;
  }
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'POST' && method !== 'HEAD') throw Error('method');
  let body = options.form ? new URLSearchParams(options.form).toString() : options.body;
  if (options.form) headers['content-type'] = 'application/x-www-form-urlencoded';
  // LX sources can pass a JSON object directly (for example Molan's resolve
  // request). Apply the same byte limit after serialization, before sending it.
  if (body !== null && typeof body === 'object' && /^application\/json(?:\s*;|$)/i.test(headers['content-type'] || ''))
    body = JSON.stringify(body);
  if (body !== undefined && (typeof body !== 'string' || Buffer.byteLength(body) > 16384))
    throw Error('body');
  return new Promise<Response>((done, fail) => {
    const req = request(
      {
        hostname: addresses[0],
        servername: url.hostname,
        path: url.pathname + url.search,
        method,
        headers,
        signal,
        agent: connections,
      },
      (res) => {
        const parts: Buffer[] = [];
        let length = 0;
        res.on('error', fail);
        res.on('data', (part: Buffer) => {
          length += part.length;
          if (length > maxBytes) req.destroy(new Error('response size'));
          else parts.push(part);
        });
        res.on('end', () => {
          const status = res.statusCode || 502;
          const responseHeaders = new Headers();
          for (const key of ['content-type', 'content-range', 'content-length']) {
            const value = res.headers[key];
            if (typeof value === 'string') responseHeaders.set(key, value);
          }
          done(
            new Response([204, 205, 304].includes(status) ? null : new Uint8Array(Buffer.concat(parts)), {
              status,
              headers: responseHeaders,
            }),
          );
        });
      },
    );
    req.on('error', fail);
    req.end(body);
  });
}
