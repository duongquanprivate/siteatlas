"use server";
import { revalidatePath } from "next/cache";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";

export type QueueResult = { ok: true; added: number; duplicate: number; invalid: string[] } | { ok: false; error: string };
const MAX_URLS = 200;
/** Thêm nhiều website vào hàng đợi quét (sites.crawl_status = 'pending'). Mỗi dòng hoặc mỗi khoảng trắng là một URL. Tên miền đã có thì bỏ qua. */
export async function queueSites(raw: string): Promise<QueueResult> {
  try {
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    const tokens = [...new Set(String(raw).split(/[\s,;]+/).map((t) => t.trim()).filter(Boolean))];
    if (!tokens.length) throw new Error("Chưa nhập URL nào.");
    if (tokens.length > MAX_URLS) throw new Error(`Tối đa ${MAX_URLS} URL mỗi lần.`);
    const invalid: string[] = [];
    const byHost = new Map<string, URL>();
    for (const t of tokens) {
      try {
        const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
        if (!u.hostname.includes(".") || !/^[a-z0-9.-]+$/i.test(u.hostname)) throw new Error("host");
        const host = u.hostname.toLowerCase().replace(/^www\./, "");
        if (!byHost.has(host)) byHost.set(host, new URL(`${u.protocol}//${u.host.toLowerCase()}/`));
      } catch { invalid.push(t); }
    }
    // Bỏ tên miền đã có trong Siteatlas
    const { data: existing, error: eErr } = await db.from("sites").select("url").limit(10000);
    if (eErr) throw new Error(eErr.message);
    const have = new Set((existing ?? []).map((s: { url: string }) => { try { return new URL(s.url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } }));
    const fresh = [...byHost].filter(([h]) => !have.has(h));
    if (fresh.length) {
      const { error } = await db.from("sites").upsert(
        fresh.map(([host, u]) => ({ source: "manual", source_url: u.href, url: u.href, title: host, crawl_status: "pending", crawled_at: new Date().toISOString() })),
        { onConflict: "source_url", ignoreDuplicates: true },
      );
      if (error) throw new Error(error.message);
    }
    revalidatePath("/admin/sites");
    return { ok: true, added: fresh.length, duplicate: byHost.size - fresh.length, invalid };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
