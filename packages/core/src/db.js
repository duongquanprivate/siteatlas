import Database from "better-sqlite3";
import { readFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
export const dataDir = () => process.env.SITEATLAS_DATA_DIR ?? "./data";
export function openDb(file = join(dataDir(), "siteatlas.db")) {
    mkdirSync(dirname(file), { recursive: true });
    const db = new Database(file);
    db.pragma("journal_mode = WAL");
    db.pragma("foreign_keys = ON");
    // schema.sql nằm trong src/, không được tsc copy sang dist -> đọc từ src
    const schema = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "schema.sql");
    db.exec(readFileSync(schema, "utf8"));
    return db;
}
