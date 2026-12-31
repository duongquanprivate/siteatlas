-- Tài khoản người dùng cuối: tự đăng ký (Supabase Auth), tạo khoá MCP, hoặc kết nối MCP bằng OAuth, để AI đọc thư viện (chỉ đọc).
--   api_keys      khoá MCP cá nhân (sa_key_...), chỉ lưu hash; hiện đầy đủ đúng một lần lúc tạo
--   mcp_usage     số lượt gọi MCP mỗi ngày của từng người dùng (admin không bị giới hạn)
--   mcp_authenticate  một cửa kiểm token cho /api/mcp: nhận cả khoá MCP lẫn OAuth access token, đếm lượt, chặn khi vượt hạn mức
-- Quan trọng: từ giờ token OAuth có thể thuộc về người dùng thường, nên mọi thứ ghi dữ liệu (MCP analyst) phải kiểm quyền admin.

-- ---------- Khoá MCP ----------
create table if not exists api_keys (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  prefix text not null,
  key_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
create index if not exists api_keys_user on api_keys (user_id);
alter table api_keys enable row level security;
create policy "own read" on api_keys for select using (user_id = auth.uid());
-- Chủ khoá đọc được danh sách nhưng không đọc được cột key_hash; ghi chỉ qua hàm bên dưới.
revoke all on api_keys from anon, authenticated;
grant select (id, user_id, name, prefix, created_at, last_used_at, revoked_at) on api_keys to authenticated;

create table if not exists mcp_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  calls int not null default 0,
  primary key (user_id, day)
);
alter table mcp_usage enable row level security;   -- không có policy: chỉ hàm security definer chạm được
revoke all on mcp_usage from anon, authenticated;

create or replace function api_key_create(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_key text; v_id bigint; v_name text := left(coalesce(nullif(trim(p_name), ''), 'Khoá MCP'), 60);
begin
  if auth.uid() is null then raise exception 'access_denied'; end if;
  if (select count(*) from api_keys where user_id = auth.uid() and revoked_at is null) >= 5 then raise exception 'too_many_keys'; end if;
  v_key := 'sa_key_' || oauth_b64url(extensions.gen_random_bytes(32));
  insert into api_keys (user_id, name, prefix, key_hash) values (auth.uid(), v_name, left(v_key, 12), oauth_hash(v_key)) returning id into v_id;
  return jsonb_build_object('id', v_id, 'name', v_name, 'key', v_key, 'prefix', left(v_key, 12));
end $$;

create or replace function api_key_revoke(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update api_keys set revoked_at = now() where id = p_id and user_id = auth.uid() and revoked_at is null
$$;

-- ---------- Kết nối OAuth của chính mình ----------
create or replace function my_mcp_connections()
returns table (id bigint, client_name text, created_at timestamptz, last_used_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, c.client_name, t.created_at, t.last_used_at
  from oauth_tokens t join oauth_clients c on c.client_id = t.client_id
  where t.user_id = auth.uid() and t.revoked_at is null and t.refresh_expires_at > now()
  order by t.last_used_at desc nulls last, t.id desc
$$;
create or replace function my_mcp_connection_revoke(p_id bigint) returns void
language sql security definer set search_path = public as $$
  update oauth_tokens set revoked_at = now() where id = p_id and user_id = auth.uid() and revoked_at is null
$$;
create or replace function mcp_usage_today() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('calls', coalesce((select calls from mcp_usage where user_id = auth.uid() and day = current_date), 0), 'limit', 2000)
$$;

-- ---------- Người dùng thường cũng được cấp mã OAuth (chỉ để đọc thư viện) ----------
create or replace function oauth_create_code(p_client_id text, p_redirect_uri text, p_challenge text, p_scope text)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null then raise exception 'access_denied'; end if;
  if not exists (select 1 from oauth_clients c where c.client_id = p_client_id and p_redirect_uri = any(c.redirect_uris)) then
    raise exception 'invalid_client';
  end if;
  if p_challenge is null or length(p_challenge) < 43 then raise exception 'invalid_request'; end if;
  v_code := 'sa_code_' || oauth_b64url(extensions.gen_random_bytes(32));
  insert into oauth_codes (code_hash, client_id, user_id, user_email, redirect_uri, code_challenge, scope, expires_at)
    values (oauth_hash(v_code), p_client_id, auth.uid(), auth.jwt() ->> 'email', p_redirect_uri, p_challenge, p_scope, now() + interval '10 minutes');
  return v_code;
end $$;

-- ---------- Kiểm token cho /api/mcp (chỉ đọc): khoá MCP hoặc OAuth ----------
-- Hạn mức: 2000 lượt gọi/ngày cho người dùng thường. Đổi số 2000 ở đây và ở mcp_usage_today để thay đổi.
create or replace function mcp_authenticate(p_token text)
returns table (o_ok boolean, o_reason text, o_email text, o_client text)
language plpgsql security definer set search_path = public as $$
declare v_user uuid; v_email text; v_client text; v_admin boolean; v_n int;
begin
  if p_token like 'sa_key_%' then
    update api_keys set last_used_at = now()
    where key_hash = oauth_hash(p_token) and revoked_at is null
    returning user_id, 'Khoá: ' || name into v_user, v_client;
  else
    update oauth_tokens t set last_used_at = now()
    from oauth_clients c
    where t.access_hash = oauth_hash(p_token) and t.revoked_at is null and t.access_expires_at > now() and c.client_id = t.client_id
    returning t.user_id, c.client_name into v_user, v_client;
  end if;
  if v_user is null then return query select false, 'invalid_token'::text, null::text, null::text; return; end if;
  select u.email::text, coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin' into v_email, v_admin from auth.users u where u.id = v_user;
  if not found then return query select false, 'invalid_token'::text, null::text, null::text; return; end if;
  if not v_admin then
    insert into mcp_usage (user_id, day, calls) values (v_user, current_date, 1)
    on conflict (user_id, day) do update set calls = mcp_usage.calls + 1
    returning calls into v_n;
    if v_n > 2000 then return query select false, 'rate_limited'::text, v_email, v_client; return; end if;
  end if;
  return query select true, null::text, v_email, v_client;
end $$;

-- ---------- MCP analyst (ghi dữ liệu) chỉ dành cho admin ----------
create or replace function analyst_guard(p_access text) returns text
language plpgsql security definer set search_path = public as $$
declare v text;
begin
  select coalesce(c.client_name, 'MCP client') into v
  from oauth_tokens t
  join oauth_clients c on c.client_id = t.client_id
  join auth.users u on u.id = t.user_id
  where t.access_hash = oauth_hash(p_access) and t.revoked_at is null and t.access_expires_at > now()
    and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin';
  if v is null then raise exception 'unauthorized' using errcode = '28000'; end if;
  return v;
end $$;
revoke execute on function analyst_guard(text) from public, anon, authenticated;

create or replace function oauth_validate_admin(p_access text)
returns table (user_email text, client_name text)
language plpgsql security definer set search_path = public as $$
begin
  return query
    update oauth_tokens t set last_used_at = now()
    from oauth_clients c, auth.users u
    where t.access_hash = oauth_hash(p_access) and t.revoked_at is null and t.access_expires_at > now()
      and c.client_id = t.client_id and u.id = t.user_id and coalesce(u.raw_app_meta_data ->> 'role', '') = 'admin'
    returning t.user_email, c.client_name;
end $$;
