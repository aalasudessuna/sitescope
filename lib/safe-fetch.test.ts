import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPage, isPublicAddress, normalizeUrl } from './safe-fetch';

afterEach(() => vi.restoreAllMocks());

describe('isPublicAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '0.0.0.0',
    '100.64.0.1', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '64:ff9b::7f00:1', '2002:7f00:1::', 'not-an-ip'])('refuses %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });

  it.each(['1.1.1.1', '140.82.112.3', '172.32.0.1', '2606:4700:4700::1111'])('allows %s', (address) => {
    expect(isPublicAddress(address)).toBe(true);
  });
});

describe('normalizeUrl', () => {
  it('adds https when the scheme is missing', () => {
    expect(normalizeUrl(' ornek.com ').href).toBe('https://ornek.com/');
  });

  it.each(['file:///etc/passwd', 'ftp://ornek.com', 'http://127.0.0.1', 'http://2130706433', 'http://0x7f.1',
    'http://[::1]', 'http://ornek.com:6379', 'http://user:pw@ornek.com', 'http://'])('refuses %s', (url) => {
    expect(() => normalizeUrl(url)).toThrow();
  });
});

describe('fetchPage', () => {
  it('refuses a public-looking name that resolves to a private address', async () => {
    await expect(fetchPage('http://localhost')).rejects.toThrow('herkese açık');
  });

  it('refuses a redirect to a private address', async () => {
    vi.spyOn(http, 'get').mockImplementation(((_url: URL, _options: object, done: (res: object) => void) => {
      done({ statusCode: 302, headers: { location: 'http://169.254.169.254/latest' }, destroy() {} });
      return { on() {} };
    }) as never);
    await expect(fetchPage('http://ornek.com')).rejects.toThrow('herkese açık');
  });

  it('hides low-level network errors', async () => {
    vi.spyOn(http, 'get').mockImplementation((() => {
      throw new Error('connect ECONNREFUSED 10.0.0.7');
    }) as never);
    await expect(fetchPage('http://ornek.com')).rejects.toThrow('Siteye bağlanılamadı');
  });
});
