// So sánh ảnh bằng difference hash (dHash): ảnh thu nhỏ 17x16 xám, so độ sáng từng cặp điểm cạnh nhau.
// Chịu được thay đổi nhỏ (chữ chạy, animation nhẹ) nhưng phân biệt được khi menu/modal mở ra.
import sharp from "sharp";
import { DESKTOP } from "./capture.js";

const W = 17, H = 16; // 16x16 = 256 bit

export async function dhash(image: Buffer, viewportHeight?: number): Promise<Uint8Array> {
  let img = sharp(image);
  // Ảnh full-page: chỉ so phần màn hình đầu tiên
  if (viewportHeight) {
    const meta = await img.metadata();
    const scale = (meta.width ?? DESKTOP.width) / DESKTOP.width; // ảnh chụp ở chiều rộng khác (ảnh cũ) thì quy đổi về cùng tỉ lệ
    const h = Math.min(meta.height ?? viewportHeight, Math.round(viewportHeight * scale));
    img = sharp(await img.extract({ left: 0, top: 0, width: meta.width!, height: h }).toBuffer());
  }
  const px = await img.grayscale().resize(W, H, { fit: "fill" }).raw().toBuffer();
  const bits = new Uint8Array(256);
  for (let y = 0; y < H; y++) for (let x = 0; x < W - 1; x++) bits[y * 16 + x] = px[y * W + x] > px[y * W + x + 1] ? 1 : 0;
  return bits;
}

/** Tỉ lệ khác nhau 0..1 */
export function distance(a: Uint8Array, b: Uint8Array): number {
  let d = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) d++;
  return d / a.length;
}

/** Ngưỡng: khác dưới 12% coi như cùng một màn hình (đo trên ảnh thật của Dirt Baby). */
export const SAME_THRESHOLD = 0.12;

export const toHex = (bits: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bits.length; i += 4) s += ((bits[i] << 3) | (bits[i + 1] << 2) | (bits[i + 2] << 1) | bits[i + 3]).toString(16);
  return s;
};
export const fromHex = (hex: string) => {
  const bits = new Uint8Array(hex.length * 4);
  for (let i = 0; i < hex.length; i++) {
    const n = parseInt(hex[i], 16);
    bits.set([(n >> 3) & 1, (n >> 2) & 1, (n >> 1) & 1, n & 1], i * 4);
  }
  return bits;
};
