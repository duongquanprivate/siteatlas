import { readFile } from "node:fs/promises";
import { NextResponse } from "next/server";
import { createSessionClient, isAdmin } from "../../../../lib/supabase-server";
import { EXTENSION_ZIP, extensionBuild } from "../../../../lib/extension";

export const dynamic = "force-dynamic";

// Chỉ admin tải được extension.
export async function GET() {
  const db = await createSessionClient();
  const { data: { user } } = await db.auth.getUser();
  if (!isAdmin(user)) return new NextResponse("Không có quyền", { status: 403 });

  const build = extensionBuild();
  try {
    const zip = await readFile(EXTENSION_ZIP);
    return new NextResponse(new Uint8Array(zip), {
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="siteatlas-extension-v${build?.version ?? "dev"}.zip"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return new NextResponse("Chưa có bản build extension. Chạy npm run build.", { status: 404 });
  }
}
