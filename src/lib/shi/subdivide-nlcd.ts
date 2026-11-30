/**
 * NLCD 2021 land cover + impervious at a point via MRLC WCS (30 m).
 * Observed remote sensing — not building footprints or delineation.
 */

import {
  SUBDIVIDE_ATTR,
  SUBDIVIDE_ENGINE,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

const WCS = "https://www.mrlc.gov/geoserver/mrlc_download/wcs";
const LC_ID = "mrlc_download__NLCD_2021_Land_Cover_L48";
const IMP_ID = "mrlc_download__NLCD_2021_Impervious_L48";
const FETCH_MS = 30_000;
const HALF_M = 45; // ~3×30 m pixels

export const NLCD_EPOCH = "2021";

/** Common NLCD 2019/2021 class labels (legend). */
export const NLCD_CLASS_LABELS: Record<number, string> = {
  11: "Open water",
  12: "Perennial ice/snow",
  21: "Developed, open space",
  22: "Developed, low intensity",
  23: "Developed, medium intensity",
  24: "Developed, high intensity",
  31: "Barren land",
  41: "Deciduous forest",
  42: "Evergreen forest",
  43: "Mixed forest",
  52: "Shrub/scrub",
  71: "Grassland/herbaceous",
  81: "Pasture/hay",
  82: "Cultivated crops",
  90: "Woody wetlands",
  95: "Emergent herbaceous wetlands",
};

export type NlcdPointResult = {
  engine: typeof SUBDIVIDE_ENGINE;
  version: "nlcd-v1";
  honesty: SubdivideHonestyTag;
  honestyDetail: string;
  attribution: string;
  epoch: string;
  resolutionM: 30;
  lat: number;
  lng: number;
  landCoverClass: number | null;
  landCoverLabel: string | null;
  imperviousPct: number | null;
  queriedAt: string;
};

/** NAD83 / Conus Albers (EPSG:5070) forward — WGS84 lat/lng treated as NAD83 for planning. */
export function wgs84ToEpsg5070(lng: number, lat: number): { x: number; y: number } {
  const a = 6378137.0;
  const f = 1 / 298.257222101;
  const e2 = f * (2 - f);
  const e = Math.sqrt(e2);
  const lon0 = (-96 * Math.PI) / 180;
  const lat0 = (23 * Math.PI) / 180;
  const phi1 = (29.5 * Math.PI) / 180;
  const phi2 = (45.5 * Math.PI) / 180;
  const lon = (lng * Math.PI) / 180;
  const phi = (lat * Math.PI) / 180;

  const q = (p: number) => {
    const s = Math.sin(p);
    const es = e * s;
    return (
      (1 - e2) *
      (s / (1 - e2 * s * s) -
        (1 / (2 * e)) * Math.log((1 - es) / (1 + es)))
    );
  };
  const m = (p: number) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);

  const m1 = m(phi1);
  const m2 = m(phi2);
  const q0 = q(lat0);
  const q1 = q(phi1);
  const q2 = q(phi2);
  const n = (m1 * m1 - m2 * m2) / (q2 - q1);
  const C = m1 * m1 + n * q1;
  const rho0 = (a * Math.sqrt(C - n * q0)) / n;
  const rho = (a * Math.sqrt(C - n * q(phi))) / n;
  const theta = n * (lon - lon0);
  return {
    x: rho * Math.sin(theta),
    y: rho0 - rho * Math.cos(theta),
  };
}

/** Minimal uncompressed TIFF reader for NLCD WCS uint8 (strips or single tile). */
export function readTiffUint8Center(buf: Buffer): number | null {
  if (buf.length < 8) return null;
  const le = buf[0] === 0x49 && buf[1] === 0x49;
  const be = buf[0] === 0x4d && buf[1] === 0x4d;
  if (!le && !be) return null;
  const u16 = (o: number) => (le ? buf.readUInt16LE(o) : buf.readUInt16BE(o));
  const u32 = (o: number) => (le ? buf.readUInt32LE(o) : buf.readUInt32BE(o));
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > buf.length) return null;
  const n = u16(ifd);
  let width = 0;
  let height = 0;
  let bps = 0;
  let compression = 1;
  let stripOffset = 0;
  let tileOffset = 0;
  let tileWidth = 0;
  let tileLength = 0;
  for (let i = 0; i < n; i++) {
    const off = ifd + 2 + i * 12;
    if (off + 12 > buf.length) break;
    const tag = u16(off);
    const typ = u16(off + 2);
    const count = u32(off + 4);
    const valOff = off + 8;
    const oneVal = () => {
      if (typ === 3 && count === 1) return u16(valOff);
      if (typ === 4 && count === 1) return u32(valOff);
      if (typ === 3 && count > 1) return u16(u32(valOff));
      if (typ === 4 && count > 1) return u32(u32(valOff));
      return u32(valOff);
    };
    if (tag === 256) width = oneVal();
    else if (tag === 257) height = oneVal();
    else if (tag === 258) bps = typ === 3 ? u16(valOff) : oneVal();
    else if (tag === 259) compression = oneVal();
    else if (tag === 273) {
      stripOffset =
        count === 1 ? (typ === 3 ? u16(valOff) : u32(valOff)) : u32(u32(valOff));
    } else if (tag === 322) tileWidth = oneVal();
    else if (tag === 323) tileLength = oneVal();
    else if (tag === 324) {
      tileOffset =
        count === 1 ? (typ === 3 ? u16(valOff) : u32(valOff)) : u32(u32(valOff));
    }
  }
  if (!width || !height || bps !== 8 || compression !== 1) return null;
  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);
  if (tileOffset > 0 && tileWidth > 0 && tileLength > 0) {
    // Single-tile NLCD clips from MRLC WCS
    const idx = tileOffset + cy * tileWidth + cx;
    if (idx >= buf.length) return null;
    return buf[idx] ?? null;
  }
  if (stripOffset <= 0) return null;
  const idx = stripOffset + cy * width + cx;
  if (idx >= buf.length) return null;
  return buf[idx] ?? null;
}

async function fetchCoverage(
  coverageId: string,
  x: number,
  y: number,
  fetchImpl: typeof fetch,
): Promise<Buffer> {
  const url = new URL(WCS);
  url.searchParams.set("service", "WCS");
  url.searchParams.set("version", "2.0.1");
  url.searchParams.set("request", "GetCoverage");
  url.searchParams.set("coverageId", coverageId);
  url.searchParams.append("subset", `X(${x - HALF_M},${x + HALF_M})`);
  url.searchParams.append("subset", `Y(${y - HALF_M},${y + HALF_M})`);
  url.searchParams.set("format", "image/geotiff");

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), FETCH_MS);
    try {
      const res = await fetchImpl(url.toString(), { signal: ctrl.signal });
      if (res.status >= 500) {
        lastErr = new Error(`NLCD WCS HTTP ${res.status}`);
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      if (!res.ok) throw new Error(`NLCD WCS HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e instanceof Error ? e : new Error(String(e));
      if (attempt < 2) await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    } finally {
      clearTimeout(t);
    }
  }
  throw lastErr ?? new Error("NLCD WCS failed");
}

export async function fetchNlcdAtPoint(opts: {
  lat: number;
  lng: number;
  fetchImpl?: typeof fetch;
}): Promise<NlcdPointResult> {
  const { lat, lng } = opts;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    throw new Error("lat and lng required");
  }
  const fetchFn = opts.fetchImpl ?? fetch;
  const { x, y } = wgs84ToEpsg5070(lng, lat);

  const [lcBuf, impBuf] = await Promise.all([
    fetchCoverage(LC_ID, x, y, fetchFn),
    fetchCoverage(IMP_ID, x, y, fetchFn),
  ]);

  const landCoverClass = readTiffUint8Center(lcBuf);
  const imperviousPct = readTiffUint8Center(impBuf);

  const ok = landCoverClass != null || imperviousPct != null;
  return {
    engine: SUBDIVIDE_ENGINE,
    version: "nlcd-v1",
    honesty: ok ? "Observed" : "Unknown",
    honestyDetail:
      "NLCD 2021 · 30 m pixels — existing condition remote sensing. Not a building footprint, wetland delineation, or proposed impervious.",
    attribution: SUBDIVIDE_ATTR.nlcd,
    epoch: NLCD_EPOCH,
    resolutionM: 30,
    lat,
    lng,
    landCoverClass,
    landCoverLabel:
      landCoverClass != null
        ? (NLCD_CLASS_LABELS[landCoverClass] ?? `Class ${landCoverClass}`)
        : null,
    imperviousPct,
    queriedAt: new Date().toISOString(),
  };
}
