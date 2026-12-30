// npm install && npm run lists && npm run build && npm start, then:
//
//   curl -i -H "X-Real-IP: 3.5.140.2" http://localhost:3000/     a rented server: gets the check
//   curl -i http://localhost:3000/                               nobody says where this comes from: gets the page
//
// The keys are Turnstile's own for testing: they always pass. See the check itself at http://localhost:3000/are-you-human
import { scraperCheck } from "next-scraper-check";

export const proxy = scraperCheck({
  siteKey: "1x00000000000000000000AA",
  secretKey: "1x0000000000000000000000000000000AA",
  listsFile: "addresses.bin",
  addressHeader: "X-Real-IP",
  exemptPaths: ["/api/"],
  contact: "help@example.com",
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
