/**
 * NOAA Atlas 14 point precipitation frequency (Texas Volume 11).
 * Design-storm depths — not historical weather. Brief: historical rain ≠ design storm.
 */

import {
  SUBDIVIDE_ATTR,
  SUBDIVIDE_ENGINE,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

const PFDS_MEAN =
  "https://hdsc.nws.noaa.gov/cgi-bin/new/fe_text_mean.csv";
const FETCH_MS = 15_000;

export const ATLAS14_VOLUME = "11";
export const ATLAS14_VERSION = "2";
export const ATLAS14_SERIES = "pds" as const;

export type Atlas14DepthRow = {
  duration: string;
  /** ARI years → depth inches */
  depthsIn: Record<string, number>;
};

export type Atlas14PointResult = {
  engine: typeof SUBDIVIDE_ENGINE;
  version: "atlas14-v1";
  honesty: SubdivideHonestyTag;
  honestyDetail: string;
  attribution: string;
  volume: string;
  atlasVersion: string;
  series: typeof ATLAS14_SERIES;
  lat: number;
  lng: number;
  units: "inches";
  dataType: "depth";
  /** Convenience: 24-hr depths by ARI when present */
  depth24hIn: Record<string, number> | null;
  rows: Atlas14DepthRow[];
  queriedAt: string;
  rawHeader: string[];
};

function clampCoord(n: number, min: number, max: number): number | null {
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return n;
}

/** Parse PFDS mean CSV text into duration rows. */
export function parseAtlas14MeanCsv(text: string): {
  header: string[];
  rows: Atlas14DepthRow[];
  depth24hIn: Record<string, number> | null;
} {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const tableIdx = lines.findIndex((l) =>
    l.toLowerCase().startsWith("by duration for ari"),
  );
  if (tableIdx < 0) {
    return { header: [], rows: [], depth24hIn: null };
  }

  const headerLine = lines[tableIdx];
  const aris = headerLine
    .split(",")
    .slice(1)
    .map((s) => s.trim())
    .filter(Boolean);

  const rows: Atlas14DepthRow[] = [];
  for (let i = tableIdx + 1; i < lines.length; i++) {
    const parts = lines[i].split(",").map((s) => s.trim());
    if (parts.length < 2) continue;
    let duration = parts[0];
    if (duration.endsWith(":")) duration = duration.slice(0, -1);
    const depthsIn: Record<string, number> = {};
    for (let a = 0; a < aris.length; a++) {
      const v = Number(parts[a + 1]);
      if (Number.isFinite(v)) depthsIn[aris[a]] = v;
    }
    if (Object.keys(depthsIn).length) {
      rows.push({ duration, depthsIn });
    }
  }

  const h24 = rows.find(
    (r) =>
      r.duration.toLowerCase() === "24-hr" ||
      r.duration.toLowerCase() === "24-hour",
  );
  return {
    header: aris,
    rows,
    depth24hIn: h24 ? h24.depthsIn : null,
  };
}

/**
 * Fetch Atlas 14 PDS precipitation depths (inches) at a WGS84 point.
 */
export async function fetchAtlas14AtPoint(opts: {
  lat: number;
  lng: number;
  fetchImpl?: typeof fetch;
}): Promise<Atlas14PointResult> {
  const lat = clampCoord(opts.lat, -90, 90);
  const lng = clampCoord(opts.lng, -180, 180);
  if (lat == null || lng == null) {
    throw new Error("lat and lng required");
  }

  const url = new URL(PFDS_MEAN);
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lng));
  url.searchParams.set("type", "pf");
  url.searchParams.set("data", "depth");
  url.searchParams.set("units", "english");
  url.searchParams.set("series", ATLAS14_SERIES);

  const fetchFn = opts.fetchImpl ?? fetch;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), FETCH_MS);
  let text: string;
  try {
    const res = await fetchFn(url.toString(), {
      signal: ctrl.signal,
      headers: { Accept: "text/csv,text/plain,*/*" },
      redirect: "follow",
    });
    if (!res.ok) {
      throw new Error(`Atlas 14 HTTP ${res.status}`);
    }
    text = await res.text();
  } finally {
    clearTimeout(t);
  }

  if (!/atlas\s*14/i.test(text) && !/by duration for ari/i.test(text)) {
    throw new Error("Atlas 14 response missing frequency table");
  }

  const parsed = parseAtlas14MeanCsv(text);
  if (!parsed.rows.length) {
    throw new Error("Atlas 14 table empty");
  }

  return {
    engine: SUBDIVIDE_ENGINE,
    version: "atlas14-v1",
    honesty: "Observed",
    honestyDetail:
      "NOAA Atlas 14 precipitation frequency estimate — design storm depths, not a live weather observation. Historical rain must not substitute for these values.",
    attribution: SUBDIVIDE_ATTR.atlas14,
    volume: ATLAS14_VOLUME,
    atlasVersion: ATLAS14_VERSION,
    series: ATLAS14_SERIES,
    lat,
    lng,
    units: "inches",
    dataType: "depth",
    depth24hIn: parsed.depth24hIn,
    rows: parsed.rows,
    queriedAt: new Date().toISOString(),
    rawHeader: parsed.header,
  };
}
