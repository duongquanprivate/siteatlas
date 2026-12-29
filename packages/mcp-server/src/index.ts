import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createReadClient, screenshotUrl } from "@siteatlas/core";

const db = createReadClient(); // anon key: chỉ đọc
const server = new McpServer({ name: "siteatlas", version: "0.0.1" });

const text = (v: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(v, null, 2) }] });

server.tool(
  "search_designs",
  "Tìm giao diện tham khảo theo từ khóa, tag (page_type, industry, style, component...) và nguồn.",
  { text: z.string().optional(), tags: z.array(z.string()).optional(), source: z.string().optional(), limit: z.number().default(10) },
  async ({ text: q, tags, source, limit }) => {
    const { data, error } = await db.rpc("search_designs", { q: q ?? null, tag_names: tags ?? null, src: source ?? null, lim: limit });
    if (error) throw new Error(error.message);
    return text((data ?? []).map((r: any) => ({ ...r, imageUrl: screenshotUrl(r.path) })));
  },
);

server.tool(
  "get_design",
  "Lấy chi tiết một site: URL, tag, ảnh.",
  { siteId: z.number() },
  async ({ siteId }) => {
    const { data, error } = await db
      .from("sites")
      .select("*, screenshots(id, kind, path, screenshot_tags(confidence, tags(category, name)))")
      .eq("id", siteId)
      .single();
    if (error) throw new Error(error.message);
    return text(data);
  },
);

server.tool(
  "list_tags",
  "Liệt kê các tag hiện có, có thể lọc theo category.",
  { category: z.string().optional() },
  async ({ category }) => {
    let query = db.from("tags").select("category, name").order("category");
    if (category) query = query.eq("category", category);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return text(data);
  },
);

await server.connect(new StdioServerTransport());
