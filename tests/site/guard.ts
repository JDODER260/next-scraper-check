// What proxy.ts and middleware.ts of the test sites use. The provider is played by this file: the token "good" passes.
import { NextResponse, type NextRequest } from "next/server";
import { type NextSettings, scraperCheck } from "next-scraper-check";

const real = globalThis.fetch;
globalThis.fetch = async (input, init) =>
  String(input).includes("siteverify") ? Response.json({ success: String(init?.body).includes("response=good") }) : real(input, init);

const settings: NextSettings = {
  listsFile: process.env["LISTS"] ?? "",
  addressHeader: process.env["HEADER"] ?? "",
  exemptPaths: ["/api/"],
  contact: "help@example.com",
  signedIn: (request: NextRequest) => request.cookies.get("session")?.value === "somebody",
};
if (process.env["CSP"]) settings.csp = process.env["CSP"];

export const guard = scraperCheck(settings, (request) => {
  const answer = NextResponse.next();
  answer.headers.set("x-own-proxy", request.nextUrl.pathname);
  return answer;
});
