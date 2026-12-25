// The rows Claude's connector counts, read straight from Firebase: the same compact copy
// the dashboard opens with (dashboardCache/*, see lib/dashboard/cacheFormat.ts). Reads
// only masterData/meta and dashboardCache/*, with GET requests; nothing can be written.
//
// Relative imports only: Node runs this file directly.
import { gunzipSync } from "node:zlib";
import { joinBytes, partId } from "../dashboard/cacheFormat.ts";
import type { RawRow } from "../dashboard/types.ts";

type Fields = Record<string, Record<string, unknown>>;
/** One document's fields as the REST API sends them; null when it doesn't exist. */
export type GetFields = (path: string) => Promise<Fields | null>;

export interface LiveRows {
  version: string;
  rows: RawRow[];
  /** When the data in these rows was saved (ISO). */
  updatedAt: string;
  /** masterData already has a newer version than this copy. */
  behind: boolean;
}

const text = (f: Fields | null, k: string) => String(f?.[k]?.stringValue ?? "");
const int = (f: Fields | null, k: string) => Number(f?.[k]?.integerValue ?? 0);
const MAX_PARTS = 60;

/**
 * The current copy, or `have` when it is still the current version. A copy that is
 * incomplete or changes while it is being read is refused, never used in part.
 */
export async function readLiveRows(get: GetFields, have: LiveRows | null = null): Promise<LiveRows> {
  const [master, meta] = await Promise.all([get("masterData/meta"), get("dashboardCache/meta")]);
  const version = text(meta, "version");
  if (!version) throw new Error("dashboardCache/meta is missing");
  const behind = text(master, "version") !== version;
  // The copy's own save time when masterData has moved on.
  const updatedAt = (!behind && text(master, "updatedAt")) || text(meta, "createdAt");
  if (have?.version === version) return { ...have, updatedAt: behind ? have.updatedAt : updatedAt, behind };
  const count = int(meta, "parts");
  if (count < 1 || count > MAX_PARTS) throw new Error(`dashboardCache/meta: ${count} parts`);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < count; i++) {
    const p = await get(`dashboardCache/${partId(i)}`);
    if (!p || text(p, "version") !== version || typeof p.data?.bytesValue !== "string") throw new Error(`dashboardCache part ${i} is missing or from another version`);
    parts.push(Buffer.from(p.data.bytesValue as string, "base64"));
  }
  const rows = JSON.parse(gunzipSync(joinBytes(parts)).toString("utf8")) as RawRow[];
  if (rows.length !== int(meta, "rowCount")) throw new Error(`dashboardCache: ${rows.length} rows of ${int(meta, "rowCount")}`);
  return { version, rows, updatedAt, behind };
}
