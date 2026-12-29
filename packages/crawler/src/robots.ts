import robotsParser from "robots-parser";
import { BOT_NAME } from "./capture.js";

export interface Robots { isAllowed(url: string): boolean }

/** Đọc robots.txt của website. Không đọc được thì coi như cho phép (theo chuẩn). */
export async function loadRobots(origin: string): Promise<Robots> {
  const robotsUrl = new URL("/robots.txt", origin).href;
  try {
    const res = await fetch(robotsUrl, { headers: { "User-Agent": BOT_NAME }, signal: AbortSignal.timeout(10_000) });
    const txt = res.ok ? await res.text() : "";
    const parser = robotsParser(robotsUrl, txt);
    return { isAllowed: (url) => parser.isAllowed(url, BOT_NAME) !== false };
  } catch {
    return { isAllowed: () => true };
  }
}
