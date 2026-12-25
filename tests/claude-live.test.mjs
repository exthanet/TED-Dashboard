import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { gzipSync } from "node:zlib";
import { readLiveRows } from "../lib/claude/liveRows.ts";

const post = (views) => ({ Date: "2026-12-01", Program: "Kidsfun", Platform: "TikTok", Views: String(views), Likes: "5", Revenue: "999" });
const str = (v) => ({ stringValue: v });
const int = (v) => ({ integerValue: String(v) });

/** Firestore documents holding `rows`, cut into small parts. */
function store(rows, version, size = 40) {
  const zip = gzipSync(JSON.stringify(rows));
  const docs = { "masterData/meta": { version: str(version), updatedAt: str("2026-12-23T23:17:00.000Z") } };
  let parts = 0;
  for (let i = 0; i < zip.length; i += size) docs[`dashboardCache/part_${String(parts++).padStart(2, "0")}`] = { version: str(version), data: { bytesValue: zip.subarray(i, i + size).toString("base64") } };
  docs["dashboardCache/meta"] = { version: str(version), parts: int(parts), rowCount: int(rows.length), createdAt: str("2026-12-23T23:18:00.000Z") };
  return docs;
}
const reader = (docs, log = []) => async (p) => (log.push(p), docs[p] || null);

test("reads the dashboard's copy, and only the two metas while the version stays", async () => {
  const docs = store([post(100), post(200)], "v1");
  const log = [];
  const first = await readLiveRows(reader(docs, log));
  assert.deepEqual(first.rows.map((r) => r.Views), ["100", "200"]);
  assert.equal(first.behind, false);
  assert.equal(first.updatedAt, "2026-12-23T23:17:00.000Z");
  assert.ok(log.every((p) => p === "masterData/meta" || p.startsWith("dashboardCache/")));
  log.length = 0;
  await readLiveRows(reader(docs, log), first);
  assert.deepEqual(log.sort(), ["dashboardCache/meta", "masterData/meta"]);
});

test("a copy that is missing a part, mixed or short is refused; an older whole copy is marked", async () => {
  const gone = store([post(100)], "v1");
  delete gone["dashboardCache/part_01"];
  await assert.rejects(readLiveRows(reader(gone)), /part 1/);
  const mixed = store([post(100)], "v1");
  mixed["dashboardCache/part_01"].version = str("v2");
  await assert.rejects(readLiveRows(reader(mixed)), /part 1/);
  const short = store([post(100)], "v1");
  short["dashboardCache/meta"].rowCount = int(2);
  await assert.rejects(readLiveRows(reader(short)), /1 rows of 2/);
  const behind = store([post(100)], "v1");
  behind["masterData/meta"].version = str("v2");
  const got = await readLiveRows(reader(behind));
  assert.equal(got.behind, true);
  assert.equal(got.updatedAt, "2026-12-23T23:18:00.000Z");
});

test("the connector itself: Firebase first, new versions picked up, backup when it fails, sync key refused", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "claude-connector-"));
  const day = path.join(dir, "backups", "2026-12-20");
  fs.mkdirSync(day, { recursive: true });
  const fields = Object.fromEntries(Object.entries(post(7)).map(([k, v]) => [k, str(v)]));
  fs.writeFileSync(path.join(day, "masterData.raw.json.gz"), gzipSync(JSON.stringify([{ fields: { rows: { arrayValue: { values: [{ mapValue: { fields } }] } } } }])));
  fs.writeFileSync(path.join(day, "local-backup.json"), JSON.stringify({ createdAt: "2026-12-20T12:00:00.000Z", masterData: { rows: 1 } }));
  const key = path.join(dir, "key.json");
  const writeKey = (name) => fs.writeFileSync(key, JSON.stringify({ type: "service_account", project_id: "demo-test", client_email: `${name}@demo-test.example`, private_key: "x" }));
  writeKey("claude-read");

  let docs = store([post(100), post(200)], "v1");
  let broken = false;
  const seen = [];
  const server = http.createServer((req, res) => {
    const p = req.url.split("/documents/")[1];
    seen.push(`${req.method} ${p}`);
    res.statusCode = broken ? 403 : docs[p] ? 200 : 404;
    res.end(JSON.stringify(broken || !docs[p] ? {} : { fields: docs[p] }));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const start = () => {
    const child = spawn(process.execPath, [process.env.CONNECTOR_FILE || "scripts/claude-connector.mjs"], {
      env: { ...process.env, FIRESTORE_EMULATOR_HOST: `127.0.0.1:${server.address().port}`, TERO_FIREBASE_KEY: key, TERO_BACKUPS: path.join(dir, "backups") },
      stdio: ["pipe", "pipe", "ignore"],
    });
    const waiting = new Map();
    readline.createInterface({ input: child.stdout }).on("line", (l) => { const m = JSON.parse(l); waiting.get(m.id)(m.result); });
    let id = 0;
    const ask = async () => {
      const r = await new Promise((done) => { waiting.set(++id, done); child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method: "tools/call", params: { name: "summarize_posts", arguments: {} } })}\n`); });
      return r.isError ? { error: r.content[0].text } : JSON.parse(r.content[0].text);
    };
    return { child, ask };
  };
  const a = start();
  let b, c;
  try {
    // Two questions at once share one download.
    const [x, y] = await Promise.all([a.ask(), a.ask()]);
    assert.equal(x.total.views, 300);
    assert.equal(y.total.views, 300);
    assert.match(x.dataAsOf, /Firebase ชุดเดียวกับ dashboard/);
    assert.equal(new Set(seen).size, seen.length);
    docs = store([post(1000)], "v2");
    assert.equal((await a.ask()).total.views, 1000);
    broken = true;
    const kept = await a.ask();
    assert.equal(kept.total.views, 1000);
    assert.match(kept.dataAsOf, /ตอนนี้ต่อไม่ได้/);
    b = start();
    const old = await b.ask();
    assert.equal(old.total.views, 7);
    assert.match(old.dataAsOf, /ต่อ Firebase ไม่ได้/);
    writeKey("dashboard-sync");
    c = start();
    assert.match((await c.ask()).error, /ระบบ sync/);
    assert.ok(seen.every((s) => /^GET (masterData\/meta|dashboardCache\/)/.test(s)));
  } finally {
    for (const p of [a, b, c]) p?.child.kill();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
