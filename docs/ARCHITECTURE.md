# Siteatlas

Pipeline: **crawl -> screenshot -> AI tag -> MCP / Web**

```
crawler ──┐                     ┌── apps/web (Next.js, hosting Node)  [anon key]
tagger  ──┼─> Supabase (Postgres + Storage)
          │   [service role]    └── mcp-server (stdio, local)          [anon key]
```

| Thành phần | Vai trò | Quyền Supabase |
|---|---|---|
| `packages/core` | Types, Supabase client, helper URL ảnh | - |
| `packages/crawler` | Adapter nguồn + Playwright, upload ảnh | service role |
| `packages/tagger` | AI vision gắn tag theo taxonomy | service role |
| `packages/mcp-server` | `search_designs`, `get_design`, `list_tags` | anon (chỉ đọc) |
| `apps/web` | Giao diện duyệt kiểu Mobbin | anon (chỉ đọc) |
| `supabase/migrations` | Schema, RLS, bucket, hàm `search_designs` | - |

Crawler và tagger chạy trên máy bạn hoặc CI, không chạy trên hosting web.

## Triển khai web
`npm run build` rồi `npm start` (Hostinger tự chạy hai lệnh này khi deploy từ Git).

## Việc chi tiết còn lại
1. Parser từng nguồn (kiểm tra robots.txt/ToS, rate limit)
2. Screenshot: cookie banner, lazy-load, mobile, cắt section
3. Tagger: prompt, taxonomy, batch, retry
4. Web: lọc tag, tìm kiếm, trang chi tiết
5. Sau này: embedding (pgvector) để tìm theo ngữ nghĩa
