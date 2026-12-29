// OAuth cho Siteinspire MCP (AuthKit). Dùng device flow: người dùng mở link, đăng nhập, bấm duyệt.
// Token lưu ngoài repo tại ~/.siteatlas/siteinspire-token.json (quyền 600).
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const MCP_URL = "https://siteinspire.com/mcp";
const ISSUER = "https://siteinspire.authkit.app";
const SCOPE = "openid profile email offline_access";
export const USER_AGENT = "SiteatlasBot/0.1 (+https://starry-mediumblue-dunlin-45.hostingersite.com)";

const dir = join(homedir(), ".siteatlas");
const file = join(dir, "siteinspire-token.json");

interface Stored {
  clientId: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number; // ms epoch
}

const load = (): Stored | undefined => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : undefined);
function save(s: Stored) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  writeFileSync(file, JSON.stringify(s, null, 2), { mode: 0o600 });
}

async function post(path: string, body: Record<string, string> | object, json = false) {
  const res = await fetch(ISSUER + path, {
    method: "POST",
    headers: {
      "User-Agent": USER_AGENT,
      "Content-Type": json ? "application/json" : "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: json ? JSON.stringify(body) : new URLSearchParams(body as Record<string, string>),
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { ok: res.ok, status: res.status, data };
}

/** Đăng ký client công khai (Dynamic Client Registration), chỉ làm một lần. */
async function registerClient(): Promise<string> {
  const { ok, data } = await post(
    "/oauth2/register",
    {
      client_name: "Siteatlas crawler",
      grant_types: ["urn:ietf:params:oauth:grant-type:device_code", "refresh_token"],
      token_endpoint_auth_method: "none",
      redirect_uris: ["http://127.0.0.1/callback"],
      scope: SCOPE,
    },
    true,
  );
  if (!ok || !data.client_id) throw new Error(`Đăng ký client thất bại: ${JSON.stringify(data)}`);
  return data.client_id;
}

function storeTokens(clientId: string, t: Record<string, any>) {
  save({
    clientId,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiresAt: Date.now() + (Number(t.expires_in ?? 300) - 30) * 1000,
  });
}

/** Device flow: in link + mã, chờ người dùng duyệt, lưu token. */
export async function login(log = console.log) {
  const clientId = load()?.clientId ?? (await registerClient());
  save({ clientId });

  const dev = await post("/oauth2/device_authorization", { client_id: clientId, scope: SCOPE, resource: MCP_URL });
  if (!dev.ok) throw new Error(`Không lấy được mã thiết bị: ${JSON.stringify(dev.data)}`);
  const { device_code, user_code, verification_uri, verification_uri_complete, interval = 5, expires_in = 600 } = dev.data;

  log(`\nMở link này và đăng nhập tài khoản Siteinspire:\n  ${verification_uri_complete ?? verification_uri}`);
  log(`Mã xác nhận: ${user_code}\n(Hết hạn sau ${Math.round(expires_in / 60)} phút)\n`);

  let wait = interval * 1000;
  const deadline = Date.now() + expires_in * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, wait));
    const tok = await post("/oauth2/token", {
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      device_code,
      client_id: clientId,
    });
    if (tok.ok) {
      storeTokens(clientId, tok.data);
      log("Đăng nhập Siteinspire thành công. Token đã lưu tại " + file);
      return;
    }
    const err = tok.data.error;
    if (err === "authorization_pending") continue;
    if (err === "slow_down") { wait += 5000; continue; }
    throw new Error(`Đăng nhập thất bại: ${JSON.stringify(tok.data)}`);
  }
  throw new Error("Hết thời gian chờ duyệt. Chạy lại lệnh login.");
}

/** Trả access token còn hạn, tự refresh nếu cần. */
export async function getAccessToken(): Promise<string> {
  const s = load();
  if (!s?.refreshToken && !s?.accessToken) throw new Error("Chưa đăng nhập Siteinspire. Chạy: npm run siteinspire:login");
  if (s.accessToken && s.expiresAt && Date.now() < s.expiresAt) return s.accessToken;
  if (!s.refreshToken) throw new Error("Token hết hạn và không có refresh token. Chạy lại: npm run siteinspire:login");

  const tok = await post("/oauth2/token", { grant_type: "refresh_token", refresh_token: s.refreshToken, client_id: s.clientId });
  if (!tok.ok) throw new Error(`Refresh token thất bại, chạy lại login: ${JSON.stringify(tok.data)}`);
  storeTokens(s.clientId, { refresh_token: s.refreshToken, ...tok.data });
  return tok.data.access_token;
}
