import { describe, expect, it } from 'vitest';
import { auditHtml } from './audit-engine';

const context = { url: 'https://ornek.com/', status: 200, ms: 100 };

const good = `<!doctype html><html lang="tr"><head>
  <title>Örnek bir sayfa başlığı</title>
  <meta name="description" content="Kısa açıklama">
  <meta name="viewport" content="width=device-width">
  <link rel="canonical" href="https://ornek.com/">
  <meta property="og:title" content="Örnek"><meta property="og:image" content="/a.png">
  </head><body><h1>Merhaba</h1><img src="a.png" alt=""><button aria-label="Kapat"></button></body></html>`;

function passed(html: string, id: string, extra = {}) {
  return auditHtml(html, { ...context, ...extra }).checks.find((c) => c.id === id)?.passed;
}

describe('auditHtml', () => {
  it('gives a complete page 100', () => {
    expect(auditHtml(good, context).score).toBe(100);
  });

  it('gives an empty, slow, failing page a low score', () => {
    expect(auditHtml('', { ...context, status: 500, ms: 5000 }).score).toBeLessThan(40);
  });

  it('accepts alt="" but not a missing alt', () => {
    expect(passed('<img src="a.png" alt="">', 'img-alt')).toBe(true);
    expect(passed('<img src="a.png">', 'img-alt')).toBe(false);
  });

  it('accepts a button named by its image', () => {
    expect(passed('<button><img src="a.png" alt="Ara"></button>', 'button-labels')).toBe(true);
    expect(passed('<button><img src="a.png" alt=""></button>', 'button-labels')).toBe(false);
  });

  it('wants exactly one h1', () => {
    expect(passed('<h1>a</h1><h1>b</h1>', 'single-h1')).toBe(false);
  });
});
