// Siteinspire MCP: OAuth (authorization code + PKCE, giống Mobbin) và client MCP tối giản. Chỉ dùng phía server.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
export const SITEINSPIRE_MCP = "https://siteinspire.com/mcp";
const ISSUER = "https://siteinspire.authkit.app";
const AUTHORIZE = `${ISSUER}/oauth2/authorize`;
const TOKEN = `${ISSUER}/oauth2/token`;
const REGISTER = `${ISSUER}/oauth2/register`;
const SCOPE = "openid profile email offline_access";
const UA = "SiteatlasBot/0.1 (+https://markdao.site)";
const PROVIDER = "siteinspire";
export const CALLBACK_PATH = "/api/oauth/siteinspire/callback";
export interface Integration {
  provider: string; client_id: string | null; redirect_uris: string[];
  access_token: string | null; refresh_token: string | null; expires_at: string | null;
  account: { email?: string; name?: string }; connected_at: string | null;
}
const b64url = (buf: Buffer) => buf.toString("base64url");
export async function getIntegration(db: SupabaseClient): Promise<Integration | null> {
  const { data, error } = await db.from("integrations").select("*").eq("provider", PROVIDER).maybeSingle();
  if (error) throw new Error(error.message);
  return data as Integration | null;
}
export async function ensureClient(db: SupabaseClient, redirectUri: string): Promise<string> {
  const row = await getIntegration(db);
  if (row?.client_id && row.redirect_uris.includes(redirectUri)) return row.client_id;
  const uris = Array.from(new Set([...(row?.redirect_uris ?? []), redirectUri]));
  const res = await fetch(REGISTER, {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": UA },
    body: JSON.stringify({
      client_name: "Siteatlas", redirect_uris: uris, grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE,
    }),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.client_id) throw new Error(`Đăng ký client Siteinspire thất bại (${res.status})`);
  const { error } = await db.from("integrations").upsert({ provider: PROVIDER, client_id: j.client_id, redirect_uris: uris, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
  return j.client_id;
}
export function newPkce() {
  const verifier = b64url(randomBytes(32));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()), state: b64url(randomBytes(16)) };
}
export function authorizeUrl(clientId: string, redirectUri: string, challenge: string, state: string) {
  const u = new URL(AUTHORIZE);
  u.search = new URLSearchParams({
    response_type: "code", client_id: clientId, redirect_uri: redirectUri, scope: SCOPE,
    state, code_challenge: challenge, code_challenge_method: "S256", resource: SITEINSPIRE_MCP,
  }).toString();
  return u.href;
}
async function tokenRequest(params: Record<string, string>) {
  const res = await fetch(TOKEN, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json", "User-Agent": UA },
    body: new URLSearchParams(params),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.access_token) throw new Error(`Siteinspire token lỗi (${res.status}): ${j.error_description ?? j.error ?? "không rõ"}`);
  return j as { access_token: string; refresh_token?: string; expires_in?: number; user?: { email?: string; first_name?: string } };
}
async function saveTokens(db: SupabaseClient, t: { access_token: string; refresh_token?: string; expires_in?: number }, extra: object = {}) {
  const { error } = await db.from("integrations").update({
    access_token: t.access_token,
    ...(t.refresh_token ? { refresh_token: t.refresh_token } : {}),
    expires_at: new Date(Date.now() + (Number(t.expires_in ?? 300) - 30) * 1000).toISOString(),
    updated_at: new Date().toISOString(),
    ...extra,
  }).eq("provider", PROVIDER);
  if (error) throw new Error(error.message);
}
export async function exchangeCode(db: SupabaseClient, clientId: string, code: string, verifier: string, redirectUri: string) {
  const t = await tokenRequest({
    grant_type: "authorization_code", code, code_verifier: verifier, client_id: clientId, redirect_uri: redirectUri, resource: SITEINSPIRE_MCP,
  });
  const account = t.user?.email ? { email: t.user.email, name: t.user.first_name } : {};
  await saveTokens(db, t, { account, connected_at: new Date().toISOString() });
}
/** Access token còn hạn, tự refresh nếu cần. */
export async function getAccessToken(db: SupabaseClient): Promise<string> {
  const row = await getIntegration(db);
  if (!row?.access_token && !row?.refresh_token) throw new Error("Chưa kết nối Siteinspire. Vào Kết nối để đăng nhập.");
  if (row.access_token && row.expires_at && Date.now() < new Date(row.expires_at).getTime()) return row.access_token;
  if (!row.refresh_token || !row.client_id) throw new Error("Token Siteinspire hết hạn, hãy kết nối lại ở trang Kết nối.");
  const t = await tokenRequest({ grant_type: "refresh_token", refresh_token: row.refresh_token, client_id: row.client_id });
  await saveTokens(db, t);
  return t.access_token;
}
export async function disconnect(db: SupabaseClient) {
  const { error } = await db.from("integrations").update({
    access_token: null, refresh_token: null, expires_at: null, account: {}, connected_at: null, updated_at: new Date().toISOString(),
  }).eq("provider", PROVIDER);
  if (error) throw new Error(error.message);
}
export class SiteinspireMcp {
  private session?: string;
  private id = 1;
  constructor(private token: string) {}
  private async send(body: object): Promise<any> {
    const res = await fetch(SITEINSPIRE_MCP, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`, "User-Agent": UA, "Content-Type": "application/json",
        Accept: "application/json, text/event-stream", ...(this.session ? { "Mcp-Session-Id": this.session } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    this.session = res.headers.get("mcp-session-id") ?? this.session;
    const text = await res.text();
    if (!res.ok) throw new Error(`Siteinspire MCP ${res.status}: ${text.slice(0, 200)}`);
    if (!text) return undefined;
    const json = res.headers.get("content-type")?.includes("text/event-stream")
      ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim()).pop()
      : text;
    const msg = JSON.parse(json!);
    if (msg.error) throw new Error(`Siteinspire MCP: ${msg.error.message ?? JSON.stringify(msg.error)}`);
    return msg.result;
  }
  async init() {
    await this.send({ jsonrpc: "2.0", id: this.id++, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "siteatlas", version: "0.1" } } });
    await this.send({ jsonrpc: "2.0", method: "notifications/initialized" });
  }
  async callTool(name: string, args: Record<string, unknown> = {}) {
    const res = await this.send({ jsonrpc: "2.0", id: this.id++, method: "tools/call", params: { name, arguments: args } });
    return (res?.structuredContent ?? JSON.parse(res?.content?.[0]?.text ?? "{}")) as any;
  }
}
