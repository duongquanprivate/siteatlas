-- OAuth 2.1 (authorization code + PKCE) cho MCP. Mọi bí mật chỉ lưu dạng hash.
create table oauth_clients (
  client_id text primary key default encode(extensions.gen_random_bytes(16), 'hex'),
  client_name text not null default 'MCP client',
  redirect_uris text[] not null,
  created_at timestamptz not null default now()
);
create table oauth_codes (
  code_hash text primary key,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null,
  user_email text,
  redirect_uri text not null,
  code_challenge text not null,
  scope text,
  expires_at timestamptz not null,
  used_at timestamptz
);
create table oauth_tokens (
  id bigint generated always as identity primary key,
  client_id text not null references oauth_clients(client_id) on delete cascade,
  user_id uuid not null,
  user_email text,
  access_hash text not null unique,
  refresh_hash text unique,
  scope text,
  access_expires_at timestamptz not null,
  refresh_expires_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
alter table oauth_clients enable row level security;
alter table oauth_codes enable row level security;
alter table oauth_tokens enable row level security;
create policy "admin read" on oauth_clients for select using (is_admin());
create policy "admin read" on oauth_tokens for select using (is_admin());
create policy "admin revoke" on oauth_tokens for update using (is_admin()) with check (is_admin());

create or replace function oauth_b64url(b bytea) returns text language sql immutable as $$
  select rtrim(translate(encode(b, 'base64'), E'+/\n', '-_'), '=')
$$;
create or replace function oauth_hash(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex')
$$;

-- Đăng ký client động (RFC 7591). URI đã được kiểm tra ở API.
create or replace function oauth_register_client(p_name text, p_redirect_uris text[])
returns table (client_id text, client_name text, redirect_uris text[])
language plpgsql security definer set search_path = public as $$
begin
  if p_redirect_uris is null or cardinality(p_redirect_uris) = 0 or cardinality(p_redirect_uris) > 10 then
    raise exception 'invalid_redirect_uri';
  end if;
  return query insert into oauth_clients (client_name, redirect_uris)
    values (left(coalesce(nullif(trim(p_name), ''), 'MCP client'), 100), p_redirect_uris)
    returning oauth_clients.client_id, oauth_clients.client_name, oauth_clients.redirect_uris;
end $$;

create or replace function oauth_get_client(p_client_id text)
returns table (client_id text, client_name text, redirect_uris text[])
language sql stable security definer set search_path = public as $$
  select c.client_id, c.client_name, c.redirect_uris from oauth_clients c where c.client_id = p_client_id
$$;

-- Người dùng đã đăng nhập (admin) cấp mã cho client
create or replace function oauth_create_code(p_client_id text, p_redirect_uri text, p_challenge text, p_scope text)
returns text language plpgsql security definer set search_path = public as $$
declare v_code text;
begin
  if auth.uid() is null or not is_admin() then raise exception 'access_denied'; end if;
  if not exists (select 1 from oauth_clients c where c.client_id = p_client_id and p_redirect_uri = any(c.redirect_uris)) then
    raise exception 'invalid_client';
  end if;
  if p_challenge is null or length(p_challenge) < 43 then raise exception 'invalid_request'; end if;
  v_code := 'sa_code_' || oauth_b64url(extensions.gen_random_bytes(32));
  insert into oauth_codes (code_hash, client_id, user_id, user_email, redirect_uri, code_challenge, scope, expires_at)
    values (oauth_hash(v_code), p_client_id, auth.uid(), auth.jwt() ->> 'email', p_redirect_uri, p_challenge, p_scope, now() + interval '10 minutes');
  return v_code;
end $$;

-- Đổi mã lấy token (kiểm PKCE S256)
create or replace function oauth_exchange_code(p_code text, p_client_id text, p_redirect_uri text, p_verifier text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c oauth_codes; a text; r text;
begin
  select * into c from oauth_codes where code_hash = oauth_hash(p_code) for update;
  if not found or c.used_at is not null or c.expires_at < now() or c.client_id <> p_client_id or c.redirect_uri <> p_redirect_uri then
    return jsonb_build_object('error', 'invalid_grant', 'error_description', 'Mã không hợp lệ hoặc đã hết hạn');
  end if;
  if p_verifier is null or oauth_b64url(extensions.digest(p_verifier, 'sha256')) <> c.code_challenge then
    return jsonb_build_object('error', 'invalid_grant', 'error_description', 'PKCE không khớp');
  end if;
  update oauth_codes set used_at = now() where code_hash = c.code_hash;
  a := 'sa_at_' || oauth_b64url(extensions.gen_random_bytes(32));
  r := 'sa_rt_' || oauth_b64url(extensions.gen_random_bytes(32));
  insert into oauth_tokens (client_id, user_id, user_email, access_hash, refresh_hash, scope, access_expires_at, refresh_expires_at)
    values (c.client_id, c.user_id, c.user_email, oauth_hash(a), oauth_hash(r), c.scope, now() + interval '1 hour', now() + interval '60 days');
  return jsonb_build_object('access_token', a, 'refresh_token', r, 'token_type', 'Bearer', 'expires_in', 3600, 'scope', coalesce(c.scope, 'mcp'));
end $$;

-- Làm mới: xoay vòng cả access lẫn refresh token trên cùng một kết nối
create or replace function oauth_refresh(p_refresh text, p_client_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t oauth_tokens; a text; r text;
begin
  select * into t from oauth_tokens where refresh_hash = oauth_hash(p_refresh) for update;
  if not found or t.revoked_at is not null or t.refresh_expires_at < now() or t.client_id <> p_client_id then
    return jsonb_build_object('error', 'invalid_grant', 'error_description', 'Refresh token không hợp lệ');
  end if;
  a := 'sa_at_' || oauth_b64url(extensions.gen_random_bytes(32));
  r := 'sa_rt_' || oauth_b64url(extensions.gen_random_bytes(32));
  update oauth_tokens set access_hash = oauth_hash(a), refresh_hash = oauth_hash(r),
    access_expires_at = now() + interval '1 hour', refresh_expires_at = now() + interval '60 days'
    where id = t.id;
  return jsonb_build_object('access_token', a, 'refresh_token', r, 'token_type', 'Bearer', 'expires_in', 3600, 'scope', coalesce(t.scope, 'mcp'));
end $$;

-- Kiểm token cho mỗi request MCP
create or replace function oauth_validate(p_access text)
returns table (user_email text, client_name text)
language plpgsql security definer set search_path = public as $$
begin
  return query
    update oauth_tokens t set last_used_at = now()
    from oauth_clients c
    where t.access_hash = oauth_hash(p_access) and t.revoked_at is null and t.access_expires_at > now() and c.client_id = t.client_id
    returning t.user_email, c.client_name;
end $$;

create or replace function oauth_revoke(p_token text) returns void
language sql security definer set search_path = public as $$
  update oauth_tokens set revoked_at = now()
  where revoked_at is null and (access_hash = oauth_hash(p_token) or refresh_hash = oauth_hash(p_token))
$$;
