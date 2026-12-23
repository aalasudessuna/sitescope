# SiteScope

Instant SEO, accessibility, and performance audits for any URL — built with Next.js, TypeScript, and Tailwind CSS.

## Overview

SiteScope analyzes a website's HTML and returns a weighted health score (0–100) along with a detailed breakdown of what's working and what isn't — covering SEO fundamentals, accessibility basics, and lightweight performance signals.

## Features

- 🔍 **SEO checks** — title tag, meta description, canonical URL, Open Graph tags, heading structure
- ♿ **Accessibility checks** — image alt text, `lang` attribute, accessible button labels
- ⚡ **Performance signals** — response time, HTTP status, inline style usage
- 📊 **Weighted scoring** — each check contributes to an overall site health score
- 🎨 **Clean, dark UI** — built with Tailwind CSS

## Tech Stack

- [Next.js 16](https://nextjs.org/) (App Router)
- [TypeScript](https://www.typescriptlang.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Cheerio](https://cheerio.js.org/) for server-side HTML parsing

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) and enter any URL to run an audit.

## Project Structure

```
app/
├── api/audit/route.ts   # API route that runs the audit
├── page.tsx              # Main UI
└── layout.tsx             # Root layout
lib/
├── audit-engine.ts        # Core scoring and check logic
└── safe-fetch.ts          # Downloads the page without exposing the server's network
```

## Security

The server downloads an address typed by a stranger, so it has to be protected against server-side request forgery (SSRF):

- Only `http` and `https` on their default ports are allowed
- Private, loopback, link-local, and reserved addresses are refused, for IPv4 and IPv6
- The address is checked at the moment the socket connects, so a DNS answer cannot change in between
- Every redirect goes through the same checks
- Responses are limited to 3 MB and 8 seconds

There is no rate limit yet, so add one before running a busy public copy.

## Tests

```bash
npm test
```

## Roadmap

- [ ] Rate limiting per visitor
- [ ] Accounts and audit history
- [ ] Lighthouse-style performance metrics
- [ ] Exportable PDF reports

## Author

Built by [Sude Suna](https://github.com/aalasudessuna) as part of a portfolio project.
