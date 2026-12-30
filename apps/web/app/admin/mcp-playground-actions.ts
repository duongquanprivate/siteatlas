"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { TOOLS, callTool } from "../../lib/mcp/tools";

export type PlaygroundResult =
  | { ok: true; ms: number; texts: string[]; images: { src: string; label?: string }[]; isError: boolean }
  | { ok: false; error: string };
/** Gọi thử một tool MCP đúng như AI sẽ gọi (cùng code với /api/mcp). Chỉ admin. */
export async function runMcpTool(name: string, argsText: string): Promise<PlaygroundResult> {
  try {
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin.");
    if (!TOOLS.some((t) => t.name === name)) throw new Error("Tool không tồn tại");
    let args: Record<string, unknown> = {};
    if (argsText.trim()) {
      try { args = JSON.parse(argsText); } catch { throw new Error("Tham số không phải JSON hợp lệ."); }
      if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Tham số phải là một object JSON.");
    }
    const t0 = Date.now();
    try {
      const r = await callTool(name, args);
      const texts: string[] = [];
      const images: { src: string; label?: string }[] = [];
      for (const c of r.content) {
        if (c.type === "text") texts.push(c.text);
        else images.push({ src: `data:${c.mimeType};base64,${c.data}`, label: texts[texts.length - 1]?.slice(0, 120) });
      }
      return { ok: true, ms: Date.now() - t0, texts, images, isError: Boolean(r.isError) };
    } catch (e) {
      // Lỗi nghiệp vụ: AI cũng nhận được đúng thông báo này
      return { ok: true, ms: Date.now() - t0, texts: [(e as Error).message], images: [], isError: true };
    }
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
