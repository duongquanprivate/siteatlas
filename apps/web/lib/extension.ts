import "server-only";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Khi chạy standalone, cwd là .next/standalone/apps/web; khi next dev/start là apps/web.
const DIR = join(process.cwd(), "private");
export const EXTENSION_ZIP = join(DIR, "siteatlas-extension.zip");

export interface ExtensionBuild { name: string; version: string; size: number; files: number; builtAt: string }

export function extensionBuild(): ExtensionBuild | null {
  const f = join(DIR, "extension.json");
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as ExtensionBuild) : null;
}
