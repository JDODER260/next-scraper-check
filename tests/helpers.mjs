// Builds the site in tests/site with the Next.js that is installed, and starts it the way a real one is started.
import { spawn } from "node:child_process";
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const nextFolder = dirname(createRequire(import.meta.url).resolve("next/package.json"));
export const version = JSON.parse(readFileSync(join(nextFolder, "package.json"), "utf8")).version;
const has16 = Number(version.split(".")[0]) >= 16;
const next = join(nextFolder, "dist/bin/next");
export const [HOME, CLOUD, GOOGLE] = ["8.20.30.40", "3.10.20.30", "66.249.64.5"]; // made-up visitors, in test-lists.bin
export const BROWSER = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36",
  "accept-language": "en-US,en;q=0.9",
  "sec-fetch-mode": "navigate",
};
export const CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'";

// What an answer is.
export const asksIn = (answer) => answer.status === 403 && answer.text.includes('class="cf-turnstile"');
export const good = (next, why = "cloud") => ({ "cf-turnstile-response": "good", next, why });
// They passed: a page that goes on by itself, and where to.
export const goesOnTo = (answer) => (answer.status === 200 ? /http-equiv="refresh" content="0;url=([^"]*)"/.exec(answer.text)?.[1] : `status ${answer.status}`);
export const cookieOf = (answer) => ({ cookie: answer.headers["set-cookie"][0].split(";")[0] });

/** A copy of the site, with its own next.config and with proxy.ts or middleware.ts. */
export async function build(name, config) {
  const folder = join(here, ".sites", name);
  rmSync(folder, { recursive: true, force: true });
  cpSync(join(here, "site"), folder, { recursive: true });
  // The package itself, laid down where npm would put it.
  const installed = join(folder, "node_modules/next-scraper-check");
  for (const part of ["dist", "package.json"]) cpSync(join(here, "..", part), join(installed, part), { recursive: true });
  const matcher = '["/((?!_next/static|_next/image|favicon.ico).*)"]';
  if (has16) writeFileSync(join(folder, "proxy.ts"), `import { guard } from "./guard";\nexport const proxy = guard;\nexport const config = { matcher: ${matcher} };\n`);
  else writeFileSync(join(folder, "middleware.ts"), `import { guard } from "./guard";\nexport const middleware = guard;\nexport const config = { runtime: "nodejs", matcher: ${matcher} };\n`);
  writeFileSync(join(folder, "next.config.mjs"), config);
  const { code, said } = await finished(spawn(process.execPath, [next, "build", folder], { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" } }));
  if (code) throw new Error(`next build failed:\n${said}`);
  return folder;
}

const finished = (child) =>
  new Promise((done) => {
    let said = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (piece) => (said += piece));
    child.on("close", (code) => done({ code, said }));
  });

const freePort = () =>
  new Promise((done) => {
    const server = createServer().listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });

/** The site, running on a port of its own. */
export async function start(folder, env = {}) {
  const port = await freePort();
  const alone = join(folder, ".next/standalone/tests/.sites", folder.split(/[\\/]/).at(-1), "server.js");
  const args = existsSync(alone) ? [alone] : [next, "start", folder, "-p", String(port), "-H", "127.0.0.1"];
  const keys = { SCRAPER_CHECK_SITE_KEY: "site-key", SCRAPER_CHECK_SECRET_KEY: "secret-key", LISTS: join(here, "test-lists.bin"), HEADER: "X-Real-IP" };
  const child = spawn(process.execPath, args, { env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1", PORT: String(port), HOSTNAME: "127.0.0.1", ...keys, ...env } });
  const site = { said: "" };
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (piece) => (site.said += piece));
  site.stop = () => new Promise((done) => (child.once("close", done), child.kill()));
  site.get = (path, from = HOME, { method = "GET", headers = {}, body } = {}) =>
    new Promise((done, failed) => {
      const sent = { ...BROWSER, ...(from && { "x-real-ip": from }), "x-forwarded-proto": "https", ...headers };
      const asked = request({ host: "127.0.0.1", port, path, method, headers: sent }, (answer) => {
        const pieces = [];
        answer.on("data", (piece) => pieces.push([Date.now(), String(piece)]));
        answer.on("end", () => done({ status: answer.statusCode, headers: answer.headers, pieces, text: pieces.map(([, one]) => one).join("") }));
      });
      asked.on("error", failed);
      asked.end(body);
    });
  site.post = (path, from, fields, headers = {}) =>
    site.get(path, from, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(fields).toString() });
  for (let tries = 0; ; tries++) {
    try {
      await site.get("/api/hello");
      return site;
    } catch (error) {
      if (tries > 150) throw new Error(`${error.message}\n${site.said}`);
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}
