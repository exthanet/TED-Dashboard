// เว็บไซต์ numbers (GA4 + Search Console) outside the daily sync.
//
//   node scripts/website-stats.mjs --config=output/website-config.json --out=output/website-local.json
//       read only: saves a git-ignored file that npm run dev shows until Firestore has the numbers
//   node scripts/website-stats.mjs --config=output/website-config.json --setup --write
//       saves the site list to syncSecrets/websites and the numbers to websiteStats
//   node scripts/website-stats.mjs --write
//       reads the list from syncSecrets/websites, like the daily sync
//
// The config file holds [{ id, name, ga4Property, gscSite }]. The repo is public: keep it in output/.
// Sign-in: FIREBASE_SERVICE_ACCOUNT, or --key=<service account file>.
import fs from "node:fs";
import { Firestore, encodeFields, getAccessToken } from "../lib/integrations/firestoreRest.ts";
import { collectSite, safeMessage, saveSites, syncWebsites } from "../lib/integrations/websiteStore.ts";

const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const has = (name) => process.argv.includes(`--${name}`);

try {
  const sa = JSON.parse(arg("key") ? fs.readFileSync(arg("key"), "utf8") : process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
  if (!sa.client_email) throw new Error("no service account: set FIREBASE_SERVICE_ACCOUNT or --key");
  if (!arg("out") && !has("write")) throw new Error("say --out=<file> (read only) or --write");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
  const [ga, gsc] = await Promise.all([
    getAccessToken(sa, "https://www.googleapis.com/auth/analytics.readonly"),
    getAccessToken(sa, "https://www.googleapis.com/auth/webmasters.readonly"),
  ]);
  const config = arg("config") ? JSON.parse(fs.readFileSync(arg("config"), "utf8")) : null;
  const db = has("write") ? new Firestore(process.env.FIREBASE_PROJECT_ID || JSON.parse(fs.readFileSync(".firebaserc", "utf8")).projects.default, await getAccessToken(sa)) : null;

  if (!config) {
    if (!db) throw new Error("--out needs --config");
    const r = await syncWebsites(db, today, { ga, gsc });
    console.log(`websites: ${r.updated} of ${r.sites}${r.problems.length ? ` · ${r.problems.join(" | ")}` : ""}`);
    if (r.problems.length || !r.sites) process.exitCode = 1;
  } else {
    const sites = [];
    for (const c of config) sites.push(await collectSite(c, today, { ga, gsc }));
    for (const s of sites) {
      const r = s.ranges["28"].cur;
      console.log(`${s.name} · ${r.from} – ${r.to} · views ${r.ga?.views} (raw ${r.ga?.rawViews}) · sessions ${r.ga?.sessions} (raw ${r.ga?.rawSessions}) · AI ${r.ga?.aiSessions} · Google clicks ${r.gsc?.clicks}`);
    }
    if (arg("out")) fs.writeFileSync(arg("out"), JSON.stringify({ sites }));
    if (db) {
      if (has("setup")) await db.set("syncSecrets/websites", encodeFields({ sites: config, updatedAt: new Date().toISOString() }));
      await saveSites(db, sites, config.map((c) => c.id));
      console.log("saved to websiteStats");
    }
  }
} catch (e) {
  console.error(`website stats failed: ${safeMessage(e)}`);
  process.exitCode = 1;
}
