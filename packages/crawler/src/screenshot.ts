import type { ScreenshotKind } from "@siteatlas/core";

export interface ShotResult { kind: ScreenshotKind; path: string; width: number; height: number }

// TODO: Playwright - mở URL, đóng cookie banner, chờ lazy-load, chụp desktop full + viewport + mobile.
export async function captureSite(_url: string, _outDir: string): Promise<ShotResult[]> {
  throw new Error("not implemented");
}
