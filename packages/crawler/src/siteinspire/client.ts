// Client MCP tối giản cho Siteinspire (Streamable HTTP, JSON-RPC).
import { MCP_URL, USER_AGENT, getAccessToken } from "./auth.js";

let sessionId: string | undefined;
let nextId = 1;

async function send(body: object): Promise<any> {
  const res = await fetch(MCP_URL, {
    method: "POST",
    headers: {
      "User-Agent": USER_AGENT,
      Authorization: `Bearer ${await getAccessToken()}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...(sessionId ? { "Mcp-Session-Id": sessionId } : {}),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  });
  sessionId = res.headers.get("mcp-session-id") ?? sessionId;
  const text = await res.text();
  if (!res.ok) throw new Error(`Siteinspire MCP ${res.status}: ${text.slice(0, 300)}`);
  if (!text) return undefined;
  // Có thể trả JSON hoặc SSE ("data: {...}")
  const json = res.headers.get("content-type")?.includes("text/event-stream")
    ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).pop()
    : text;
  const msg = JSON.parse(json!);
  if (msg.error) throw new Error(`Siteinspire MCP error: ${JSON.stringify(msg.error)}`);
  return msg.result;
}

async function ensureSession() {
  if (sessionId) return;
  await send({
    jsonrpc: "2.0", id: nextId++, method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "siteatlas", version: "0.1" } },
  });
  await send({ jsonrpc: "2.0", method: "notifications/initialized" });
}

export async function listTools() {
  await ensureSession();
  return (await send({ jsonrpc: "2.0", id: nextId++, method: "tools/list" })).tools as any[];
}

export async function callTool(name: string, args: Record<string, unknown> = {}) {
  await ensureSession();
  return send({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } });
}
