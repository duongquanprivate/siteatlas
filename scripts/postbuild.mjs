// Chuẩn bị .next/standalone cho Hostinger:
// - đóng gói Chrome extension (apps/web/private)
// - copy asset tĩnh, public và private (Next không tự copy vào standalone)
// - tạo server.js ở gốc standalone, trỏ vào apps/web/server.js
import { cpSync, existsSync, writeFileSync } from "node:fs";
import "./pack-extension.mjs";

const out = ".next/standalone";
cpSync(".next/static", `${out}/.next/static`, { recursive: true });
for (const dir of ["public", "private"]) {
  if (existsSync(`apps/web/${dir}`)) cpSync(`apps/web/${dir}`, `${out}/apps/web/${dir}`, { recursive: true });
}
writeFileSync(`${out}/server.js`, `import "./apps/web/server.js";\n`);
console.log("postbuild: standalone ready");
