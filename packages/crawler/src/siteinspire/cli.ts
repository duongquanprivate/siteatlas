// npm run siteinspire:login   -> đăng nhập (device flow)
// npm run siteinspire:tools   -> liệt kê tool của Siteinspire MCP
import { login } from "./auth.js";
import { listTools } from "./client.js";
import { createAdminClient } from "@siteatlas/core";
import { fetchSiteinspireTags } from "../sources/siteinspire.js";
import { setSiteTags } from "../pool.js";

const cmd = process.argv[2];
if (cmd === "login") {
  await login();
} else if (cmd === "tools") {
  for (const t of await listTools()) {
    console.log(`\n## ${t.name}\n${t.description ?? ""}\ninput: ${JSON.stringify(t.inputSchema?.properties ?? {})}`);
  }
} else if (cmd === "tags") {
  // Gắn tag Siteinspire cho mọi website nguồn siteinspire đã có
  const db = createAdminClient();
  const { data, error } = await db.from("sites").select("id, title, source_url").eq("source", "siteinspire").order("id");
  if (error) throw new Error(error.message);
  for (const s of data ?? []) {
    try {
      const tags = await fetchSiteinspireTags(s.source_url);
      await setSiteTags(db, s.id, tags);
      console.log(`#${s.id} ${s.title}: ${tags.map((t) => t.name).join(", ") || "(không có tag)"}`);
    } catch (e) {
      console.log(`#${s.id} ${s.title}: lỗi ${(e as Error).message}`);
    }
    await new Promise((r) => setTimeout(r, 800));
  }
} else {
  console.log("Usage: siteinspire <login|tools|tags>");
  process.exit(1);
}
