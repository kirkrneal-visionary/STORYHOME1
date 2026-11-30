/**
 * Multi-parcel topology helpers for Subdivide (topo_v1_js).
 * Pure geometry — no PostGIS yet. Exact union acres Unresolved when overlaps detected.
 */

import {
  pointInPolygon,
  polygonAreaSqMeters,
  type LatLng,
} from "@/lib/geo";
import {
  SUBDIVIDE_ENGINE,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

const SQ_M_PER_ACRE = 4046.8564224;
const TOUCH_M = 2; // edge proximity for connectivity (meters, approx)

export type SubdivideParcelInput = {
  source: string;
  propId: string;
  legalAcreage: number | null;
  /** GeoJSON Polygon or MultiPolygon coordinates (WGS84) */
  geometry:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] };
};

export type SubdivideTopologyResult = {
  engine: typeof SUBDIVIDE_ENGINE;
  version: "topo_v1_js";
  honesty: {
    cadAcresSum: SubdivideHonestyTag;
    calculatedAcres: SubdivideHonestyTag;
    connectivity: SubdivideHonestyTag;
  };
  honestyDetail: string;
  parcelCount: number;
  cadAcresSum: number | null;
  cadAcresMissing: number;
  /** Sum of per-parcel spherical acres when no overlaps; null if overlaps */
  combinedCalculatedAcres: number | null;
  perParcel: Array<{
    source: string;
    propId: string;
    legalAcreage: number | null;
    calculatedAcres: number;
    invalid: boolean;
  }>;
  flags: {
    invalidGeometry: boolean;
    overlapsDetected: boolean;
    disconnected: boolean;
    componentCount: number;
  };
  calculatedAt: string;
};

function ringToLatLng(ring: number[][]): LatLng[] {
  const pts: LatLng[] = [];
  for (const c of ring) {
    const lng = c[0];
    const lat = c[1];
    if (typeof lng === "number" && typeof lat === "number") {
      pts.push({ lat, lng });
    }
  }
  // drop duplicate close
  if (
    pts.length > 1 &&
    pts[0].lat === pts[pts.length - 1].lat &&
    pts[0].lng === pts[pts.length - 1].lng
  ) {
    pts.pop();
  }
  return pts;
}

function exteriorRings(
  geom: SubdivideParcelInput["geometry"],
): LatLng[][] {
  if (geom.type === "Polygon") {
    const ring = geom.coordinates[0];
    return ring ? [ringToLatLng(ring)] : [];
  }
  const out: LatLng[][] = [];
  for (const poly of geom.coordinates) {
    const ring = poly[0];
    if (ring) out.push(ringToLatLng(ring));
  }
  return out;
}

/**
 * Geodesic acres from WGS84 rings. Exterior rings add; interior rings (holes)
 * subtract. Ignoring holes previously inflated Calculated acres vs CAD legal.
 */
function areaAcresForGeom(geom: SubdivideParcelInput["geometry"]): number {
  let sum = 0;
  const polys =
    geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) {
    if (!poly?.length) continue;
    const outer = ringToLatLng(poly[0]!);
    if (outer.length >= 3) {
      sum += polygonAreaSqMeters(outer) / SQ_M_PER_ACRE;
    }
    for (let i = 1; i < poly.length; i++) {
      const hole = ringToLatLng(poly[i]!);
      if (hole.length >= 3) {
        sum -= polygonAreaSqMeters(hole) / SQ_M_PER_ACRE;
      }
    }
  }
  return Math.max(0, sum);
}

function ringsInvalid(rings: LatLng[][]): boolean {
  return rings.length === 0 || rings.every((r) => r.length < 3);
}

function ringCentroid(ring: LatLng[]): LatLng {
  let lat = 0;
  let lng = 0;
  for (const p of ring) {
    lat += p.lat;
    lng += p.lng;
  }
  return { lat: lat / ring.length, lng: lng / ring.length };
}

/**
 * Area overlap / containment — not mere shared boundary (adjacent lots).
 * Shared edges are connectivity, not double-counted area.
 */
function ringsOverlap(a: LatLng[], b: LatLng[]): boolean {
  if (a.length < 3 || b.length < 3) return false;
  if (pointInPolygon(ringCentroid(a), b)) return true;
  if (pointInPolygon(ringCentroid(b), a)) return true;
  for (let i = 0; i < a.length; i++) {
    const a1 = a[i];
    const a2 = a[(i + 1) % a.length];
    for (let j = 0; j < b.length; j++) {
      const b1 = b[j];
      const b2 = b[(j + 1) % b.length];
      if (segmentsProperCross(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

function orient(p: LatLng, q: LatLng, r: LatLng): number {
  const v = (q.lng - p.lng) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lng - p.lng);
  if (Math.abs(v) < 1e-15) return 0;
  return v > 0 ? 1 : 2;
}

/** Proper crossing only — collinear / shared-boundary touches excluded. */
function segmentsProperCross(
  p1: LatLng,
  q1: LatLng,
  p2: LatLng,
  q2: LatLng,
): boolean {
  const o1 = orient(p1, q1, p2);
  const o2 = orient(p1, q1, q2);
  const o3 = orient(p2, q2, p1);
  const o4 = orient(p2, q2, q1);
  if (o1 === 0 || o2 === 0 || o3 === 0 || o4 === 0) return false;
  return o1 !== o2 && o3 !== o4;
}

/** Approx meters between two lat/lng (haversine * 1609.34). */
function distM(a: LatLng, b: LatLng): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6378137;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}

function ringsTouchOrNear(a: LatLng[], b: LatLng[]): boolean {
  if (ringsOverlap(a, b)) return true;
  for (const p of a) {
    for (const q of b) {
      if (distM(p, q) <= TOUCH_M) return true;
    }
  }
  // sample midpoints of edges vs other ring vertices
  for (let i = 0; i < a.length; i++) {
    const mid = {
      lat: (a[i].lat + a[(i + 1) % a.length].lat) / 2,
      lng: (a[i].lng + a[(i + 1) % a.length].lng) / 2,
    };
    for (const q of b) {
      if (distM(mid, q) <= TOUCH_M) return true;
    }
  }
  return false;
}

function parcelsConnected(
  ringsList: LatLng[][][],
): { disconnected: boolean; componentCount: number } {
  const n = ringsList.length;
  if (n <= 1) return { disconnected: false, componentCount: n };
  const adj: boolean[][] = Array.from({ length: n }, () =>
    Array.from({ length: n }, () => false),
  );
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      let touch = false;
      for (const ra of ringsList[i]) {
        for (const rb of ringsList[j]) {
          if (ringsTouchOrNear(ra, rb)) {
            touch = true;
            break;
          }
        }
        if (touch) break;
      }
      adj[i][j] = adj[j][i] = touch;
    }
  }
  const seen = new Array(n).fill(false);
  let components = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    components++;
    const stack = [i];
    seen[i] = true;
    while (stack.length) {
      const u = stack.pop()!;
      for (let v = 0; v < n; v++) {
        if (adj[u][v] && !seen[v]) {
          seen[v] = true;
          stack.push(v);
        }
      }
    }
  }
  return { disconnected: components > 1, componentCount: components };
}

/**
 * Combine selected parcel geometries for Subdivide selection honesty.
 */
export function analyzeSubdivideTopology(
  parcels: SubdivideParcelInput[],
): SubdivideTopologyResult {
  if (!parcels.length) {
    return {
      engine: SUBDIVIDE_ENGINE,
      version: "topo_v1_js",
      honesty: {
        cadAcresSum: "Observed",
        calculatedAcres: "Unknown",
        connectivity: "Unknown",
      },
      honestyDetail: "No parcels supplied.",
      parcelCount: 0,
      cadAcresSum: null,
      cadAcresMissing: 0,
      combinedCalculatedAcres: null,
      perParcel: [],
      flags: {
        invalidGeometry: false,
        overlapsDetected: false,
        disconnected: false,
        componentCount: 0,
      },
      calculatedAt: new Date().toISOString(),
    };
  }

  const perParcel: SubdivideTopologyResult["perParcel"] = [];
  const ringsList: LatLng[][][] = [];
  let invalidGeometry = false;
  let cadSum = 0;
  let cadMissing = 0;
  let calcSum = 0;

  for (const p of parcels) {
    const rings = exteriorRings(p.geometry);
    const invalid = ringsInvalid(rings);
    if (invalid) invalidGeometry = true;
    const calculatedAcres = invalid ? 0 : areaAcresForGeom(p.geometry);
    calcSum += calculatedAcres;
    if (p.legalAcreage == null || !Number.isFinite(p.legalAcreage)) {
      cadMissing++;
    } else {
      cadSum += p.legalAcreage;
    }
    ringsList.push(rings);
    perParcel.push({
      source: p.source,
      propId: p.propId,
      legalAcreage: p.legalAcreage,
      calculatedAcres,
      invalid,
    });
  }

  let overlapsDetected = false;
  for (let i = 0; i < ringsList.length; i++) {
    for (let j = i + 1; j < ringsList.length; j++) {
      for (const ra of ringsList[i]) {
        for (const rb of ringsList[j]) {
          if (ringsOverlap(ra, rb)) {
            overlapsDetected = true;
            break;
          }
        }
        if (overlapsDetected) break;
      }
      if (overlapsDetected) break;
    }
  }

  const { disconnected, componentCount } = parcelsConnected(ringsList);

  const combinedCalculatedAcres = overlapsDetected ? null : calcSum;

  return {
    engine: SUBDIVIDE_ENGINE,
    version: "topo_v1_js",
    honesty: {
      cadAcresSum: "Observed",
      calculatedAcres: overlapsDetected ? "Unresolved" : "Calculated",
      connectivity: "Calculated",
    },
    honestyDetail: overlapsDetected
      ? "Overlaps detected — exact union acres Unresolved until PostGIS topology. CAD legal acres remain Observed tax-roll sums. Connectivity is geometric, not legal assemblage."
      : "Per-parcel spherical geodesic acres summed (no overlaps detected). CAD legal acres are tax-roll Observed. Not a survey. Connectivity is geometric, not legal assemblage.",
    parcelCount: parcels.length,
    cadAcresSum: cadMissing === parcels.length ? null : cadSum,
    cadAcresMissing: cadMissing,
    combinedCalculatedAcres,
    perParcel,
    flags: {
      invalidGeometry,
      overlapsDetected,
      disconnected,
      componentCount,
    },
    calculatedAt: new Date().toISOString(),
  };
}
