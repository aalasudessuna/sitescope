import http from 'node:http';
import https from 'node:https';
import zlib from 'node:zlib';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import { lookup as dnsLookup } from 'node:dns';

// SiteScope fetches addresses typed by strangers. Without these limits anyone could use
// the server to read its private network (server-side request forgery, SSRF).

const TIMEOUT_MS = 8000;
const MAX_REDIRECTS = 5;
const MAX_BYTES = 3 * 1024 * 1024;

export class AuditError extends Error {}

const blocked = new BlockList();
const blockedV4: [string, number][] = [
  ['0.0.0.0', 8], // this network
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved
];
for (const [net, prefix] of blockedV4) blocked.addSubnet(net, prefix, 'ipv4');

// Public IPv6 addresses live in 2000::/3, so everything outside it is refused.
const publicV6 = new BlockList();
publicV6.addSubnet('2000::', 3, 'ipv6');
for (const [net, prefix] of [
  ['2001::', 23], // protocol assignments, includes Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 can wrap a private IPv4 address
] as [string, number][]) {
  blocked.addSubnet(net, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family === 6) return publicV6.check(address, 'ipv6') && !blocked.check(address, 'ipv6');
  return false;
}

export function normalizeUrl(input: string): URL {
  const text = input.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    throw new AuditError('Bu geçerli bir adres değil. Örnek: ornek.com');
  }
  assertAllowed(url);
  return url;
}

function assertAllowed(url: URL) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new AuditError('Sadece http ve https adresleri denetlenebilir.');
  }
  if (url.port !== '' || url.username || url.password) {
    throw new AuditError('Port veya kullanıcı bilgisi içeren adresler denetlenemez.');
  }
  // URL turns forms such as 2130706433 or 0x7f.1 into a normal IPv4 address first.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublicAddress(host)) throw new AuditError(PRIVATE_MESSAGE);
}

const PRIVATE_MESSAGE = 'Bu adres herkese açık bir siteye ait değil, denetlenemez.';

// Runs when the socket connects. Checking the address here, instead of before the request,
// means DNS cannot answer with a public address first and a private one afterwards.
const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, '', 0);
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new AuditError(PRIVATE_MESSAGE), '', 0);
    }
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

export interface Page {
  html: string;
  status: number;
  ms: number;
  finalUrl: string;
}

interface Hop {
  status: number;
  location?: string;
  html: string;
}

function request(url: URL, signal: AbortSignal): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    const req = client.get(
      url,
      {
        signal,
        lookup: publicOnlyLookup,
        headers: {
          'User-Agent': 'SiteScopeBot/1.0 (+https://github.com/aalasudessuna/sitescope)',
          Accept: 'text/html,application/xhtml+xml',
          'Accept-Encoding': 'gzip',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.destroy();
          return resolve({ status, location: res.headers.location, html: '' });
        }
        if (!/html/i.test(res.headers['content-type'] ?? 'text/html')) {
          res.destroy();
          return reject(new AuditError('Bu adres bir web sayfası döndürmüyor.'));
        }

        const zipped = res.headers['content-encoding'] === 'gzip';
        const body = zipped ? res.pipe(zlib.createGunzip()) : res;
        const chunks: Buffer[] = [];
        let size = 0;
        body.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            res.destroy();
            reject(new AuditError('Sayfa denetlemek için çok büyük (3 MB üstü).'));
            return;
          }
          chunks.push(chunk);
        });
        body.on('end', () => resolve({ status, html: Buffer.concat(chunks).toString('utf8') }));
        body.on('error', reject);
        res.on('error', reject);
      },
    );
    req.on('error', reject);
  });
}

export async function fetchPage(input: string): Promise<Page> {
  let url = normalizeUrl(input);
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const start = Date.now();

  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await request(url, signal);
      if (res.location === undefined) {
        return { html: res.html, status: res.status, ms: Date.now() - start, finalUrl: url.href };
      }
      url = new URL(res.location, url);
      assertAllowed(url);
    }
  } catch (error) {
    if (error instanceof AuditError) throw error;
    if (signal.aborted) throw new AuditError('Site 8 saniye içinde yanıt vermedi.');
    // Low-level messages can describe the server's own network, so they stay out of the reply.
    throw new AuditError('Siteye bağlanılamadı. Adresi kontrol edip tekrar dene.');
  }
  throw new AuditError('Site çok fazla yönlendirme yapıyor.');
}
