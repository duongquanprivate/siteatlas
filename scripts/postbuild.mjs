// Chuẩn bị .next/standalone cho Hostinger:
// - copy asset tĩnh (Next không tự copy vào standalone)
// - tạo server.js ở gốc standalone, trỏ vào apps/web/server.js
import { cpSync, existsSync, writeFileSync } from "node:fs";

const out = ".next/standalone";
cpSync(".next/static", `${out}/.next/static`, { recursive: true });
if (existsSync("apps/web/public")) cpSync("apps/web/public", `${out}/apps/web/public`, { recursive: true });
writeFileSync(`${out}/server.js`, `import "./apps/web/server.js";\n`);
console.log("postbuild: standalone ready");
