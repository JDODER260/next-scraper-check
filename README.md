# next-scraper-check

An **"Are you human?" page for the visitors of your Next.js site who look like scrapers and AI crawlers**, and only for them.

Most people never see it. A visitor who does ticks a box once and isn't asked again for 12 hours. **No address is ever blocked**:
everybody gets the check instead, so a real person behind a VPN can go on.

It is for sites you run yourself with `next start` or the standalone server, behind a web server of your own (nginx, Caddy...). Next.js 15.5 or newer.

## Set it up

```
npm install next-scraper-check scraper-check
```

1. Make two free keys for your site at [Cloudflare Turnstile](https://www.cloudflare.com/products/turnstile/) (or hCaptcha, or reCAPTCHA v2).
   Your site doesn't have to be behind Cloudflare.
2. Make `proxy.ts` beside your `app` or `pages` folder:

```ts
import { scraperCheck } from "next-scraper-check";

export const proxy = scraperCheck({
  siteKey: "...",                              // or SCRAPER_CHECK_SITE_KEY and
  secretKey: process.env.TURNSTILE_SECRET,     // SCRAPER_CHECK_SECRET_KEY in the environment
  listsFile: "/var/lib/mysite/addresses.bin",  // where the address lists are kept
  addressHeader: "X-Real-IP",                  // what your own web server writes the visitor's address in
  exemptPaths: ["/api/", "/webhooks/"],        // what programs are meant to use
  contact: "help@example.com",                 // for who can't do the check
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
```

3. Have your web server write that header, so a visitor can't, and let nobody reach Next.js around it: `next start -H 127.0.0.1`. In nginx:

```
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-Proto $scheme;
proxy_set_header Host $host;
```

4. Download the address lists, now and every week (cron), or set `autoUpdate: true` and the site does it by itself:

```
npx scraper-check --lists-file /var/lib/mysite/addresses.bin update-lists
```

Until there are keys, lists and an `addressHeader`, nobody is asked anything, and the log says so. To see who would be asked first, set `onlyWatch: true`.

**Without a web server in front, it can't work:** Next.js doesn't tell `proxy.ts` where a connection comes from, and what a visitor says about that can't be trusted.

**An API isn't a page.** Programs are supposed to use it, so put it in `exemptPaths`, or they get the check.

**Next.js 15.5:** the file is `middleware.ts`, it exports `middleware`, and its `config` needs `runtime: "nodejs"` too.

## Who is asked

Programs that say they are scrapers, addresses of known scrapers, rented servers, VPNs and Tor, browsers that don't send what a real one always
sends, whoever asks for hidden files like `/.env`, and anybody who opens more than 300 different pages in a minute.

**Never asked:** people who are signed in, whoever passed, the real crawlers of Google, Bing, Apple and DuckDuckGo, uptime monitors, your own server,
Next.js's own files, and anything but opening a page (so no form and no Server Action). When something breaks (the store, the lists, the provider),
the visitor gets through.

## In Next.js

* **Signed in:** tell it how, with the request that `proxy.ts` gets: `signedIn: (request) => request.cookies.has("session")` is quick, but anybody can type a
  cookie. Better is your sign-in library's own check of the session. It is only called for who would be asked, and may be `async`.
* **A proxy of your own** goes second, and runs for everybody who isn't asked: `scraperCheck({ ... }, (request, event) => { ... })`.
* **Links:** Next.js fetches the pages behind the links on the screen, so one person opens many. That is why the limits are 300 pages a minute and
  3,000 an hour here (`pagesAMinute`, `pagesAnHour`). Who is asked while clicking a link gets the check as a page of its own.
* **Pictures in `public/`** count as pages too. Leave them out in the `matcher`, or put their folder in `staticPaths`. Don't leave `.css` out:
  the check's own page has one.
* **`basePath`:** write it in front in `exemptPaths` and `staticPaths`: `/shop/api/`.
* **A Content-Security-Policy in `next.config`:** give the same text as `csp`, and the check page gets it with the check's box let in. One that your own
  proxy sends needs nothing.
* **A cache or CDN** in front answers for pages it kept, and those never reach the check.
* **robots.txt**, to ask the AI crawlers to stay out, in `app/robots.ts`:

```ts
import { aiCrawlers } from "next-scraper-check";

export default function robots() {
  return { rules: [aiCrawlers(), { userAgent: "*", allow: "/" }] };
}
```

* **A server of your own** (`server.js`)? Then you don't need this package: put
  [scraper-check](https://github.com/JDODER260/scraper-check-js)'s `nodeMiddleware` in front of Next.js's handler.
* **"Edge" and serverless hosting:** it needs Node.js, a file to read and memory that stays. It wasn't tried on Vercel or the like.

## Settings and the rest

[Every setting](https://github.com/JDODER260/scraper-check-js#settings), and what to do with several processes (Redis), is explained at scraper-check, which
holds all the rules. It also has the commands to ask why somebody would be asked, and to see or delete what is kept about them.

* Your server sends nothing about your visitors to anybody. Only who is asked meets the provider, who then sees their address and browser.
  [Words for your privacy policy](https://jdoder260.github.io/django-scraper-check/legal/).
* **Not in this version**, but in [the one for Django](https://github.com/JDODER260/django-scraper-check): learning from your own visits, and admin pages.
* A scraper that runs a real browser on a home connection and reads slowly gets in. This makes copying a whole site slow and dear, not impossible.

## Use at your own risk

This comes as it is, with no warranty. You are responsible for your own site and for keeping to the laws that apply to it. As far as the law allows, the
authors aren't liable for anything that comes from using it. [The whole notice](https://github.com/JDODER260/next-scraper-check/blob/main/DISCLAIMER.md).

[MIT](https://github.com/JDODER260/next-scraper-check/blob/main/LICENSE). This project has nothing to do with Vercel, Cloudflare, hCaptcha, Google or any other company named here.
