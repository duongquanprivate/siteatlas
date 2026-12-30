// Gọi API quét tự động của web Siteatlas bằng phiên đăng nhập admin của extension.
import { ADMIN_URL } from "../config.js";
import { accessToken } from "./supabase.js";
const ORIGIN = new URL(ADMIN_URL).origin;
/** action: review | finalize-page | finalize-site. Quá 5 phút thì bỏ. */
export async function scanApi(action, id, extra = {}) {
  const r = await fetch(`${ORIGIN}/api/extension/scan`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify({ action, id, ...extra }),
    signal: AbortSignal.timeout(290000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Máy chủ trả lỗi ${r.status}`);
  return j;
}
