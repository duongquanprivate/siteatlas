import type { ScreenshotKind } from "@siteatlas/core";

export interface ShotResult { kind: ScreenshotKind; buffer: Buffer; width: number; height: number }

// TODO: Playwright - mở URL, đóng cookie banner, chờ lazy-load, chụp desktop full + viewport + mobile.
export async function captureSite(_url: string): Promise<ShotResult[]> {
  throw new Error("not implemented");
}
