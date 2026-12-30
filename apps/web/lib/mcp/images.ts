import "server-only";
import sharp from "sharp";
import { imageUrl } from "../supabase";

/** Mỗi đoạn ảnh cao 1600px CSS. Desktop ảnh 1x (rộng 1440–2560px, mặc định 1920px), mobile ảnh 2x (780px). */
export const SLICE_CSS = 1600;
const SPEC = {
  desktop: { scale: 1, outWidth: 1000 },
  mobile: { scale: 2, outWidth: 450 },
} as const;
export type Device = keyof typeof SPEC;

export const sliceCount = (cssHeight: number | null | undefined) => Math.max(1, Math.ceil((cssHeight ?? SLICE_CSS) / SLICE_CSS));

/** Cắt một đoạn ảnh và thu nhỏ để gửi cho AI (JPEG base64). */
export async function sliceImage(path: string, device: Device, slice: number, opts: { outWidth?: number; cssHeight?: number } = {}) {
  const res = await fetch(imageUrl(path), { cache: "no-store" });
  if (!res.ok) throw new Error(`Không tải được ảnh (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  const img = sharp(buf);
  const meta = await img.metadata();
  const { scale, outWidth } = SPEC[device];
  const width = meta.width ?? 1;
  const total = meta.height ?? 1;
  const h = Math.round((opts.cssHeight ?? SLICE_CSS) * scale);
  const top = Math.min(slice * Math.round(SLICE_CSS * scale), Math.max(0, total - 1));
  const height = Math.min(h, total - top);
  const out = await img
    .extract({ left: 0, top, width, height })
    .resize({ width: Math.min(opts.outWidth ?? outWidth, width) })
    .jpeg({ quality: 72, mozjpeg: true })
    .toBuffer();
  return { data: out.toString("base64"), mimeType: "image/jpeg" as const, slices: Math.max(1, Math.ceil(total / Math.round(SLICE_CSS * scale))) };
}
