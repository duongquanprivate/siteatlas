// Phần hiển thị trong trình duyệt: con trỏ giả và nhãn số trên các phần tử bấm được.
import type { Page } from "playwright";

/** Con trỏ đỏ đi theo chuột (Playwright phát sự kiện chuột thật nên chỉ cần lắng nghe). */
export const CURSOR_SCRIPT = `
(() => {
  if (window.__saCursor) return; window.__saCursor = true;
  const add = () => {
    const c = document.createElement('div');
    c.id = '__sa_cursor';
    c.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;' +
      'background:rgba(255,40,40,.85);box-shadow:0 0 0 3px rgba(255,255,255,.9);z-index:2147483647;pointer-events:none;' +
      'transition:transform .08s;';
    document.documentElement.appendChild(c);
    document.addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    document.addEventListener('mousedown', () => { c.style.transform = 'scale(.6)'; }, true);
    document.addEventListener('mouseup', () => { c.style.transform = 'scale(1)'; }, true);
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', add) : add();
})();
`;

export interface Candidate {
  index: number;
  tag: string;
  role: string | null;
  text: string;
  href: string | null;
  x: number; y: number; w: number; h: number; // trong viewport
}

/** Tìm phần tử bấm được đang hiện trên màn hình và gắn nhãn số. */
export async function markCandidates(page: Page, limit = 60): Promise<Candidate[]> {
  return page.evaluate((limit) => {
    document.getElementById("__sa_marks")?.remove();
    const sel = 'a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],summary,' +
      'input[type=submit],input[type=button],[onclick],[aria-expanded],[aria-haspopup]';
    const out: any[] = [];
    const seen = new Set<Element>();
    for (const el of Array.from(document.querySelectorAll(sel))) {
      if (out.length >= limit) break;
      if (el.closest("#__sa_marks") || [...seen].some((s) => s.contains(el))) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
      const st = getComputedStyle(el);
      if (st.visibility === "hidden" || st.display === "none" || Number(st.opacity) === 0) continue;
      const cx = Math.min(Math.max(r.left + r.width / 2, 1), innerWidth - 1);
      const cy = Math.min(Math.max(r.top + r.height / 2, 1), innerHeight - 1);
      const top = document.elementFromPoint(cx, cy);
      if (!top || !(el.contains(top) || top.contains(el))) continue; // bị che
      seen.add(el);
      const text = ((el as HTMLElement).innerText || el.getAttribute("aria-label") || el.getAttribute("title") ||
        (el.querySelector("img") as HTMLImageElement | null)?.alt || "").replace(/\s+/g, " ").trim().slice(0, 80);
      out.push({
        index: out.length + 1, tag: el.tagName.toLowerCase(), role: el.getAttribute("role"), text,
        href: (el as HTMLAnchorElement).href || null, x: cx, y: cy, w: r.width, h: r.height,
        box: [r.left, r.top, r.width, r.height],
      });
    }
    const layer = document.createElement("div");
    layer.id = "__sa_marks";
    layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483646;";
    for (const c of out) {
      const [l, t, w, h] = c.box;
      const b = document.createElement("div");
      b.style.cssText = `position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${h}px;outline:2px solid #ff00aa;`;
      const n = document.createElement("span");
      n.textContent = String(c.index);
      // Nhãn đặt phía trên ô; ô sát mép trên thì đặt bên trong để không bị khuất
      n.style.cssText = `position:absolute;left:-2px;top:${t < 16 ? "0" : "-2px"};transform:${t < 16 ? "none" : "translateY(-100%)"};background:#ff00aa;color:#fff;` +
        "font:bold 12px/1 monospace;padding:2px 4px;border-radius:3px;";
      b.appendChild(n);
      layer.appendChild(b);
      delete c.box;
    }
    document.documentElement.appendChild(layer);
    return out;
  }, limit);
}

/** Ẩn/hiện con trỏ giả để không lọt vào ảnh chụp. */
export const setCursorVisible = (page: Page, visible: boolean) =>
  page.evaluate((v) => {
    const c = document.getElementById("__sa_cursor");
    if (c) c.style.display = v ? "" : "none";
  }, visible).catch(() => {});

export const clearMarks = (page: Page) => page.evaluate(() => document.getElementById("__sa_marks")?.remove()).catch(() => {});

/** Di chuột theo đường cong như người thật rồi bấm. */
export class HumanMouse {
  private x = 720;
  private y = 450;
  constructor(private page: Page) {}

  async moveTo(tx: number, ty: number) {
    const dist = Math.hypot(tx - this.x, ty - this.y);
    const steps = Math.max(12, Math.min(60, Math.round(dist / 15)));
    // Điểm điều khiển lệch ngẫu nhiên để đường đi cong
    const cx = (this.x + tx) / 2 + (Math.random() - 0.5) * dist * 0.4;
    const cy = (this.y + ty) / 2 + (Math.random() - 0.5) * dist * 0.4;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; // ease in-out
      const x = (1 - e) ** 2 * this.x + 2 * (1 - e) * e * cx + e ** 2 * tx;
      const y = (1 - e) ** 2 * this.y + 2 * (1 - e) * e * cy + e ** 2 * ty;
      await this.page.mouse.move(x, y);
      await this.page.waitForTimeout(8 + Math.random() * 8);
    }
    this.x = tx;
    this.y = ty;
  }

  async click(tx: number, ty: number) {
    await this.moveTo(tx + (Math.random() - 0.5) * 4, ty + (Math.random() - 0.5) * 4);
    await this.page.waitForTimeout(250 + Math.random() * 400); // hover
    await this.page.mouse.down();
    await this.page.waitForTimeout(60 + Math.random() * 60);
    await this.page.mouse.up();
  }

  /**
   * Cuộn như người dùng: con lăn chuột từ từ. Nếu trang không nhúc nhích thì thử cuộn khung bên trong
   * (trang dùng div overflow), rồi tới phím PageDown/PageUp. Trả vị trí sau khi cuộn.
   */
  async scroll(direction: 1 | -1): Promise<ScrollInfo & { moved: boolean }> {
    const before = await scrollInfo(this.page);
    const vh = this.page.viewportSize()!.height;
    const total = vh * 0.85 * direction;
    // Đưa chuột vào vùng cuộn được trước khi lăn
    if (before.box) await this.moveTo(before.box.x, before.box.y);
    const steps = 14;
    for (let i = 0; i < steps; i++) {
      await this.page.mouse.wheel(0, total / steps);
      await this.page.waitForTimeout(35);
    }
    await this.page.waitForTimeout(600);
    let after = await scrollInfo(this.page);

    if (Math.abs(after.y - before.y) < 5 && after.target === "container") {
      await this.page.evaluate((dy) => {
        const el = (window as any).__saScroller as Element | undefined;
        el?.scrollBy({ top: dy, behavior: "smooth" });
      }, total);
      await this.page.waitForTimeout(700);
      after = await scrollInfo(this.page);
    }
    if (Math.abs(after.y - before.y) < 5) {
      await this.page.keyboard.press(direction > 0 ? "PageDown" : "PageUp");
      await this.page.waitForTimeout(700);
      after = await scrollInfo(this.page);
    }
    return { ...after, moved: Math.abs(after.y - before.y) >= 5 };
  }
}

export interface ScrollInfo {
  target: "window" | "container" | "none";
  y: number;   // đã cuộn bao nhiêu px
  max: number; // tối đa cuộn được
  box?: { x: number; y: number }; // tâm vùng cuộn (để đặt chuột)
}

/** Vị trí cuộn của trang, hoặc của khung cuộn lớn nhất nếu trang không tự cuộn. */
export function scrollInfo(page: Page): Promise<ScrollInfo> {
  return page.evaluate(() => {
    const docMax = document.documentElement.scrollHeight - innerHeight;
    if (docMax > 20) return { target: "window" as const, y: scrollY, max: docMax, box: { x: innerWidth / 2, y: innerHeight / 2 } };
    let best: Element | null = null;
    let bestArea = 0;
    for (const el of Array.from(document.querySelectorAll("body *"))) {
      if (el.scrollHeight <= el.clientHeight + 20) continue;
      if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
      const r = el.getBoundingClientRect();
      const area = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
      if (area > bestArea) { best = el; bestArea = area; }
    }
    (window as any).__saScroller = best ?? undefined;
    if (!best || bestArea < innerWidth * innerHeight * 0.2) return { target: "none" as const, y: 0, max: 0 };
    const r = best.getBoundingClientRect();
    return {
      target: "container" as const, y: best.scrollTop, max: best.scrollHeight - best.clientHeight,
      box: { x: Math.max(r.left, 0) + Math.min(r.width, innerWidth) / 2, y: Math.max(r.top, 0) + Math.min(r.height, innerHeight) / 2 },
    };
  });
}
