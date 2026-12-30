/** The check in front of a Next.js site: export const proxy = scraperCheck({ ... }) in proxy.ts. */
import type { NextFetchEvent, NextRequest } from "next/server.js";
import { type Answer, escapeHtml, ScraperCheck, type Settings, toResponse, webVisitOf } from "scraper-check";

export { escapeHtml, MemoryStore, type Page, type Reason, RedisStore, ScraperCheck, type Settings, SettingsError, WHY } from "scraper-check";

type Later<T> = T | Promise<T>;
/** What proxy.ts may give back. Nothing means "go on". */
type Said = Response | null | undefined | void;
/** A proxy of your own. */
export type Proxy = (request: NextRequest, event: NextFetchEvent) => Later<Said>;

export interface NextSettings extends Partial<Settings<NextRequest>> {
  /** The Content-Security-Policy that next.config sends with every page, if it does. The check page then gets the same
   *  one with the check's box let in. */
  csp?: string | undefined;
}

/** Next.js fetches the pages behind the links on the screen, so one person opens many. */
const PAGES_A_MINUTE = 300;
const PAGES_AN_HOUR = 3000;
/** Without a slash at the end, like Next.js's own addresses. */
const HUMAN_PATH = "/are-you-human";
/** Next.js's own files. */
const FILES = ["/_next/static/", "/_next/image"];

function make({ csp: _, ...settings }: NextSettings): ScraperCheck<NextRequest> {
  const check = new ScraperCheck<NextRequest>({ pagesAMinute: PAGES_A_MINUTE, pagesAnHour: PAGES_AN_HOUR, humanPath: HUMAN_PATH, ...settings });
  const { enabled, siteKey, secretKey, listsFile, addressHeader, log } = check.settings;
  if (enabled && siteKey && secretKey && listsFile && !addressHeader) {
    log.warn("scraper-check: addressHeader isn't set. Next.js doesn't tell where a visitor comes from, only the server in front of it does, so nobody is asked anything.");
  }
  return check;
}

/** The function for proxy.ts (Next.js 16) or middleware.ts (15.5, with runtime: "nodejs").
 *
 *  Give it your settings, and your own proxy if you have one: it runs for everybody who isn't asked. */
export function scraperCheck(given: NextSettings | ScraperCheck<NextRequest>, own?: Proxy): (request: NextRequest, event: NextFetchEvent) => Promise<Said> {
  const check = given instanceof ScraperCheck ? given : make(given);
  const policy = given instanceof ScraperCheck ? undefined : given.csp;
  return async (request, event) => {
    const { basePath } = request.nextUrl;
    if (!FILES.some((start) => request.nextUrl.pathname.startsWith(start))) {
      // The address of the connection isn't known here. "" makes the core go by addressHeader, and by nothing else.
      const visit = webVisitOf(request, { remote: "", prefix: basePath, native: request });
      const answer = await check.check({ ...visit, target: withoutRsc(visit.target) });
      if (answer) {
        if (answer.asking && policy) answer.headers.push(["Content-Security-Policy", check.csp(policy)]);
        return toResponse(goingOn(answer));
      }
    }
    return own?.(request, event);
  };
}

/** A redirect, as a page that goes on by itself. Next.js takes only whole addresses in a redirect, and 15.5 then sends
 *  visitors to the address it has itself, behind your web server: https://localhost:3000/... */
function goingOn(answer: Answer): Answer {
  const where = answer.headers.find(([name]) => name === "Location")?.[1];
  if (!where) return answer;
  const url = escapeHtml(where);
  return {
    ...answer,
    status: 200,
    headers: [
      ...answer.headers.filter(([name]) => !["Location", "Content-Type", "Content-Length"].includes(name)),
      ["Content-Type", "text/html; charset=utf-8"],
      ["X-Robots-Tag", "noindex, nofollow"],
    ],
    body: `<!doctype html>\n<meta http-equiv="refresh" content="0;url=${url}">\n<title>...</title>\n<a href="${url}">${url}</a>\n`,
  };
}

/** Next.js puts _rsc on the address when it fetches a page for a link: it is the same page. */
function withoutRsc(target: string): string {
  const [path = "", ...rest] = target.split("?");
  const query = rest.join("?").split("&").filter((one) => !/^_rsc(?:=|$)/.test(one)).join("&");
  return query ? `${path}?${query}` : path;
}

/** For app/robots.ts: asks the AI crawlers to stay out. { rules: [aiCrawlers(), { userAgent: "*", allow: "/" }] } */
export function aiCrawlers(): { userAgent: string[]; disallow: string } {
  return { userAgent: [...new ScraperCheck({ enabled: false }).names.current.robots], disallow: "/" };
}
