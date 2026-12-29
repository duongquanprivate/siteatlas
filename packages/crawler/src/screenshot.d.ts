import type { ScreenshotKind } from "@siteatlas/core";
export interface ShotResult {
    kind: ScreenshotKind;
    path: string;
    width: number;
    height: number;
}
export declare function captureSite(_url: string, _outDir: string): Promise<ShotResult[]>;
