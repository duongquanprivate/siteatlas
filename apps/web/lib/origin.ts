import type { NextRequest } from "next/server";
import { headers } from "next/headers";

function fromHost(host: string, proto?: string | null) {
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  return `${proto?.split(",")[0] ?? (local ? "http" : "https")}://${host}`;
}

/** Origin công khai của site (Hostinger đứng sau proxy nên đọc x-forwarded-*). */
export function publicOrigin(req: NextRequest): string {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  return fromHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? req.nextUrl.host, req.headers.get("x-forwarded-proto"));
}

/** Như publicOrigin nhưng dùng trong server component / server action. */
export async function originFromHeaders(): Promise<string> {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/$/, "");
  const h = await headers();
  return fromHost(h.get("x-forwarded-host") ?? h.get("host") ?? "localhost", h.get("x-forwarded-proto"));
}
