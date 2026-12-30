// Chạy discover đúng giờ mỗi ngày (giờ máy), tuỳ chọn quét luôn một phần hàng đợi sau đó.
export const parseTimes = (s: string): { h: number; m: number }[] => {
  const list = s.split(",").map((x) => x.trim()).filter(Boolean).map((x) => {
    const m = x.match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    if (!m) throw new Error(`Giờ không hợp lệ: "${x}". Dùng dạng HH:MM, cách nhau bằng dấu phẩy (vd. 08:00,20:00).`);
    return { h: Number(m[1]), m: Number(m[2]) };
  });
  if (!list.length) throw new Error("Chưa có giờ chạy nào.");
  return list;
};
/** Thời điểm chạy kế tiếp sau `from`. */
export function nextRun(times: { h: number; m: number }[], from = new Date()): Date {
  const cands: Date[] = [];
  for (let day = 0; day <= 1; day++) for (const t of times) {
    const d = new Date(from); d.setDate(d.getDate() + day); d.setHours(t.h, t.m, 0, 0);
    if (d.getTime() > from.getTime()) cands.push(d);
  }
  return cands.sort((a, b) => a.getTime() - b.getTime())[0];
}
export async function schedule(times: { h: number; m: number }[], job: () => Promise<void>, log: (m: string) => void = console.log): Promise<never> {
  for (;;) {
    const at = nextRun(times);
    log(`\nLần chạy kế tiếp: ${at.toLocaleString("vi-VN")}`);
    // setTimeout tối đa ~24 ngày; ngủ theo đoạn để chống lệch đồng hồ khi máy sleep
    while (Date.now() < at.getTime()) await new Promise((r) => setTimeout(r, Math.min(60_000, at.getTime() - Date.now())));
    log(`\n=== ${new Date().toLocaleString("vi-VN")} ===`);
    try { await job(); } catch (e) { log(`Lần chạy lỗi: ${(e as Error).message}`); }
  }
}
