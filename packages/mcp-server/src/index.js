import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
const server = new McpServer({ name: "siteatlas", version: "0.0.1" });
// TODO: nối với core db. Hiện trả về placeholder.
server.tool("search_designs", "Tìm giao diện tham khảo theo từ khóa và tag (page_type, industry, style, component...).", { text: z.string().optional(), tags: z.array(z.string()).optional(), limit: z.number().default(10) }, async () => ({ content: [{ type: "text", text: "not implemented" }] }));
server.tool("get_design", "Lấy chi tiết một site: URL, tag, đường dẫn screenshot.", { id: z.number() }, async () => ({ content: [{ type: "text", text: "not implemented" }] }));
server.tool("list_tags", "Liệt kê các tag hiện có theo category.", { category: z.string().optional() }, async () => ({ content: [{ type: "text", text: "not implemented" }] }));
await server.connect(new StdioServerTransport());
