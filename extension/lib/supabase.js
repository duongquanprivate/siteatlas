// Đăng nhập Supabase bằng tài khoản admin và gọi REST/Storage bằng JWT của phiên đó.
import { SUPABASE_URL, SUPABASE_ANON_KEY, BUCKET } from "../config.js";

const KEY = "session";

async function authRequest(grant, body) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { apikey: SUPABASE_ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(r.status === 400 ? "Email hoặc mật khẩu không đúng." : (j.msg || j.error_description || `Lỗi đăng nhập (${r.status})`));
  return j;
}

async function store(j) {
  const s = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: Date.now() + (Number(j.expires_in ?? 3600) - 60) * 1000,
    email: j.user?.email,
  };
  await chrome.storage.local.set({ [KEY]: s });
  return s;
}

export async function signIn(email, password) {
  const j = await authRequest("password", { email, password });
  if (j.user?.app_metadata?.role !== "admin") throw new Error("Tài khoản này không có quyền admin.");
  return store(j);
}

export const signOut = () => chrome.storage.local.remove(KEY);
export const getSession = async () => (await chrome.storage.local.get(KEY))[KEY] ?? null;

let refreshing = null;
export async function accessToken() {
  const s = await getSession();
  if (!s) throw new Error("Chưa đăng nhập");
  if (Date.now() < s.expires_at) return s.access_token;
  refreshing ??= authRequest("refresh_token", { refresh_token: s.refresh_token }).then(store).finally(() => { refreshing = null; });
  try {
    return (await refreshing).access_token;
  } catch {
    await signOut();
    throw new Error("Phiên đăng nhập hết hạn, hãy đăng nhập lại.");
  }
}

const headers = async (extra = {}) => ({ apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${await accessToken()}`, ...extra });

/** Gọi PostgREST. path ví dụ: "pages?select=id&site_id=eq.1" */
export async function rest(path, { method = "GET", body, prefer } = {}) {
  const r = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: await headers({ "Content-Type": "application/json", ...(prefer ? { Prefer: prefer } : {}) }),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${t.slice(0, 200)}`);
  return t ? JSON.parse(t) : null;
}

export async function upload(path, blob) {
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, {
    method: "POST",
    headers: await headers({ "Content-Type": "image/jpeg", "x-upsert": "true" }),
    body: blob,
  });
  if (!r.ok) throw new Error(`Upload ảnh lỗi ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/** Xoá file trong bucket (bỏ qua lỗi: file mồ côi không ảnh hưởng dữ liệu). */
export async function removeFiles(paths) {
  if (!paths.length) return;
  await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
    method: "DELETE",
    headers: await headers({ "Content-Type": "application/json" }),
    body: JSON.stringify({ prefixes: paths }),
  }).catch(() => {});
}
