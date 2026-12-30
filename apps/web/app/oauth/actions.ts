"use server";
import { createSessionClient, isAdmin } from "../../lib/supabase-server";
import { originFromHeaders } from "../../lib/origin";
import { getSupabase } from "../../lib/supabase";

export interface AuthRequest {
  client_id: string;
  redirect_uri: string;
  code_challenge: string;
  state?: string;
  scope?: string;
}
export type ConsentResult = { ok: true; redirect: string } | { ok: false; error: string };

async function checkClient(r: AuthRequest) {
  const { data } = await getSupabase().rpc("oauth_get_client", { p_client_id: r.client_id }).maybeSingle<{ redirect_uris: string[] }>();
  if (!data || !data.redirect_uris.includes(r.redirect_uri)) throw new Error("Ứng dụng hoặc địa chỉ trả về không hợp lệ.");
}

function back(redirectUri: string, params: Record<string, string | undefined>, iss: string) {
  const u = new URL(redirectUri);
  for (const [k, v] of Object.entries({ ...params, iss })) if (v) u.searchParams.set(k, v);
  return u.href;
}

/** Người dùng bấm "Cho phép": cấp mã ủy quyền và trả URL để quay về ứng dụng. */
export async function approve(r: AuthRequest): Promise<ConsentResult> {
  try {
    await checkClient(r);
    const db = await createSessionClient();
    const { data: { user } } = await db.auth.getUser();
    if (!isAdmin(user)) return { ok: false, error: "Tài khoản này không có quyền dùng MCP." };
    const { data: code, error } = await db.rpc("oauth_create_code", {
      p_client_id: r.client_id, p_redirect_uri: r.redirect_uri, p_challenge: r.code_challenge, p_scope: r.scope ?? "mcp",
    });
    if (error || !code) throw new Error(error?.message ?? "Không cấp được mã");
    return { ok: true, redirect: back(r.redirect_uri, { code: code as string, state: r.state }, await originFromHeaders()) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/** Người dùng bấm "Từ chối". */
export async function deny(r: AuthRequest): Promise<ConsentResult> {
  try {
    await checkClient(r);
    return { ok: true, redirect: back(r.redirect_uri, { error: "access_denied", error_description: "Người dùng từ chối", state: r.state }, await originFromHeaders()) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
