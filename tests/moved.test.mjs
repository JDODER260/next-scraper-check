import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { asksIn, build, CLOUD, cookieOf, CSP, goesOnTo, good, start, version } from "./helpers.mjs";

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
