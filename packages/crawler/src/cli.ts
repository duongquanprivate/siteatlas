// Usage: npm run crawl -- <awwwards|siteinspire> [--limit 50]
// Luồng: source.list() -> upsert sites -> captureSite() -> upload Storage
//        (path: `${source}/${siteId}/${kind}.png`) -> insert screenshots
// Dùng createAdminClient() từ @siteatlas/core.
console.log("crawler: not implemented");
