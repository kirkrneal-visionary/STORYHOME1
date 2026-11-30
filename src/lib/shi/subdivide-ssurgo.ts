/**
 * SSURGO soils via NRCS Soil Data Access — hydrologic group for Subdivide CN inputs.
 * Planning-scale Observed soils — not a septic approval or survey.
 */

import {
  SUBDIVIDE_ATTR,
  SUBDIVIDE_ENGINE,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

const SDA_POST = "https://SDMDataAccess.nrcs.usda.gov/Tabular/post.rest";
const FETCH_MS = 20_000;

/** Launch-7 SSURGO area symbols (Verified 2026-11-30). Polk+San Jacinto share TX617. */
export const SSURGO_LAUNCH7_AREASYMBOLS = [
  "TX005", // Angelina
  "TX291", // Liberty
  "TX455", // Trinity
  "TX457", // Tyler
  "TX471", // Walker
  "TX617", // Polk and San Jacinto
] as const;

export type SsurgoComponent = {
  mukey: string;
  muname: string | null;
  areasymbol: string | null;
  hydgrp: string | null;
  comppct: number | null;
  majcompflag: string | null;
};

export type SsurgoPointResult = {
  engine: typeof SUBDIVIDE_ENGINE;
  version: "ssurgo-v1";
  honesty: SubdivideHonestyTag;
  honestyDetail: string;
  attribution: string;
  lat: number;
  lng: number;
  /** Worst-case letter among major components (D > C > B > A); dual B/D → D */
  dominantHydgrp: string | null;
  components: SsurgoComponent[];
  queriedAt: string;
};

function hydgrpRank(g: string): number {
  const u = g.toUpperCase();
  if (u.includes("D")) return 4;
  if (u.includes("C")) return 3;
  if (u.includes("B")) return 2;
  if (u.includes("A")) return 1;
  return 0;
}

/** Prefer worse (higher runoff) group when dual codes like B/D appear. */
export function pickDominantHydgrp(
  components: Array<{ hydgrp: string | null; majcompflag?: string | null }>,
): string | null {
  const majors = components.filter(
    (c) =>
      c.hydgrp &&
      (c.majcompflag == null ||
        String(c.majcompflag).toUpperCase() === "YES" ||
        String(c.majcompflag) === "1"),
  );
  const pool = majors.length ? majors : components.filter((c) => c.hydgrp);
  let best: string | null = null;
  let bestRank = -1;
  for (const c of pool) {
    const g = (c.hydgrp ?? "").trim();
    if (!g) continue;
    const r = hydgrpRank(g);
    if (r > bestRank) {
      bestRank = r;
      if (g.includes("/")) {
        const parts = g.split("/").map((p) => p.trim().toUpperCase());
        best = parts.sort((a, b) => hydgrpRank(b) - hydgrpRank(a))[0] ?? g;
      } else {
        best = g.toUpperCase();
      }
    }
  }
  return best;
}

async function sdaQuery(
  sql: string,
  fetchImpl: typeof fetch,
): Promise<unknown[][]> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const body = new URLSearchParams();
    body.set("FORMAT", "JSON");
    body.set("QUERY", sql);
    const res = await fetchImpl(SDA_POST, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`SSURGO SDA HTTP ${res.status}`);
    const json = (await res.json()) as { Table?: unknown[][] };
    return Array.isArray(json.Table) ? json.Table : [];
  } finally {
    clearTimeout(t);
  }
}

/**
 * Map units / hydrologic groups at a WGS84 point (launch-7 surveys).
 */
export async function fetchSsurgoAtPoint(opts: {
  lat: number;
  lng: number;
  fetchImpl?: typeof fetch;
}): Promise<SsurgoPointResult> {
  const { lat, lng } = opts;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("lat and lng required");
  }
  const fetchFn = opts.fetchImpl ?? fetch;
  const wkt = `POINT(${lng} ${lat})`;
  const areaList = SSURGO_LAUNCH7_AREASYMBOLS.map((s) => `'${s}'`).join(",");

  const sql = `
SELECT TOP 25
  mu.mukey,
  mu.muname,
  la.areasymbol,
  c.hydgrp,
  c.comppct_r,
  c.majcompflag
FROM mapunit AS mu
INNER JOIN legend AS la ON la.lkey = mu.lkey
INNER JOIN component AS c ON c.mukey = mu.mukey
WHERE c.majcompflag = 'Yes'
  AND la.areasymbol IN (${areaList})
  AND mu.mukey IN (SELECT * FROM SDA_Get_Mukey_from_intersection_with_WktWgs84('${wkt}'))
ORDER BY c.comppct_r DESC
`.trim();

  const table = await sdaQuery(sql, fetchFn);

  const components: SsurgoComponent[] = table.map((row) => ({
    mukey: String(row[0] ?? ""),
    muname: row[1] != null ? String(row[1]) : null,
    areasymbol: row[2] != null ? String(row[2]) : null,
    hydgrp: row[3] != null ? String(row[3]) : null,
    comppct:
      row[4] != null && Number.isFinite(Number(row[4])) ? Number(row[4]) : null,
    majcompflag: row[5] != null ? String(row[5]) : null,
  }));

  return {
    engine: SUBDIVIDE_ENGINE,
    version: "ssurgo-v1",
    honesty: components.length ? "Observed" : "Unknown",
    honestyDetail: components.length
      ? "SSURGO map-unit hydrologic group (planning scale) — not a survey or OSSF approval. Missing soils ≠ good soils."
      : "No SSURGO major-component hit at this point in launch-7 survey areas.",
    attribution: SUBDIVIDE_ATTR.ssurgo,
    lat,
    lng,
    dominantHydgrp: pickDominantHydgrp(components),
    components,
    queriedAt: new Date().toISOString(),
  };
}
