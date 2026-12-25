// Packs the connector as an extension for the Claude desktop app:
//   node scripts/build-claude-extension.mjs   →  output/claude-connector/tero-dashboard.mcpb
// One plain JS file, so it runs on the Node that comes with the app. No data goes inside.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const out = path.join(root, "output", "claude-connector");
const staging = path.join(out, "extension");
fs.rmSync(staging, { recursive: true, force: true });

await build({
  configFile: false,
  envDir: false,
  publicDir: false,
  root,
  logLevel: "warn",
  build: {
    ssr: path.join(root, "scripts", "claude-connector.mjs"),
    outDir: staging,
    minify: false,
    rollupOptions: { output: { format: "es", entryFileNames: "server.mjs", codeSplitting: false } },
  },
});

fs.writeFileSync(
  path.join(staging, "manifest.json"),
  JSON.stringify(
    {
      manifest_version: "0.3",
      name: "tero-dashboard",
      display_name: "TERO Dashboard",
      version: "0.2.0",
      description: "ผลงานคลิปออนไลน์และเรตติ้ง TV จาก Firebase หรือ backup ในเครื่อง อ่านอย่างเดียว ไม่มีข้อมูลรายได้",
      author: { name: "TERO Digital" },
      server: {
        type: "node",
        entry_point: "server.mjs",
        mcp_config: { command: "node", args: ["${__dirname}/server.mjs"], env: { TERO_FIREBASE_KEY: "${user_config.firebase_key}", TERO_BACKUPS: "${user_config.backups}" } },
      },
      user_config: {
        firebase_key: { type: "file", title: "ไฟล์ key ของ Firebase (อ่านอย่างเดียว)", description: "ไฟล์ .json ของ service account ที่มีสิทธิ์ Cloud Datastore Viewer เท่านั้น เว้นว่างเพื่อใช้ backup", required: false, default: "" },
        backups: { type: "directory", title: "โฟลเดอร์ backups/daily (สำรอง)", description: "โฟลเดอร์ backups\\daily ของโปรเจกต์ dashboard ในเครื่องนี้ ใช้เมื่อต่อ Firebase ไม่ได้", required: true },
      },
      compatibility: { platforms: ["win32"], runtimes: { node: ">=18.0.0" } },
    },
    null,
    2,
  ),
);

const zip = path.join(out, "tero-dashboard.zip");
const done = path.join(out, "tero-dashboard.mcpb");
fs.rmSync(zip, { force: true });
execFileSync("powershell.exe", ["-NoProfile", "-Command", "Compress-Archive -Path (Join-Path $env:PACK_FROM '*') -DestinationPath $env:PACK_TO"], {
  env: { ...process.env, PACK_FROM: staging, PACK_TO: zip },
  stdio: "inherit",
});
fs.rmSync(done, { force: true });
fs.renameSync(zip, done);
console.log(path.relative(root, done));
