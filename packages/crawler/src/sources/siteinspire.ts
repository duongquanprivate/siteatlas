import type { Source, SiteRef } from "../types.js";
import { callTool } from "../siteinspire/client.js";

const PAGE_SIZE = 50;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface SiWebsite {
  id: number;
  title: string;
  url: string;          // trang trên Siteinspire
  websiteUrl?: string;  // website thật
  publishedAt?: string;
  screenshotUrl?: string;
  credits?: unknown[];
}

/** Lấy danh sách qua MCP chính thức của Siteinspire (cần `npm run siteinspire:login`). */
export const siteinspire: Source = {
  name: "siteinspire",
  async *list(): AsyncIterable<SiteRef> {
    for (let page = 1; ; page++) {
      const res = await callTool("list_websites", { page, pageSize: PAGE_SIZE, sortBy: "publishedAt", sortDirection: "desc" });
      const data = (res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? "{}")) as { websites?: SiWebsite[] };
      const sites = data.websites ?? [];
      if (sites.length === 0) return;
      for (const w of sites) {
        if (!w.websiteUrl) continue; // không có link website thật
        yield {
          externalId: String(w.id),
          sourceUrl: w.url,
          url: w.websiteUrl,
          title: w.title,
          publishedAt: w.publishedAt,
          meta: { siteinspireScreenshot: w.screenshotUrl, credits: w.credits ?? [] },
        };
      }
      await sleep(1000); // lịch sự với MCP của Siteinspire
    }
  },
};

const CONTEXT_TO_CATEGORY: Record<string, string> = { style: "style", type: "site_type", subject: "subject" };

/** Tag Siteinspire của một website (phong cách, loại site, lĩnh vực) qua get_website. */
export async function fetchSiteinspireTags(sourceUrl: string): Promise<{ category: string; name: string }[]> {
  const res = await callTool("get_website", { url: sourceUrl });
  const data = (res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? "{}")) as { categories?: { context: string; name: string }[] };
  return (data.categories ?? [])
    .filter((c) => CONTEXT_TO_CATEGORY[c.context])
    .map((c) => ({ category: CONTEXT_TO_CATEGORY[c.context], name: c.name }));
}
