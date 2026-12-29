// npm run siteinspire:login   -> đăng nhập (device flow)
// npm run siteinspire:tools   -> liệt kê tool của Siteinspire MCP
import { login } from "./auth.js";
import { listTools } from "./client.js";

const cmd = process.argv[2];
if (cmd === "login") {
  await login();
} else if (cmd === "tools") {
  for (const t of await listTools()) {
    console.log(`\n## ${t.name}\n${t.description ?? ""}\ninput: ${JSON.stringify(t.inputSchema?.properties ?? {})}`);
  }
} else {
  console.log("Usage: siteinspire <login|tools>");
  process.exit(1);
}
