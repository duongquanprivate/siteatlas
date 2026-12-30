"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { primeAi } from "../../lib/ai";
import { analyzeSectionImage, isSectionKind, type SectionAnalysis, type SectionKind } from "../../lib/section-analysis";
import { imageUrl } from "../../lib/supabase";

export type AnalyzeResult = { ok: true; analysis: SectionAnalysis } | { ok: false; error: string };
type Device = "desktop" | "mobile";

/** AI phân tích một ảnh section và lưu kết quả vào pages.sections[device][i].analysis. */
export async function analyzeSection(pageId: number, device: Device, index: number, preserveEdits = false): Promise<AnalyzeResult> {
  try {
    if (!Number.isInteger(pageId) || !Number.isInteger(index) || (device !== "desktop" && device !== "mobile")) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");

    await primeAi(db);
    const read = async () => {
      const { data, error } = await db.from("pages").select("sections").eq("id", pageId).single();
      if (error) throw new Error(error.message);
      return (data.sections ?? {}) as Record<Device, Record<string, any>[] | undefined>;
    };
    const target = (await read())[device]?.find((s) => s.i === index);
    if (!target) throw new Error("Không tìm thấy section");

    const r = await fetch(imageUrl(target.path));
    if (!r.ok) throw new Error(`Không tải được ảnh section (${r.status})`);
    const analysis = await analyzeSectionImage(Buffer.from(await r.arrayBuffer()), r.headers.get("content-type") ?? "image/jpeg", target);

    // Đọc lại ngay trước khi ghi để không đè kết quả của section khác.
    const sections = await read();
    const item = sections[device]?.find((s) => s.i === index);
    if (!item) throw new Error("Section đã bị thay đổi");
    // preserveEdits (dùng khi bổ sung hàng loạt): giữ phần người duyệt đã sửa, chỉ bổ sung loại section
    const result: SectionAnalysis = preserveEdits && item.analysis?.edited ? { ...item.analysis, kind: analysis.kind } : analysis;
    item.analysis = result;
    const { error } = await db.from("pages").update({ sections }).eq("id", pageId);
    if (error) throw new Error(error.message);
    return { ok: true, analysis: result };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export type EditableAnalysis = Pick<SectionAnalysis, "kind" | "content" | "has_image" | "has_text" | "has_heading" | "columns" | "asymmetric">;

/** Người duyệt sửa tay kết quả phân tích. Đánh dấu edited để biết đây không còn là kết quả thuần AI. */
export async function saveSectionAnalysis(pageId: number, device: Device, index: number, f: EditableAnalysis): Promise<AnalyzeResult> {
  try {
    if (!Number.isInteger(pageId) || !Number.isInteger(index) || (device !== "desktop" && device !== "mobile")) throw new Error("Dữ liệu không hợp lệ");
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) throw new Error("Phiên đăng nhập hết hạn hoặc không có quyền admin. Đăng nhập lại.");
    const { data, error: rErr } = await db.from("pages").select("sections").eq("id", pageId).single();
    if (rErr) throw new Error(rErr.message);
    const sections = (data.sections ?? {}) as Record<Device, Record<string, any>[] | undefined>;
    const item = sections[device]?.find((s) => s.i === index);
    if (!item) throw new Error("Không tìm thấy section");
    const analysis: SectionAnalysis = {
      ...(item.analysis ?? {}),
      ...(isSectionKind(f.kind) ? { kind: f.kind as SectionKind } : {}),
      content: String(f.content ?? "").trim().slice(0, 300),
      has_image: !!f.has_image,
      has_text: !!f.has_text,
      has_heading: !!f.has_heading,
      columns: Math.min(6, Math.max(1, Math.round(Number(f.columns) || 1))),
      asymmetric: !!f.asymmetric,
      edited: true,
      at: new Date().toISOString(),
    };
    item.analysis = analysis;
    const { error } = await db.from("pages").update({ sections }).eq("id", pageId);
    if (error) throw new Error(error.message);
    return { ok: true, analysis };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
