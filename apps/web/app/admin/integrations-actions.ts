"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { MobbinMcp, disconnect, getAccessToken } from "../../lib/mobbin";
import { revalidatePath } from "next/cache";

async function admin() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) throw new Error("Không có quyền");
  return db;
}

export type TestResult =
  | { ok: true; server?: string; tools: { name: string; description?: string; params: string[] }[] }
  | { ok: false; error: string };

/** Gọi Mobbin MCP: initialize + tools/list. */
export async function testMobbin(): Promise<TestResult> {
  try {
    const db = await admin();
    const mcp = new MobbinMcp(await getAccessToken(db));
    const info = await mcp.init();
    const tools = await mcp.listTools();
    return {
      ok: true,
      server: info ? `${info.name ?? ""} ${info.version ?? ""}`.trim() : undefined,
      tools: tools.map((t) => ({ name: t.name, description: t.description, params: Object.keys(t.inputSchema?.properties ?? {}) })),
    };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function disconnectMobbin() {
  await disconnect(await admin());
  revalidatePath("/admin/integrations");
}
