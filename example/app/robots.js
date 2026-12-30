import { aiCrawlers } from "next-scraper-check";

export default function robots() {
  return { rules: [aiCrawlers(), { userAgent: "*", allow: "/" }] };
}
