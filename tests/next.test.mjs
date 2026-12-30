import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { build, CLOUD, CSP, GOOGLE, HOME, start, version } from "./helpers.mjs";

const HUMAN = "/are-you-human";
const asksIn = (answer) => answer.status === 403 && answer.text.includes('class="cf-turnstile"');
const good = (next, why = "cloud") => ({ "cf-turnstile-response": "good", next, why });
// They passed: a page that goes on by itself, and where to.
const goesOnTo = (answer) => (answer.status === 200 ? /http-equiv="refresh" content="0;url=([^"]*)"/.exec(answer.text)?.[1] : `status ${answer.status}`);
const cookieOf = (answer) => ({ cookie: answer.headers["set-cookie"][0].split(";")[0] });

describe(`Next.js ${version}, next start`, () => {
  let folder, site;
  before(async () => {
    folder = await build("plain", "export default {};\n");
    site = await start(folder);
  });
  after(() => site?.stop());

  test("a person gets the page, through the site's own proxy", async () => {
    const page = await site.get("/item/7");
    assert.equal(page.status, 200);
    assert.match(page.text, /Slow part/);
    assert.equal(page.headers["x-own-proxy"], "/item/7");
  });

  test("a page still comes in pieces", async () => {
    const { pieces } = await site.get("/item/8", HOME, { headers: { "accept-encoding": "identity" } });
    assert.ok(pieces.at(-1)[0] - pieces[0][0] > 150, "the first part didn't come before the slow one");
  });

  test("a rented server is asked, passes, and isn't asked again", async () => {
    const asked = await site.get("/item/1?color=red", CLOUD);
    assert.ok(asksIn(asked));
    assert.match(asked.headers["cache-control"], /no-store/);
    assert.equal(asked.headers["x-own-proxy"], undefined);
    assert.match(asked.text, /name="next" value="\/item\/1\?color=red"/);
    assert.match(asked.text, /action="\/are-you-human"/);
    const wrong = await site.post(HUMAN, CLOUD, { ...good("/item/1"), "cf-turnstile-response": "bad" });
    assert.ok(asksIn(wrong));
    const passed = await site.post(HUMAN, CLOUD, good("/item/1?color=red"));
    assert.equal(goesOnTo(passed), "/item/1?color=red");
    assert.match(passed.headers["cache-control"], /no-store/);
    assert.match(passed.headers["set-cookie"][0], /^scraper_check_pass=v1\..*HttpOnly.*Secure|^scraper_check_pass=v1\..*Secure.*HttpOnly/i);
    assert.equal((await site.get("/item/1?color=red", CLOUD, { headers: cookieOf(passed) })).status, 200);
  });

  test("going on never leaves the site, whatever name it is asked by", async () => {
    for (const next of ["https://evil.example/", "//evil.example", "/\\evil.example"]) {
      assert.equal(goesOnTo(await site.post(HUMAN, CLOUD, good(next))), "/");
    }
    const named = await site.post(HUMAN, CLOUD, good("/item/2"), { host: "shop.example", "x-forwarded-host": "shop.example" });
    assert.equal(goesOnTo(named), "/item/2");
    const odd = await site.post(HUMAN, CLOUD, good('/item/"><script>alert(1)</script>?a=1&b=2'));
    assert.equal(goesOnTo(odd), "/item/%22%3E%3Cscript%3Ealert(1)%3C/script%3E?a=1&amp;b=2");
    assert.doesNotMatch(odd.text, /<script>/);
  });

  test("the check's own page and its style", async () => {
    assert.equal((await site.get(HUMAN, CLOUD)).status, 200);
    assert.equal((await site.get(`${HUMAN}/`, CLOUD)).headers.location, HUMAN);
    const style = await site.get(`${HUMAN}/style.css`, CLOUD);
    assert.equal(style.status, 200);
    assert.match(style.headers["content-type"], /^text\/css/);
  });

  test("what the browser fetches for a link is asked too, and counts as the page itself", async () => {
    const fetched = await site.get("/item/1?_rsc=abc&size=2", CLOUD, { headers: { rsc: "1" } });
    assert.ok(asksIn(fetched));
    assert.match(fetched.text, /name="next" value="\/item\/1\?size=2"/);
    // Not Next.js's own kind of answer, so its router opens the address as a page.
    assert.match(fetched.headers["content-type"], /^text\/html/);
  });

  test("the pages folder, and its data", async () => {
    assert.match((await site.get("/old")).text, /from the pages folder/);
    assert.ok(asksIn(await site.get("/old", CLOUD)));
    const data = /"buildId":"([^"]+)"/.exec((await site.get("/old")).text)[1];
    assert.equal((await site.get(`/_next/data/${data}/old.json`)).status, 200);
    assert.ok(asksIn(await site.get(`/_next/data/${data}/old.json`, CLOUD)));
  });

  test("never asked: Google, people who are signed in, the API, forms, robots.txt, Next.js's files", async () => {
    assert.equal((await site.get("/", GOOGLE)).status, 200);
    assert.equal((await site.get("/", CLOUD, { headers: { cookie: "session=somebody" } })).status, 200);
    assert.deepEqual(JSON.parse((await site.get("/api/hello", CLOUD)).text), { hello: "there" });
    assert.deepEqual(JSON.parse((await site.get("/api/hello", CLOUD, { method: "POST", body: "a form" })).text), { got: "a form" });
    const robots = await site.get("/robots.txt", CLOUD);
    assert.match(robots.text, /User-Agent: GPTBot[^]*Disallow: \//i);
    const file = /\/_next\/static\/[^"\\]+\.js/.exec((await site.get("/")).text)[0];
    for (let i = 0; i < 5; i++) assert.equal((await site.get(file, CLOUD)).status, 200);
  });

  test("hidden files, scrapers by name, and programs", async () => {
    assert.ok(asksIn(await site.get("/.env", "8.20.30.41")));
    assert.ok(asksIn(await site.get("/", "8.20.30.41"))); // and that address from then on
    assert.ok(asksIn(await site.get("/", HOME, { headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.2)" } })));
    assert.ok(asksIn(await site.get("/", HOME, { headers: { "user-agent": "python-requests/2.32" } })));
  });

  test("300 different pages in a minute, not 60", async () => {
    const at = (page) => site.get(`/api-list/${page}`, "8.20.30.42");
    const first = await Promise.all(Array.from({ length: 250 }, (_, page) => at(page)));
    assert.ok(!first.some(asksIn));
    const more = await Promise.all(Array.from({ length: 100 }, (_, page) => at(250 + page)));
    assert.ok(more.some(asksIn));
  });

  test("a visitor can't talk himself out of it with other headers", async () => {
    assert.ok(asksIn(await site.get("/", CLOUD, { headers: { "x-forwarded-for": GOOGLE, "x-middleware-subrequest": "proxy:proxy:proxy:proxy:proxy" } })));
  });

  test("without addressHeader, lists or keys nobody is asked, and it says why", async () => {
    const cases = [[{ HEADER: "" }, /addressHeader isn't set/], [{ LISTS: "" }, /listsFile isn't set/], [{ SCRAPER_CHECK_SITE_KEY: "" }, /siteKey and secretKey/]];
    await Promise.all(cases.map(async ([env, words]) => {
      const off = await start(folder, env);
      try {
        assert.equal((await off.get("/", CLOUD)).status, 200);
        assert.match(off.said, words);
      } finally {
        await off.stop();
      }
    }));
    const missing = await start(folder, { LISTS: join(mkdtempSync(join(tmpdir(), "scraper-check-")), "none.bin") });
    assert.equal((await missing.get("/", CLOUD)).status, 200);
    await missing.stop();
  });

  test("nothing went wrong on the way", () => assert.doesNotMatch(site.said, /error|failed/i));
});

describe(`Next.js ${version}, standalone, with a basePath, slashes at the end and a policy`, () => {
  let site;
  before(async () => {
    const headers = `[{ source: "/:path*", headers: [{ key: "Content-Security-Policy", value: ${JSON.stringify(CSP)} }] }]`;
    const config = `export default { basePath: "/shop", trailingSlash: true, output: "standalone", headers: async () => ${headers} };\n`;
    site = await start(await build("moved", config), { CSP });
  });
  after(() => site?.stop());

  test("a rented server is asked, passes and goes on, all under the basePath", async () => {
    const asked = await site.get("/shop/item/1/", CLOUD);
    assert.ok(asksIn(asked));
    assert.match(asked.text, /action="\/shop\/are-you-human"/);
    assert.match(asked.text, /href="\/shop\/are-you-human\/style\.css"/);
    assert.equal((await site.get("/shop/are-you-human/style.css", CLOUD)).status, 200);
    const moved = await site.post("/shop/are-you-human", CLOUD, good("/shop/item/1/"));
    assert.equal(moved.status, 308); // a browser posts the same form again there
    const passed = await site.post(moved.headers.location, CLOUD, good("/shop/item/1/"));
    assert.equal(goesOnTo(passed), "/shop/item/1/");
    assert.equal((await site.get("/shop/item/1/", CLOUD, { headers: cookieOf(passed) })).status, 200);
  });

  test("the policy lets the check's box in on the check page, and nowhere else", async () => {
    assert.equal((await site.get("/shop/")).headers["content-security-policy"], CSP);
    const asked = (await site.get("/shop/", CLOUD)).headers["content-security-policy"];
    assert.match(asked, /script-src 'self' 'unsafe-inline' https:\/\/challenges\.cloudflare\.com/);
    assert.match(asked, /frame-src 'self' https:\/\/challenges\.cloudflare\.com/);
  });

  test("nothing went wrong on the way", () => assert.doesNotMatch(site.said, /error|failed/i));
});
