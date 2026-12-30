// Đóng gói thư mục extension/ thành apps/web/private/siteatlas-extension.zip (+ extension.json mô tả bản build).
// Chạy trong postbuild để file tải về trong admin luôn khớp với code hiện tại.
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { zipSync } from "fflate";

const SRC = "extension";
const OUT = "apps/web/private";
const ROOT = "siteatlas-extension"; // giải nén ra một thư mục tên này

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    if (name.startsWith(".")) return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const files = {};
for (const f of walk(SRC)) files[`${ROOT}/${relative(SRC, f)}`] = readFileSync(f);
const zip = zipSync(files, { level: 9 });
const manifest = JSON.parse(readFileSync(join(SRC, "manifest.json"), "utf8"));

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "siteatlas-extension.zip"), zip);
writeFileSync(join(OUT, "extension.json"), JSON.stringify({
  name: manifest.name, version: manifest.version, size: zip.length, files: Object.keys(files).length, builtAt: new Date().toISOString(),
}, null, 2));
console.log(`pack-extension: v${manifest.version}, ${Object.keys(files).length} file, ${(zip.length / 1024).toFixed(1)} KB`);
