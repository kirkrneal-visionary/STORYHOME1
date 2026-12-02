/**
 * Subdivide street generator — roads and lots from the land that remains.
 *
 * Order: steep/flow reservations (only with an elevation grid) → entrance from
 * adjoining roads (a highway is not automatic access) → through streets where
 * they connect, cul-de-sacs where buildable land ends → lots off those streets.
 * Not a plat. Relief / 3D exaggeration is never an input.
 */

import {
  pointInPolygon,
  polygonAreaSqMeters,
  type LatLng,
} from "@/lib/geo";
import type { SubdivideHonestyTag } from "@/lib/shi/subdivide-honesty";
import type { SubdivideLotGoals } from "@/lib/shi/subdivide-desk";
import type {
  SubdivideAdjoiningRoad,
  SubdivideCommercialAllocation,
  SubdivideConceptFeature,
  SubdivideConceptKind,
  SubdivideDevGoal,
  SubdivideElevationGrid,
  SubdividePriorities,
  SubdivideTerrainContext,
} from "@/lib/shi/subdivide-concept";

export const SUBDIVIDE_LAYOUT_ENGINE = "layout_v2" as const;

const SQ_M_PER_ACRE = 4046.8564224;
const METERS_PER_DEG_LAT = 111_320;

export type LayoutRingSet = LatLng[][];

export type LayoutBuildArgs = {
  altId: string;
  rings: LayoutRingSet;
  parentAcres: number;
  lotGoals: SubdivideLotGoals;
  goal: SubdivideDevGoal;
  commercial: SubdivideCommercialAllocation;
  priorities: SubdividePriorities;
  rowWidthFt: number;
  terrain: SubdivideTerrainContext | null;
  /** Boundary point the user moved. Rebuilds internal roads. */
  entrancePoint?: LatLng | null;
  adjoiningRoads?: SubdivideAdjoiningRoad[];
  /** Route names when lines were not loaded. Highway names are not access. */
  mappedRouteIds?: string[];
  /** CAD interior rings. Not buildable, and not drawn as a street. */
  holes?: LatLng[][];
};

export type LayoutBuildResult = {
  features: SubdivideConceptFeature[];
  residentialLotCount: number;
  residentialAcres: number;
  residentialMinAcres: number | null;
  residentialAvgAcres: number | null;
  residentialMaxAcres: number | null;
  commercialLotCount: number;
  commercialAcres: number;
  roadLengthFt: number;
  roadRowAcres: number;
  greenAcres: number;
  drainageReserveAcres: number;
  commercialFrontageFt: number | null;
  unallocatedAcres: number;
  assumptions: string[];
  gaps: string[];
  terrainAnalyzed: boolean;
  culDeSacCount: number;
};

type Vec = { x: number; y: number };

type LocalFrame = {
  originLng: number;
  originLat: number;
  mPerLng: number;
};

type FeatProps = {
  kind: SubdivideConceptKind;
  id: string;
  label: string;
  acres: number;
  honesty: SubdivideHonestyTag;
  altId: string;
};

const EMPTY_STATS = {
  residentialLotCount: 0,
  residentialAcres: 0,
  residentialMinAcres: null,
  residentialAvgAcres: null,
  residentialMaxAcres: null,
  commercialLotCount: 0,
  commercialAcres: 0,
  roadLengthFt: 0,
  roadRowAcres: 0,
  greenAcres: 0,
  drainageReserveAcres: 0,
  commercialFrontageFt: null,
  unallocatedAcres: 0,
  terrainAnalyzed: false,
  culDeSacCount: 0,
} as const;

/** IH / US / SH / Hwy are highways. FM, county, and named local streets are not. */
export function classifyRoadAccess(
  routeId: string,
): "highway" | "local" | "unknown" {
  const raw = routeId.trim();
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (/^(FM|RM|RR|CR|PR|LP)/.test(compact)) return "local";
  if (/^(IH|US|SH)/.test(compact) || /^I\d/.test(compact)) return "highway";
  if (/\b(FM|RM|COUNTY|CR|AVE|RD|DR|ST|LN|ROAD|STREET|LANE)\b/i.test(raw)) {
    return "local";
  }
  if (
    /\b(IH|INTERSTATE|U\.?S\.?|SH|HWY|HIGHWAY|STATE HWY|STATE HIGHWAY)\b/i.test(raw)
  ) {
    return "highway";
  }
  return "unknown";
}

function metersPerDegLng(lat: number): number {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

function makeFrame(rings: LayoutRingSet): LocalFrame | null {
  let n = 0;
  let sumLat = 0;
  let sumLng = 0;
  for (const ring of rings) {
    for (const p of ring) {
      sumLat += p.lat;
      sumLng += p.lng;
      n++;
    }
  }
  if (!n) return null;
  const originLat = sumLat / n;
  const originLng = sumLng / n;
  return { originLng, originLat, mPerLng: metersPerDegLng(originLat) };
}

function toLocal(frame: LocalFrame, p: LatLng): Vec {
  return {
    x: (p.lng - frame.originLng) * frame.mPerLng,
    y: (p.lat - frame.originLat) * METERS_PER_DEG_LAT,
  };
}

function toLatLng(frame: LocalFrame, v: Vec): LatLng {
  return {
    lng: frame.originLng + v.x / frame.mPerLng,
    lat: frame.originLat + v.y / METERS_PER_DEG_LAT,
  };
}

function closeCoords(ring: LatLng[]): number[][] {
  const coords = ring.map((p) => [p.lng, p.lat] as number[]);
  if (!coords.length) return coords;
  const a = coords[0]!;
  const b = coords[coords.length - 1]!;
  if (a[0] !== b[0] || a[1] !== b[1]) coords.push([a[0]!, a[1]!]);
  return coords;
}

function polyFeature(ring: LatLng[], props: FeatProps): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [closeCoords(ring)] },
    properties: props,
  };
}

function lineFeature(pts: LatLng[], props: FeatProps): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates: pts.map((p) => [p.lng, p.lat]),
    },
    properties: props,
  };
}

function pointFeature(p: LatLng, props: FeatProps): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: props,
  };
}

function len(v: Vec): number {
  return Math.hypot(v.x, v.y);
}
function add(a: Vec, b: Vec): Vec {
  return { x: a.x + b.x, y: a.y + b.y };
}
function sub(a: Vec, b: Vec): Vec {
  return { x: a.x - b.x, y: a.y - b.y };
}
function scale(v: Vec, s: number): Vec {
  return { x: v.x * s, y: v.y * s };
}
function norm(v: Vec): Vec {
  const L = len(v) || 1;
  return { x: v.x / L, y: v.y / L };
}
function perp(v: Vec): Vec {
  return { x: -v.y, y: v.x };
}
function dot(a: Vec, b: Vec): number {
  return a.x * b.x + a.y * b.y;
}
function rot(v: Vec, deg: number): Vec {
  const r = (deg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  return { x: v.x * c - v.y * s, y: v.x * s + v.y * c };
}
function lerp(a: Vec, b: Vec, t: number): Vec {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

function distPointSeg(p: Vec, a: Vec, b: Vec): number {
  const ab = sub(b, a);
  const ap = sub(p, a);
  const ab2 = ab.x * ab.x + ab.y * ab.y;
  if (ab2 < 1e-9) return len(ap);
  let t = (ap.x * ab.x + ap.y * ab.y) / ab2;
  t = Math.max(0, Math.min(1, t));
  return len(sub(p, add(a, scale(ab, t))));
}

function nearestOnPolyline(
  p: Vec,
  cl: Vec[],
): { p: Vec; d: number } | null {
  let best: { p: Vec; d: number } | null = null;
  for (let i = 0; i < cl.length - 1; i++) {
    const a = cl[i]!;
    const b = cl[i + 1]!;
    const ab = sub(b, a);
    const ab2 = ab.x * ab.x + ab.y * ab.y;
    let t = ab2 < 1e-9 ? 0 : dot(sub(p, a), ab) / ab2;
    t = Math.max(0, Math.min(1, t));
    const q = add(a, scale(ab, t));
    const d = len(sub(p, q));
    if (!best || d < best.d) best = { p: q, d };
  }
  return best;
}

function polylineLength(pts: Vec[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += len(sub(pts[i]!, pts[i - 1]!));
  return L;
}

function acresOfRing(ring: LatLng[]): number {
  return polygonAreaSqMeters(ring) / SQ_M_PER_ACRE;
}

function dedupeRing(ring: LatLng[]): LatLng[] {
  const out: LatLng[] = [];
  for (const p of ring) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(prev.lng - p.lng) < 1e-12 && Math.abs(prev.lat - p.lat) < 1e-12) {
      continue;
    }
    out.push(p);
  }
  if (out.length > 1) {
    const a = out[0]!;
    const b = out[out.length - 1]!;
    if (a.lng === b.lng && a.lat === b.lat) out.pop();
  }
  return out;
}

function pointInAny(rings: LayoutRingSet, p: LatLng): boolean {
  return rings.some((r) => r.length >= 3 && pointInPolygon(p, r));
}

function localInParent(frame: LocalFrame, rings: LayoutRingSet, p: Vec): boolean {
  return pointInAny(rings, toLatLng(frame, p));
}

/** Inside the parent, with a 2 m slack so a shared parcel edge does not split a street. */
function localInParentSlack(
  frame: LocalFrame,
  rings: LayoutRingSet,
  p: Vec,
): boolean {
  if (localInParent(frame, rings, p)) return true;
  const probes = [
    { x: 2, y: 0 },
    { x: -2, y: 0 },
    { x: 0, y: 2 },
    { x: 0, y: -2 },
  ];
  return probes.some((d) => localInParent(frame, rings, add(p, d)));
}

function ringAreaLocal(ring: Vec[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return Math.abs(a) / 2;
}

function centroid(ring: Vec[]): Vec {
  let x = 0;
  let y = 0;
  for (const p of ring) {
    x += p.x;
    y += p.y;
  }
  const n = Math.max(1, ring.length);
  return { x: x / n, y: y / n };
}

function qkey(x: number, y: number): string {
  const qx = Math.round(x * 20) / 20;
  const qy = Math.round(y * 20) / 20;
  return `${qx},${qy}`;
}

/** Outer rings of a grid mask. Shared cell edges cancel. */
function maskToRings(
  mask: boolean[][],
  width: number,
  height: number,
  corner: (col: number, row: number, cx: number, cy: number) => Vec,
): Vec[][] {
  type E = { ax: number; ay: number; bx: number; by: number };
  const directed = new Map<string, E>();
  const addEdge = (a: Vec, b: Vec) => {
    const k = `${qkey(a.x, a.y)}|${qkey(b.x, b.y)}`;
    const rev = `${qkey(b.x, b.y)}|${qkey(a.x, a.y)}`;
    if (directed.has(rev)) directed.delete(rev);
    else directed.set(k, { ax: a.x, ay: a.y, bx: b.x, by: b.y });
  };
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!mask[row]?.[col]) continue;
      const c00 = corner(col, row, 0, 0);
      const c10 = corner(col, row, 1, 0);
      const c11 = corner(col, row, 1, 1);
      const c01 = corner(col, row, 0, 1);
      addEdge(c00, c10);
      addEdge(c10, c11);
      addEdge(c11, c01);
      addEdge(c01, c00);
    }
  }
  const from = new Map<string, E[]>();
  for (const e of directed.values()) {
    const k = qkey(e.ax, e.ay);
    const arr = from.get(k) ?? [];
    arr.push(e);
    from.set(k, arr);
  }
  const used = new Set<E>();
  const rings: Vec[][] = [];
  for (const e0 of directed.values()) {
    if (used.has(e0)) continue;
    const ring: Vec[] = [];
    let e: E | undefined = e0;
    let guard = 0;
    while (e && !used.has(e) && guard++ < 20000) {
      used.add(e);
      ring.push({ x: e.ax, y: e.ay });
      const nexts: E[] = from.get(qkey(e.bx, e.by)) ?? [];
      e = nexts.find((n: E) => !used.has(n));
    }
    if (ring.length >= 3 && ringAreaLocal(ring) > 180) rings.push(ring);
  }
  return rings;
}

type GridMasks = {
  analyzed: boolean;
  reason: string;
  steep: boolean[][];
  flow: boolean[][];
  width: number;
  height: number;
  west: number;
  south: number;
  east: number;
  north: number;
};

function analyzeElevationGrid(
  grid: SubdivideElevationGrid | null | undefined,
  inside: (lng: number, lat: number) => boolean,
  followTerrain: boolean,
): GridMasks {
  const empty = (reason: string): GridMasks => ({
    analyzed: false,
    reason,
    steep: [],
    flow: [],
    width: 0,
    height: 0,
    west: 0,
    south: 0,
    east: 0,
    north: 0,
  });
  if (!grid) return empty("no-grid");
  const { elevationsM, width, height, west, south, east, north } = grid;
  if (
    width < 8 ||
    height < 8 ||
    elevationsM.length !== width * height ||
    !(east > west) ||
    !(north > south)
  ) {
    return empty("coarse-or-invalid");
  }
  const lonStep = (east - west) / width;
  const latStep = (north - south) / height;
  const midLat = (north + south) / 2;
  const cellM =
    ((lonStep * metersPerDegLng(midLat)) + latStep * METERS_PER_DEG_LAT) / 2;
  if (!Number.isFinite(cellM) || cellM > 80 || cellM < 1) return empty("resolution");

  const zAt = (col: number, row: number): number | null => {
    if (col < 0 || row < 0 || col >= width || row >= height) return null;
    const z = elevationsM[row * width + col];
    if (z == null || !Number.isFinite(z) || z <= -500) return null;
    return z;
  };
  const lngOf = (col: number) => west + (col + 0.5) * lonStep;
  const latOf = (row: number) => north - (row + 0.5) * latStep;

  const slope: number[][] = Array.from({ length: height }, () =>
    Array<number>(width).fill(0),
  );
  const insideCell: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false),
  );
  let insideCount = 0;
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      if (!inside(lngOf(col), latOf(row))) continue;
      const z = zAt(col, row);
      const zl = zAt(col - 1, row);
      const zr = zAt(col + 1, row);
      const zu = zAt(col, row - 1);
      const zd = zAt(col, row + 1);
      if (z == null || zl == null || zr == null || zu == null || zd == null) {
        continue;
      }
      insideCell[row]![col] = true;
      insideCount++;
      const dzdx = (zr - zl) / (2 * cellM);
      const dzdy = (zu - zd) / (2 * cellM);
      slope[row]![col] = Math.sqrt(dzdx * dzdx + dzdy * dzdy) * 100;
    }
  }
  if (insideCount < 12) return empty("too-few-samples");

  const flowTo: Array<Array<{ c: number; r: number } | null>> = Array.from(
    { length: height },
    () => Array<{ c: number; r: number } | null>(width).fill(null),
  );
  const neigh = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];
  for (let row = 1; row < height - 1; row++) {
    for (let col = 1; col < width - 1; col++) {
      if (!insideCell[row]![col]) continue;
      const z = zAt(col, row)!;
      let bestDrop = 0;
      let best: { c: number; r: number } | null = null;
      for (const [dc, dr] of neigh) {
        const c2 = col + dc!;
        const r2 = row + dr!;
        if (!insideCell[r2]?.[c2]) continue;
        const z2 = zAt(c2, r2);
        if (z2 == null) continue;
        const dist = cellM * Math.hypot(dc!, dr!);
        const drop = (z - z2) / dist;
        if (drop > bestDrop) {
          bestDrop = drop;
          best = { c: c2, r: r2 };
        }
      }
      flowTo[row]![col] = best;
    }
  }
  const order: Array<{ c: number; r: number; z: number }> = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!insideCell[row]![col]) continue;
      order.push({ c: col, r: row, z: zAt(col, row)! });
    }
  }
  order.sort((a, b) => b.z - a.z);
  const accum: number[][] = Array.from({ length: height }, () =>
    Array<number>(width).fill(0),
  );
  for (const cell of order) accum[cell.r]![cell.c] = 1;
  for (const cell of order) {
    const nxt = flowTo[cell.r]![cell.c];
    if (!nxt) continue;
    accum[nxt.r]![nxt.c] += accum[cell.r]![cell.c]!;
  }

  let slopeCut = followTerrain ? 12 : 15;
  const slopeSamples: number[] = [];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (insideCell[row]![col]) slopeSamples.push(slope[row]![col]!);
    }
  }
  slopeSamples.sort((a, b) => a - b);
  const steepCountAt = (cut: number) =>
    slopeSamples.reduce((n, s) => n + (s >= cut ? 1 : 0), 0);
  if (steepCountAt(slopeCut) > insideCount * 0.4) {
    const idx = Math.min(
      slopeSamples.length - 1,
      Math.floor(slopeSamples.length * 0.82),
    );
    slopeCut = Math.max(slopeCut, slopeSamples[idx] ?? slopeCut);
  }
  const steep: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false),
  );
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      steep[row]![col] =
        insideCell[row]![col] === true && slope[row]![col]! >= slopeCut;
    }
  }

  let flowCut = Math.max(8, Math.floor(insideCount * (followTerrain ? 0.04 : 0.055)));
  const flow: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false),
  );
  const paintFlow = (cut: number) => {
    let n = 0;
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        const on =
          insideCell[row]![col] === true && accum[row]![col]! >= cut;
        flow[row]![col] = on;
        if (on) n++;
      }
    }
    return n;
  };
  let flowN = paintFlow(flowCut);
  while (flowN > insideCount * 0.18 && flowCut < insideCount) {
    flowCut = Math.ceil(flowCut * 1.4);
    flowN = paintFlow(flowCut);
  }
  // Flow corridor wins over steep walls of the same cell.
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (flow[row]![col]) steep[row]![col] = false;
    }
  }
  dropTiny(steep, width, height, 3);
  dropTiny(flow, width, height, 3);

  return {
    analyzed: true,
    reason: "grid",
    steep,
    flow,
    width,
    height,
    west,
    south,
    east,
    north,
  };
}

function dropTiny(
  mask: boolean[][],
  width: number,
  height: number,
  minCells: number,
) {
  const seen: boolean[][] = Array.from({ length: height }, () =>
    Array<boolean>(width).fill(false),
  );
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      if (!mask[row]?.[col] || seen[row]![col]) continue;
      const stack = [[col, row]];
      const cells: Array<[number, number]> = [];
      seen[row]![col] = true;
      while (stack.length) {
        const [c, r] = stack.pop()!;
        cells.push([c!, r!]);
        for (const [dc, dr] of dirs) {
          const c2 = c! + dc!;
          const r2 = r! + dr!;
          if (c2 < 0 || r2 < 0 || c2 >= width || r2 >= height) continue;
          if (!mask[r2]?.[c2] || seen[r2]![c2]) continue;
          seen[r2]![c2] = true;
          stack.push([c2, r2]);
        }
      }
      if (cells.length < minCells) {
        for (const [c, r] of cells) mask[r]![c] = false;
      }
    }
  }
}

function effectiveTargetAcres(
  lotGoals: SubdivideLotGoals,
  priorities: SubdividePriorities,
): number {
  let t = lotGoals.targetAcres;
  if (priorities.moreLots) t = Math.max(lotGoals.minAcres, t * 0.72);
  return Math.max(lotGoals.minAcres, t);
}

function resolveCommercialAcres(
  parentAcres: number,
  goal: SubdivideDevGoal,
  commercial: SubdivideCommercialAllocation,
): number {
  if (goal === "residential") return 0;
  if (goal === "commercial") return parentAcres * 0.7;
  if (commercial.mode === "acres") {
    return Math.max(0, Math.min(commercial.acres, parentAcres * 0.8));
  }
  if (commercial.mode === "percent") {
    return parentAcres * (Math.max(0, Math.min(100, commercial.percent)) / 100);
  }
  if (commercial.acres > 0) {
    return Math.max(0, Math.min(commercial.acres, parentAcres * 0.8));
  }
  return parentAcres * 0.15;
}

function emptyResult(
  parentAcres: number,
  assumptions: string[],
  gaps: string[],
): LayoutBuildResult {
  return {
    features: [],
    ...EMPTY_STATS,
    unallocatedAcres: parentAcres,
    assumptions,
    gaps,
  };
}

/**
 * Build one concept: reservations, then streets, then lots.
 * Summary slope / relief / aspect never move a vertex. Only an elevation grid does.
 */
export function buildLayoutFeatures(args: LayoutBuildArgs): LayoutBuildResult {
  const {
    altId,
    rings,
    parentAcres,
    lotGoals,
    goal,
    commercial,
    priorities,
    rowWidthFt,
    terrain,
    entrancePoint,
    adjoiningRoads,
    mappedRouteIds,
    holes,
  } = args;

  const assumptions: string[] = [
    `ROW width ${rowWidthFt} ft is a planning Assumption — not county road acceptance.`,
    "Lots are clipped to stay inside the selected parent boundary — concept sketch, not a survey or plat.",
    "Mapped frontage and proposed entrances are not verified legal access.",
  ];
  const gaps: string[] = [
    "Jurisdiction setbacks / min frontage not enforced — lot sketch is not a compliance check.",
  ];

  const frame = makeFrame(rings);
  if (!frame || !rings.length) {
    return emptyResult(parentAcres, assumptions, [
      ...gaps,
      "Parent geometry missing or invalid.",
    ]);
  }

  const holeRings = (holes ?? [])
    .map((ring) => ring.map((p) => toLocal(frame, p)))
    .filter((ring) => ring.length >= 3);
  const inHole = (p: Vec) => holeRings.some((h) => pointInPolyLocal(p, h));
  const inParent = (p: Vec) => localInParent(frame, rings, p);
  const inParentSlack = (p: Vec) => localInParentSlack(frame, rings, p);

  const gridMasks = analyzeElevationGrid(
    terrain?.grid,
    (lng, lat) => pointInAny(rings, { lng, lat }),
    priorities.followTerrain,
  );
  const terrainAnalyzed = gridMasks.analyzed;

  const cornerOf = (col: number, row: number, cx: number, cy: number): Vec => {
    const lonStep = (gridMasks.east - gridMasks.west) / gridMasks.width;
    const latStep = (gridMasks.north - gridMasks.south) / gridMasks.height;
    return toLocal(frame, {
      lng: gridMasks.west + (col + cx) * lonStep,
      lat: gridMasks.north - (row + cy) * latStep,
    });
  };

  const reservationLL: LatLng[][] = [];
  const features: SubdivideConceptFeature[] = [];
  let greenAcres = 0;
  let shapedGreen = false;
  let drainageAcres = 0;

  const pullRing = (ring: Vec[]): LatLng[] | null => {
    const c = centroid(ring);
    const ll: LatLng[] = [];
    for (const p of ring) {
      if (inParent(p)) {
        ll.push(toLatLng(frame, p));
        continue;
      }
      let kept: LatLng | null = null;
      for (let i = 1; i <= 8; i++) {
        const q = lerp(p, c, i / 8);
        if (inParent(q)) {
          kept = toLatLng(frame, q);
          break;
        }
      }
      if (!kept) return null;
      ll.push(kept);
    }
    const cleaned = dedupeRing(ll);
    if (cleaned.length < 3) return null;
    if (!cleaned.every((p) => pointInAny(rings, p))) return null;
    return cleaned;
  };

  const addReservations = (
    mask: boolean[][],
    kind: "green" | "drainage_reservation",
  ) => {
    if (!terrainAnalyzed) return;
    const ringsL = maskToRings(
      mask,
      gridMasks.width,
      gridMasks.height,
      cornerOf,
    );
    let n = kind === "green" ? 0 : 0;
    for (const ringL of ringsL) {
      const ll = pullRing(ringL);
      if (!ll) continue;
      const acres = acresOfRing(ll);
      if (acres < 0.2) continue;
      n += 1;
      if (kind === "green") {
        greenAcres += acres;
        features.push(
          polyFeature(ll, {
            kind: "green",
            id: `G${n}`,
            label: `Steep ground · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Calculated",
            altId,
          }),
        );
      } else {
        drainageAcres += acres;
        features.push(
          polyFeature(ll, {
            kind: "drainage_reservation",
            id: `D${n}`,
            label: `Potential drainage area · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Calculated",
            altId,
          }),
        );
      }
      reservationLL.push(ll);
    }
  };

  addReservations(gridMasks.flow, "drainage_reservation");
  addReservations(gridMasks.steep, "green");

  const blocked = (p: Vec) => {
    if (!inParentSlack(p)) return true;
    const ll = toLatLng(frame, p);
    return reservationLL.some((r) => pointInPolygon(ll, r));
  };
  const buildable = (p: Vec) => !blocked(p);

  if (!terrainAnalyzed) {
    gaps.push("basic layout without terrain analysis");
    assumptions.push(
      "No elevation grid — streets follow the boundary and frontage only. Steep ground and flow were not reserved.",
    );
  } else if (reservationLL.length === 0) {
    assumptions.push(
      "Elevation grid was read before roads. No steep ground or concentrated flow met the reserve threshold, so the street plan is the field layout.",
    );
  } else {
    assumptions.push(
      "Elevation grid was read before roads. Steep ground is green. Concentrated flow is Potential drainage area. Streets stay out of those polygons.",
    );
  }
  assumptions.push(
    "Visual relief and 3D exaggeration are display only and do not move this geometry.",
  );

  // —— frontage / entrance (exterior of the union — shared parcel edges cancel) ——
  type Edge = { a: Vec; b: Vec; length: number; mid: Vec; inward: Vec };
  const edges: Edge[] = [];
  let sx = 0;
  let sy = 0;
  let sn = 0;
  for (const ring of rings) {
    for (const p of ring) {
      const v = toLocal(frame, p);
      sx += v.x;
      sy += v.y;
      sn++;
    }
  }
  const center = { x: sx / Math.max(1, sn), y: sy / Math.max(1, sn) };
  const exterior = unionExteriorLocal(rings, frame);
  const boundaryLoops = exterior.length ? exterior : rings.map((r) => r.map((p) => toLocal(frame, p)));
  for (const local of boundaryLoops) {
    for (let i = 0; i < local.length; i++) {
      const a = local[i]!;
      const b = local[(i + 1) % local.length]!;
      const L = len(sub(b, a));
      if (L < 18) continue;
      const mid = scale(add(a, b), 0.5);
      let inward = norm(sub(center, mid));
      const edgeDir = norm(sub(b, a));
      if (Math.abs(dot(inward, edgeDir)) > 0.92) {
        const nrm = perp(edgeDir);
        inward = dot(nrm, sub(center, mid)) >= 0 ? nrm : scale(nrm, -1);
      }
      // Keep the normal that steps into the parent.
      if (!inParent(add(mid, scale(inward, 6)))) inward = scale(inward, -1);
      edges.push({ a, b, length: L, mid, inward });
    }
  }
  edges.sort((a, b) => b.length - a.length);
  if (!edges.length) {
    return emptyResult(parentAcres, assumptions, [
      ...gaps,
      "Could not derive a frontage edge.",
    ]);
  }

  const roadLines = (adjoiningRoads ?? [])
    .map((r) => ({
      access: r.accessClass || classifyRoadAccess(r.routeId),
      routeId: r.routeId,
      pts: r.path.map((p) => toLocal(frame, p)).filter((_, i, arr) => i < arr.length),
    }))
    .filter((r) => r.pts.length >= 2);

  const distToRoadClass = (p: Vec, access: "highway" | "local" | "unknown") => {
    let best = Infinity;
    for (const road of roadLines) {
      if (road.access !== access) continue;
      for (let i = 0; i < road.pts.length - 1; i++) {
        best = Math.min(best, distPointSeg(p, road.pts[i]!, road.pts[i + 1]!));
      }
    }
    return best;
  };

  const routeIds = mappedRouteIds ?? [];
  const routeClasses = routeIds.map((id) => classifyRoadAccess(id));
  const namedHighway = routeClasses.some((c) => c === "highway");
  const namedLocal = routeClasses.some((c) => c === "local" || c === "unknown");
  const linedLocal = roadLines.some((r) => r.access !== "highway");
  const linedHighway = roadLines.some((r) => r.access === "highway");

  let frontage = edges[0]!;
  let entranceHonesty: SubdivideHonestyTag = "Assumption";
  let entranceNote = "Proposed entrance on the longest boundary edge.";
  let localEntrance: Vec | null = null;

  const distToOneRoad = (
    p: Vec,
    road: { pts: Vec[] },
  ): number => {
    let best = Infinity;
    for (let i = 0; i < road.pts.length - 1; i++) {
      best = Math.min(best, distPointSeg(p, road.pts[i]!, road.pts[i + 1]!));
    }
    return best;
  };

  if (roadLines.length) {
    // A named local street is often split into short boundary edges.
    // Score the whole run beside that street, and do not use a highway
    // when a local road also touches the tract.
    const localRoads = roadLines.filter((r) => r.access !== "highway");
    type FrontSample = { p: Vec; inward: Vec; tangent: Vec };
    let bestRun: FrontSample[] | null = null;
    let bestRoadName = "";
    for (const road of localRoads) {
      for (const loop of boundaryLoops) {
        let run: FrontSample[] = [];
        const flush = () => {
          if (run.length >= 4 && (!bestRun || run.length > bestRun.length)) {
            bestRun = run.slice();
            bestRoadName = road.routeId;
          }
          run = [];
        };
        for (let i = 0; i < loop.length; i++) {
          const a = loop[i]!;
          const b = loop[(i + 1) % loop.length]!;
          const span = len(sub(b, a));
          if (span < 0.5) continue;
          const tangent = norm(sub(b, a));
          const n = Math.max(1, Math.ceil(span / 12));
          for (let s = 0; s < n; s++) {
            const p = lerp(a, b, s / n);
            if (distToOneRoad(p, road) > 40) {
              if (run.length) flush();
              continue;
            }
            let inward = norm(sub(center, p));
            const edgeDir = tangent;
            if (Math.abs(dot(inward, edgeDir)) > 0.92) {
              const nrm = perp(edgeDir);
              inward = dot(nrm, sub(center, p)) >= 0 ? nrm : scale(nrm, -1);
            }
            if (!inParent(add(p, scale(inward, 8)))) inward = scale(inward, -1);
            run.push({ p, inward, tangent });
          }
        }
        if (run.length) flush();
      }
    }
    const chosen = bestRun as FrontSample[] | null;
    if (chosen && chosen.length >= 4) {
      const run = chosen;
      let pick = run[Math.floor(run.length / 2)]!;
      let foundOpen = false;
      for (let k = 0; k < run.length; k++) {
        const i = (Math.floor(run.length / 2) + (k % 2 === 0 ? -1 : 1) * Math.ceil(k / 2) + run.length) % run.length;
        const sample = run[i]!;
        if (buildable(add(sample.p, scale(sample.inward, 24)))) {
          pick = sample;
          foundOpen = true;
          break;
        }
      }
      if (!foundOpen) pick = run[Math.floor(run.length / 2)]!;
      frontage = {
        a: add(pick.p, scale(pick.tangent, -24)),
        b: add(pick.p, scale(pick.tangent, 24)),
        length: 48,
        mid: pick.p,
        inward: pick.inward,
      };
      localEntrance = pick.p;
      entranceHonesty = "Observed";
      entranceNote = `Proposed entrance from ${bestRoadName}. Highway frontage was not used as access.`;
    }
  }

  if (roadLines.length && !localEntrance) {
    let bestScore = -1;
    let bestEdge = edges[0]!;
    let bestClass: "highway" | "local" | "unknown" = "unknown";
    for (const edge of edges) {
      for (const access of ["local", "unknown", "highway"] as const) {
        let near = 0;
        for (let s = 0; s <= 4; s++) {
          const p = lerp(edge.a, edge.b, s / 4);
          if (distToRoadClass(p, access) < 45) near++;
        }
        if (near < 2) continue;
        const weight = access === "highway" ? 0.12 : access === "local" ? 1 : 0.55;
        const first = add(edge.mid, scale(edge.inward, 28));
        const open = buildable(first) ? 1 : 0.25;
        const score = edge.length * weight * open * (near / 5);
        if (score > bestScore) {
          bestScore = score;
          bestEdge = edge;
          bestClass = access;
        }
      }
    }
    if (bestScore > 0) {
      frontage = bestEdge;
      entranceHonesty = "Observed";
      if (bestClass === "highway") {
        entranceNote =
          "Proposed entrance on highway frontage — a highway is not automatic access.";
        gaps.push(
          "Only highway frontage scored as a candidate. Entrance stays proposed until access is confirmed.",
        );
      } else {
        entranceNote = `Proposed entrance from adjoining ${bestClass} road frontage. Highway frontage was not used as access.`;
      }
    }
  } else if (namedHighway && !namedLocal) {
    entranceNote =
      "Proposed entrance — mapped frontage is a highway, which is not automatic access, and road lines were not loaded.";
    gaps.push(
      "Highway frontage is not an entrance by itself. Set the entrance on a local road if one serves the tract.",
    );
  } else if (routeIds.length) {
    entranceNote =
      "Proposed entrance on the longest boundary — mapped road names are loaded but their lines are not.";
  }

  if (
    (goal === "mixed" || goal === "commercial") &&
    commercial.mode === "frontage" &&
    commercial.frontage
  ) {
    const a = toLocal(frame, commercial.frontage.a);
    const b = toLocal(frame, commercial.frontage.b);
    const mid = scale(add(a, b), 0.5);
    let inward = norm(sub(center, mid));
    const edgeDir = norm(sub(b, a));
    if (Math.abs(dot(inward, edgeDir)) > 0.92) {
      const nrm = perp(edgeDir);
      inward = dot(nrm, sub(center, mid)) >= 0 ? nrm : scale(nrm, -1);
    }
    frontage = { a, b, length: len(sub(b, a)), mid, inward };
    entranceHonesty = "Observed";
    entranceNote = "Entrance follows the commercial frontage segment you set.";
  }

  let entrance = localEntrance ?? frontage.mid;
  if (entrancePoint) {
    let best = edges[0]!;
    let bestD = Infinity;
    const want = toLocal(frame, entrancePoint);
    for (const edge of edges) {
      const d = distPointSeg(want, edge.a, edge.b);
      if (d < bestD) {
        bestD = d;
        best = edge;
      }
    }
    const ab = sub(best.b, best.a);
    const ab2 = dot(ab, ab) || 1;
    let t = dot(sub(want, best.a), ab) / ab2;
    t = Math.max(0.08, Math.min(0.92, t));
    entrance = add(best.a, scale(ab, t));
    frontage = best;
    entranceNote = "Entrance moved — internal streets rebuilt from this boundary point.";
    entranceHonesty = "Assumption";
  }

  // Nudge entrance just inside so the stub starts on the tract.
  let guard = 0;
  while (!inParent(entrance) && guard++ < 20) {
    entrance = add(entrance, scale(frontage.inward, 2));
  }

  assumptions.push(entranceNote);
  if (linedHighway && linedLocal) {
    assumptions.push(
      "A highway beside the tract was not used as the entrance while a local road also fronts the site.",
    );
  }

  const rowWidthM = Math.max(8, rowWidthFt * 0.3048);
  const halfRow = rowWidthM / 2;
  const targetAcres = effectiveTargetAcres(lotGoals, priorities);
  const lotArea = Math.max(targetAcres, 0.25) * SQ_M_PER_ACRE;
  const frontageM = Math.max(
    priorities.moreLots ? 22 : 28,
    Math.min(80, Math.sqrt(lotArea) * (priorities.moreLots ? 0.46 : 0.58)),
  );
  const depthTarget = lotArea / frontageM;
  const spacing =
    (depthTarget * 2 + rowWidthM) * (priorities.lessRoad ? 1.45 : 1) +
    (priorities.moreLots ? 0 : 8);
  const bulbR = Math.max(24, Math.min(32, rowWidthM * 2));

  const u = norm(sub(frontage.b, frontage.a));
  const v = norm(frontage.inward);
  const origin = frontage.a;

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const ring of rings) {
    for (const p of ring) {
      const d = sub(toLocal(frame, p), origin);
      const pu = dot(d, u);
      const pv = dot(d, v);
      minU = Math.min(minU, pu);
      maxU = Math.max(maxU, pu);
      minV = Math.min(minV, pv);
      maxV = Math.max(maxV, pv);
    }
  }
  const widthU = maxU - minU;
  const depthV = maxV - minV;

  const traceLine = (a: Vec, b: Vec, step = 10): Vec[][] => {
    const delta = sub(b, a);
    const L = len(delta);
    if (L < 8) return [];
    const dir = norm(delta);
    const segments: Vec[][] = [];
    let cur: Vec[] = [];
    const n = Math.ceil(L / step);
    for (let i = 0; i <= n; i++) {
      const p = add(a, scale(dir, Math.min(L, i * step)));
      if (buildable(p)) cur.push(p);
      else if (cur.length >= 2) {
        segments.push(cur);
        cur = [];
      } else cur = [];
    }
    if (cur.length >= 2) segments.push(cur);
    return segments.filter((s) => polylineLength(s) >= 24);
  };

  const roads: Vec[][] = [];
  const pushRoad = (seg: Vec[]) => {
    if (polylineLength(seg) < 24) return;
    roads.push(seg);
  };

  const reservedFrac = (greenAcres + drainageAcres) / Math.max(0.1, parentAcres);
  // A field with a modest ravine still uses connected streets. Those streets
  // stop at the reserved land and turn into cul-de-sacs. Only a site that is
  // mostly unbuildable switches to a curving spine.
  const simpleField = reservedFrac < 0.22 && depthV > 40 && widthU > 40;

  const entranceU = dot(sub(entrance, origin), u);
  const entranceV = dot(sub(entrance, origin), v);

  if (priorities.moreGreen) {
    const want = Math.max(1.4, Math.min(parentAcres * 0.12, 8));
    const side = Math.sqrt(want * SQ_M_PER_ACRE);
    const half = side / 2;
    const spots = [
      add(origin, add(scale(u, minU + half + 10), scale(v, maxV - half - 10))),
      add(origin, add(scale(u, maxU - half - 10), scale(v, maxV - half - 10))),
      add(origin, add(scale(u, (minU + maxU) / 2), scale(v, maxV - half - 10))),
    ];
    for (const c of spots) {
      const rect = [
        add(c, add(scale(u, -half), scale(v, -half))),
        add(c, add(scale(u, half), scale(v, -half))),
        add(c, add(scale(u, half), scale(v, half))),
        add(c, add(scale(u, -half), scale(v, half))),
      ];
      const ll = rect.map((p) => toLatLng(frame, p));
      if (!ll.every((p) => pointInAny(rings, p))) continue;
      if (ll.some((p) => reservationLL.some((r) => pointInPolygon(p, r)))) continue;
      const acres = acresOfRing(ll);
      if (acres < 0.4) continue;
      greenAcres += acres;
      const n = features.filter((f) => f.properties.kind === "green").length + 1;
      features.push(
        polyFeature(ll, {
          kind: "green",
          id: `G${n}`,
          label: `Green space · ${acres.toFixed(2)} ac`,
          acres: Number(acres.toFixed(4)),
          honesty: "Assumption",
          altId,
        }),
      );
      reservationLL.push(ll);
      break;
    }
  }

  // A clear field is a through-street grid. Steep ground and drainage are not
  // a bar dropped through that grid: the street runs along their edge and
  // stops in a bulb. Lot rows are placed later, and only where they touch
  // a street.
  let lotDepthM = depthTarget;
  if (reservationLL.length === 0) {
    const ideal = Math.max(
      34,
      Math.min(150, priorities.moreLots ? depthTarget * 0.78 : depthTarget),
    );
    const limitN = priorities.lessRoad ? 2 : priorities.moreLots ? 8 : 5;
    let bestN = 1;
    let bestDepth = Math.max(30, (depthV - rowWidthM) / 2);
    let bestErr = Infinity;
    const maxN = Math.max(1, Math.min(limitN, Math.floor(Math.max(depthV, 1) / 80)));
    for (let n = 1; n <= maxN; n++) {
      const depth = (depthV - n * rowWidthM) / (2 * n);
      if (depth < 28) continue;
      const err = Math.abs(depth - ideal);
      if (err < bestErr) {
        bestErr = err;
        bestN = n;
        bestDepth = depth;
      }
    }
    lotDepthM = bestDepth;
    const streetV: number[] = [];
    const streetU: number[] = [];
    for (let i = 0; i < bestN; i++) {
      streetV.push(minV + bestDepth + halfRow + i * (2 * bestDepth + rowWidthM));
    }
    const block = frontageM * (priorities.lessRoad ? 9 : priorities.moreLots ? 4.2 : 6.2);
    let nConn = Math.max(2, Math.round(widthU / Math.max(90, block)));
    if (priorities.lessRoad) nConn = 1;
    nConn = Math.min(6, nConn);
    const uInset = Math.min(bestDepth * 0.45, Math.max(halfRow + 10, widthU * 0.05));
    const uLo = minU + uInset + halfRow;
    const uHi = maxU - uInset - halfRow;
    if (!(uHi > uLo + 30)) {
      streetU.push(
        Math.max(minU + halfRow + 6, Math.min(maxU - halfRow - 6, entranceU)),
      );
    } else {
      for (let i = 0; i < nConn; i++) {
        const t = nConn === 1 ? 0.5 : i / (nConn - 1);
        streetU.push(uLo + t * (uHi - uLo));
      }
      let near = 0;
      let nearD = Infinity;
      for (let i = 0; i < streetU.length; i++) {
        const d = Math.abs(streetU[i]! - entranceU);
        if (d < nearD) {
          nearD = d;
          near = i;
        }
      }
      streetU[near] = Math.max(
        minU + halfRow + 6,
        Math.min(maxU - halfRow - 6, entranceU),
      );
    }
    const uWest = minU + halfRow + 6;
    const uEast = maxU - halfRow - 6;
    const vSouth = Math.min(...streetV);
    const vNorth = Math.max(...streetV);
    for (const vv of streetV) {
      const a = add(origin, add(scale(u, uWest), scale(v, vv)));
      const b = add(origin, add(scale(u, uEast), scale(v, vv)));
      for (const seg of traceLine(a, b)) pushRoad(seg);
    }
    for (const uu of streetU) {
      const a = add(
        origin,
        add(scale(u, uu), scale(v, Math.min(entranceV, vSouth))),
      );
      const b = add(origin, add(scale(u, uu), scale(v, vNorth)));
      for (const seg of traceLine(a, b)) pushRoad(seg);
    }
  }

  const distToOtherRoads = (p: Vec, self: Vec[] | null): number => {
    let best = Infinity;
    for (const cl of roads) {
      if (self && cl === self) continue;
      const hit = nearestOnPolyline(p, cl);
      if (hit && hit.d < best) best = hit.d;
    }
    return best;
  };

  const endpointJoined = (p: Vec, self: Vec[]): boolean => {
    if (distPointSeg(p, frontage.a, frontage.b) < 24) return true;
    return distToOtherRoads(p, self) < 20;
  };

  // Bend the reserved corridor so it is not a straight band. The center
  // follows the middle of the parcel at each station (the notch and the
  // step move that middle), and the width follows the drainage, which is
  // wider at the low end. Streets then follow that edge.
  if (reservationLL.length > 0) {
    let bMinX = Infinity;
    let bMaxX = -Infinity;
    let bMinY = Infinity;
    let bMaxY = -Infinity;
    for (const loop of boundaryLoops) {
      for (const p of loop) {
        bMinX = Math.min(bMinX, p.x);
        bMaxX = Math.max(bMaxX, p.x);
        bMinY = Math.min(bMinY, p.y);
        bMaxY = Math.max(bMaxY, p.y);
      }
    }
    const gStep = 16;
    const gCols = Math.max(1, Math.ceil((bMaxX - bMinX) / gStep));
    const gRows = Math.max(1, Math.ceil((bMaxY - bMinY) / gStep));
    const cellOf = (col: number, row: number): Vec => ({
      x: bMinX + (col + 0.5) * gStep,
      y: bMaxY - (row + 0.5) * gStep,
    });
    const onReserve: boolean[][] = Array.from({ length: gRows }, () =>
      Array(gCols).fill(false),
    );
    for (let row = 0; row < gRows; row++) {
      for (let col = 0; col < gCols; col++) {
        const p = cellOf(col, row);
        if (!inParent(p)) continue;
        const ll = toLatLng(frame, p);
        if (reservationLL.some((r) => pointInPolygon(ll, r))) onReserve[row]![col] = true;
      }
    }
    type Span = { y: number; mid: number; half: number; shift: number };
    const spans: Span[] = [];
    for (let row = 0; row < gRows; row++) {
      let c0 = -1;
      let c1 = -1;
      for (let col = 0; col < gCols; col++) {
        if (!onReserve[row]![col]) continue;
        if (c0 < 0) c0 = col;
        c1 = col;
      }
      if (c0 < 0 || c1 < 0) continue;
      const y = cellOf(0, row).y;
      const x0 = cellOf(c0, row).x;
      const x1 = cellOf(c1, row).x;
      let lo = Infinity;
      let hi = -Infinity;
      for (let x = bMinX; x <= bMaxX; x += gStep) {
        if (!inParent({ x, y })) continue;
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      const mid = (x0 + x1) / 2;
      const parcelMid = Number.isFinite(lo) ? (lo + hi) / 2 : mid;
      const shift = Math.max(-52, Math.min(52, parcelMid - mid));
      spans.push({ y, mid, half: Math.max(18, (x1 - x0) / 2), shift });
    }
    const drainagePts: Vec[] = [];
    for (const f of features) {
      if (f.properties.kind !== "drainage_reservation" || f.geometry.type !== "Polygon") {
        continue;
      }
      for (const c of f.geometry.coordinates[0]!) {
        drainagePts.push(toLocal(frame, { lng: c[0]!, lat: c[1]! }));
      }
    }
    for (const p of drainagePts) {
      if (spans.some((s) => Math.abs(s.y - p.y) <= gStep * 0.75)) continue;
      let nearest = spans[0];
      let nd = Infinity;
      for (const s of spans) {
        const d = Math.abs(s.y - p.y);
        if (d < nd) {
          nd = d;
          nearest = s;
        }
      }
      if (!nearest) continue;
      spans.push({ y: p.y, mid: nearest.mid, half: nearest.half, shift: nearest.shift });
    }
    spans.sort((a, b) => b.y - a.y);
    if (spans.length >= 6) {
      const smoothN = (pick: (s: Span) => number, w: number) => {
        const raw = spans.map(pick);
        return raw.map((_, i) => {
          let sum = 0;
          let n = 0;
          for (let k = -w; k <= w; k++) {
            const j = i + k;
            if (j < 0 || j >= raw.length) continue;
            sum += raw[j]!;
            n += 1;
          }
          return sum / Math.max(1, n);
        });
      };
      const mids = smoothN((s) => s.mid, 4);
      const halves = smoothN((s) => s.half, 3);
      const shifts = smoothN((s) => s.shift, 4);
      const halvesSorted = halves.slice().sort((a, b) => a - b);
      const medianHalf = halvesSorted[Math.floor(halvesSorted.length / 2)] ?? 30;
      const need = halves.map((h) => h);
      for (const p of drainagePts) {
        let nearest = 0;
        let nd = Infinity;
        for (let i = 0; i < spans.length; i++) {
          const d = Math.abs(spans[i]!.y - p.y);
          if (d < nd) {
            nd = d;
            nearest = i;
          }
        }
        const center = mids[nearest]! + shifts[nearest]!;
        const reach = Math.min(130, Math.abs(p.x - center) + 18);
        for (let k = -1; k <= 1; k++) {
          const j = nearest + k;
          if (j < 0 || j >= need.length) continue;
          need[j] = Math.max(need[j]!, reach);
        }
      }
      const buildRing = () => {
        const left: Vec[] = [];
        const right: Vec[] = [];
        for (let i = 0; i < spans.length; i++) {
          const t = spans.length === 1 ? 0 : i / (spans.length - 1);
          const wide = halves[i]! > medianHalf * 1.12 || need[i]! > halves[i]! + 4;
          const neck = wide ? 1 : 0.75 + 0.25 * Math.sin(Math.PI * t);
          const half = Math.max(need[i]!, Math.max(18, halves[i]! * neck));
          const x = mids[i]! + shifts[i]!;
          const y = spans[i]!.y;
          left.push({ x: x - half, y });
          right.push({ x: x + half, y });
        }
        let ring = [...left, ...right.slice().reverse()];
        for (let pass = 0; pass < 2; pass++) {
          const next: Vec[] = [];
          const n = ring.length;
          for (let i = 0; i < n; i++) {
            const a = ring[i]!;
            const b = ring[(i + 1) % n]!;
            next.push(lerp(a, b, 0.3), lerp(a, b, 0.7));
          }
          ring = next;
        }
        return ring;
      };
      let shaped = buildRing();
      const outsideDrainage = (ring: Vec[]) => {
        const ll = ring.map((p) => toLatLng(frame, p));
        return drainagePts.filter((p) => !pointInPolygon(toLatLng(frame, p), ll));
      };
      for (let grow = 0; grow < 4; grow++) {
        const out = outsideDrainage(shaped);
        if (out.length === 0) break;
        for (const p of out) {
          let nearest = 0;
          let nd = Infinity;
          for (let i = 0; i < spans.length; i++) {
            const d = Math.abs(spans[i]!.y - p.y);
            if (d < nd) {
              nd = d;
              nearest = i;
            }
          }
          if (need[nearest]! >= 130) continue;
          for (let k = -1; k <= 1; k++) {
            const j = nearest + k;
            if (j < 0 || j >= need.length) continue;
            need[j] = Math.min(130, need[j]! + 10);
          }
        }
        shaped = buildRing();
      }
      const ll = dedupeRing(shaped.map((p) => toLatLng(frame, p)));
      const acres = acresOfRing(ll);
      if (ll.length >= 4 && acres >= 1) {
        for (let i = features.length - 1; i >= 0; i--) {
          if (features[i]!.properties.kind === "green") features.splice(i, 1);
        }
        greenAcres = acres;
        features.push(
          polyFeature(ll, {
            kind: "green",
            id: "G1",
            label: `Steep ground · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Calculated",
            altId,
          }),
        );
        const kept: LatLng[][] = [];
        for (const f of features) {
          if (f.properties.kind !== "drainage_reservation" || f.geometry.type !== "Polygon") {
            continue;
          }
          kept.push(f.geometry.coordinates[0]!.map((c) => ({ lng: c[0]!, lat: c[1]! })));
        }
        reservationLL.length = 0;
        reservationLL.push(ll, ...kept);
        shapedGreen = true;
      }
    }
  }

  // Steep ground and drainage bend the streets. The centerline sits between
  // the reserved edge and the parcel edge, so a wider ravine or a boundary
  // notch moves the road. Smoothing turns those shifts into a curve. The
  // road stays out of the green except where a later bulb stem stops.
  if (reservationLL.length > 0) {
    const lotD = Math.max(40, Math.min(68, depthTarget * 0.62));
    lotDepthM = lotD;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const loop of boundaryLoops) {
      for (const p of loop) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    const span = Math.max(maxX - minX, maxY - minY);
    const step = Math.max(8, Math.min(16, span / 80));
    const cols = Math.max(1, Math.ceil((maxX - minX) / step));
    const rows = Math.max(1, Math.ceil((maxY - minY) / step));
    const mask: boolean[][] = Array.from({ length: rows }, () =>
      Array(cols).fill(false),
    );
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = {
          x: minX + (c + 0.5) * step,
          y: maxY - (r + 0.5) * step,
        };
        const ll = toLatLng(frame, p);
        if (reservationLL.some((ring) => pointInPolygon(ll, ring))) mask[r]![c] = true;
      }
    }
    let rowsUsed = 0;
    let colsUsed = 0;
    const colHit = Array(cols).fill(false);
    for (let r = 0; r < rows; r++) {
      let any = false;
      for (let c = 0; c < cols; c++) {
        if (!mask[r]![c]) continue;
        any = true;
        colHit[c] = true;
      }
      if (any) rowsUsed++;
    }
    for (const hit of colHit) if (hit) colsUsed++;
    const verticalBar = rowsUsed >= colsUsed;
    const emitSmooth = (raw: Vec[]) => {
      const cleaned: Vec[] = [];
      for (const p of raw) {
        const prev = cleaned[cleaned.length - 1];
        if (!prev || len(sub(p, prev)) >= 6) cleaned.push(p);
      }
      if (cleaned.length < 2) return;
      let cur = cleaned;
      if (cur.length >= 3) {
        for (let pass = 0; pass < 3; pass++) {
          const next: Vec[] = [cur[0]!];
          for (let i = 0; i < cur.length - 1; i++) {
            const a = cur[i]!;
            const b = cur[i + 1]!;
            next.push(lerp(a, b, 0.28), lerp(a, b, 0.72));
          }
          next.push(cur[cur.length - 1]!);
          cur = next;
        }
      }
      let run: Vec[] = [];
      const flush = () => {
        if (polylineLength(run) > 48) pushRoad(run.slice());
        run = [];
      };
      let walked = 0;
      let prev: Vec | null = null;
      for (const p of cur) {
        if (prev) walked += len(sub(p, prev));
        prev = p;
        if (walked < 11 && p !== cur[cur.length - 1]) continue;
        walked = 0;
        if (!buildable(p) || !inParent(p)) {
          flush();
          continue;
        }
        if (run.length && len(sub(p, run[run.length - 1]!)) > 26) flush();
        run.push(p);
      }
      flush();
    };
    const scanBound = (originP: Vec, dir: Vec): number | null => {
      let last: number | null = null;
      for (let i = 1; i <= 80; i++) {
        const p = add(originP, scale(dir, i * step));
        if (!inParent(p) || !buildable(p)) {
          if (i > 3) break;
          continue;
        }
        last = i * step;
      }
      return last;
    };
    type Slice = { edge: number; bound: number; at: number };
    const slices: Slice[] = [];
    if (verticalBar) {
      for (let r = 0; r < rows; r++) {
        let c0 = -1;
        let c1 = -1;
        for (let c = 0; c < cols; c++) {
          if (!mask[r]![c]) continue;
          if (c0 < 0) c0 = c;
          c1 = c;
        }
        if (c0 < 0) continue;
        const y = maxY - (r + 0.5) * step;
        const leftEdge = minX + c0 * step;
        const rightEdge = minX + (c1 + 1) * step;
        const leftGap = scanBound({ x: leftEdge, y }, { x: -1, y: 0 });
        const rightGap = scanBound({ x: rightEdge, y }, { x: 1, y: 0 });
        if (leftGap != null) slices.push({ edge: leftEdge, bound: leftEdge - leftGap, at: y });
        if (rightGap != null) slices.push({ edge: rightEdge, bound: rightEdge + rightGap, at: y });
      }
    } else {
      for (let c = 0; c < cols; c++) {
        let r0 = -1;
        let r1 = -1;
        for (let r = 0; r < rows; r++) {
          if (!mask[r]![c]) continue;
          if (r0 < 0) r0 = r;
          r1 = r;
        }
        if (r0 < 0) continue;
        const x = minX + (c + 0.5) * step;
        const topEdge = maxY - r0 * step;
        const botEdge = maxY - (r1 + 1) * step;
        const topGap = scanBound({ x, y: topEdge }, { x: 0, y: 1 });
        const botGap = scanBound({ x, y: botEdge }, { x: 0, y: -1 });
        if (topGap != null) slices.push({ edge: topEdge, bound: topEdge + topGap, at: x });
        if (botGap != null) slices.push({ edge: botEdge, bound: botEdge - botGap, at: x });
      }
    }
    const sideKey = (s: Slice) => (s.bound < s.edge ? "a" : "b") + (verticalBar ? "v" : "h");
    const groups = new Map<string, Slice[]>();
    for (const s of slices) {
      const k = sideKey(s);
      const arr = groups.get(k) ?? [];
      arr.push(s);
      groups.set(k, arr);
    }
    const placeChain = (group: Slice[], fromEdge: (s: Slice) => number | null): Vec[] => {
      const ordered = group.slice().sort((a, b) => a.at - b.at);
      const raw: Vec[] = [];
      for (const s of ordered) {
        const coord = fromEdge(s);
        if (coord == null) continue;
        const p = verticalBar ? { x: coord, y: s.at } : { x: s.at, y: coord };
        if (buildable(p) && inParent(p)) raw.push(p);
      }
      const win = 5;
      const smoothed: Vec[] = [];
      for (let i = 0; i < raw.length; i++) {
        let sum = 0;
        let n = 0;
        for (let k = -win; k <= win; k++) {
          const j = i + k;
          if (j < 0 || j >= raw.length) continue;
          sum += verticalBar ? raw[j]!.x : raw[j]!.y;
          n++;
        }
        const c = sum / Math.max(1, n);
        const at = verticalBar ? raw[i]!.y : raw[i]!.x;
        const p = verticalBar ? { x: c, y: at } : { x: at, y: c };
        if (buildable(p) && inParent(p)) smoothed.push(p);
      }
      const before = roads.length;
      emitSmooth(smoothed);
      const tips: Vec[] = [];
      for (let i = before; i < roads.length; i++) {
        const cl = roads[i]!;
        if (polylineLength(cl) > 90) tips.push(cl[0]!, cl[cl.length - 1]!);
      }
      return tips;
    };
    const innerTips: Vec[] = [];
    for (const group of groups.values()) {
      innerTips.push(
        ...placeChain(group, (s) => {
          const gap = Math.abs(s.bound - s.edge);
          if (gap < halfRow + 36) return null;
          const want = Math.max(halfRow + 28, Math.min(lotD * 0.95, gap * 0.42));
          if (want > gap - (halfRow + 16)) return null;
          const sign = s.bound < s.edge ? -1 : 1;
          return s.edge + sign * want;
        }),
      );
      placeChain(group, (s) => {
        const gap = Math.abs(s.bound - s.edge);
        if (gap < 160 || gap > 340) return null;
        const sign = s.bound < s.edge ? -1 : 1;
        const inner =
          s.edge + sign * Math.max(halfRow + 28, Math.min(lotD * 0.95, gap * 0.42));
        const outer = s.bound - sign * (halfRow + 30);
        if (Math.abs(outer - inner) < lotD * 0.9) return null;
        return outer;
      });
    }
    // Curve across the open end of the ravine, joining the two inner streets.
    const rankedTips = innerTips
      .slice()
      .sort((a, b) => (verticalBar ? b.y - a.y : b.x - a.x));
    const tipA = rankedTips[0];
    const tipB = rankedTips[1];
    if (
      tipA &&
      tipB &&
      Math.abs((verticalBar ? tipA.y - tipB.y : tipA.x - tipB.x)) < 100 &&
      len(sub(tipA, tipB)) > 40 &&
      len(sub(tipA, tipB)) < 260
    ) {
      const mid = lerp(tipA, tipB, 0.5);
      const outward = verticalBar ? { x: 0, y: tipA.y >= tipB.y ? 1 : -1 } : { x: 1, y: 0 };
      let bulge: Vec | null = null;
      for (const dist of [36, 52]) {
        const trial = add(mid, scale(outward, dist));
        if (buildable(trial) && inParent(trial)) {
          bulge = trial;
          break;
        }
        const back = add(mid, scale(outward, -dist));
        if (buildable(back) && inParent(back)) {
          bulge = back;
          break;
        }
      }
      if (bulge) {
        const raw: Vec[] = [];
        for (let t = 0; t <= 1.001; t += 0.08) {
          const ab = lerp(tipA, tipB, t);
          raw.push(add(ab, scale(sub(bulge, mid), Math.sin(t * Math.PI))));
        }
        emitSmooth(raw);
      }
    }
    let linkTo: Vec | null = null;
    let linkD = Infinity;
    for (const cl of roads) {
      const hit = nearestOnPolyline(entrance, cl);
      if (hit && hit.d < linkD) {
        linkD = hit.d;
        linkTo = hit.p;
      }
    }
    if (linkTo && linkD > 16) {
      for (const seg of traceLine(entrance, linkTo)) {
        const start = seg[0]!;
        const end = seg[seg.length - 1]!;
        const reachesRoad =
          distToOtherRoads(start, null) < 28 || distToOtherRoads(end, null) < 28;
        const fromGate = len(sub(start, entrance)) < 24 || len(sub(end, entrance)) < 24;
        if (fromGate && reachesRoad) pushRoad(seg);
      }
    }
    const fullPeak = (cl: Vec[]) => {
      const a = cl[0]!;
      const b = cl[cl.length - 1]!;
      const side = perp(norm(sub(b, a)));
      let peak = 0;
      for (const p of cl) {
        const d = Math.abs(dot(sub(p, a), side));
        if (d > peak) peak = d;
      }
      return peak;
    };
    for (const cl of roads) {
      if (polylineLength(cl) < 120 || cl.length < 4 || fullPeak(cl) > 10) continue;
      const vertical =
        Math.abs(cl[cl.length - 1]!.y - cl[0]!.y) >=
        Math.abs(cl[cl.length - 1]!.x - cl[0]!.x);
      const axis = (p: Vec) => (vertical ? p.y : p.x);
      const cross = (p: Vec) => (vertical ? p.x : p.y);
      const mid = cl[Math.floor(cl.length / 2)]!;
      let donor: Vec[] | null = null;
      let best = Infinity;
      for (const other of roads) {
        if (other === cl || polylineLength(other) < 70 || fullPeak(other) < 8) continue;
        const om = other[Math.floor(other.length / 2)]!;
        const dist = Math.abs(cross(mid) - cross(om));
        if (dist < 36 || dist > 280 || dist >= best) continue;
        best = dist;
        donor = other;
      }
      if (!donor) continue;
      const samples = donor.slice().sort((p, q) => axis(p) - axis(q));
      const at = (t: number): number | null => {
        const first = samples[0]!;
        const last = samples[samples.length - 1]!;
        if (t < Math.min(axis(first), axis(last)) - 20) return null;
        if (t > Math.max(axis(first), axis(last)) + 20) return null;
        let prev = first;
        for (const p of samples) {
          const ap = axis(prev);
          const aq = axis(p);
          if (ap !== aq && (ap - t) * (aq - t) <= 0) {
            const u = (t - ap) / (aq - ap);
            return cross(prev) + (cross(p) - cross(prev)) * u;
          }
          prev = p;
        }
        let nearest = first;
        let nd = Infinity;
        for (const p of samples) {
          const d = Math.abs(axis(p) - t);
          if (d < nd) {
            nd = d;
            nearest = p;
          }
        }
        return nd < 36 ? cross(nearest) : null;
      };
      const c0 = at(axis(cl[0]!));
      const c1 = at(axis(cl[cl.length - 1]!));
      if (c0 == null || c1 == null) continue;
      const off = ((cross(cl[0]!) - c0) + (cross(cl[cl.length - 1]!) - c1)) / 2;
      for (let i = 1; i < cl.length - 1; i++) {
        const base = at(axis(cl[i]!));
        if (base == null) continue;
        const target = base + off;
        const moved = vertical
          ? { x: target, y: cl[i]!.y }
          : { x: cl[i]!.x, y: target };
        if (
          buildable(moved) &&
          inParent(moved) &&
          distToOtherRoads(moved, cl) > halfRow + 6
        ) {
          cl[i] = moved;
        }
      }
    }
  }

  // Snap near misses so a cross street actually meets its connector.
  for (const cl of roads) {
    for (const idx of [0, cl.length - 1]) {
      const p = cl[idx]!;
      let best: Vec | null = null;
      let bestD = 32;
      for (const other of roads) {
        if (other === cl) continue;
        const hit = nearestOnPolyline(p, other);
        if (hit && hit.d < bestD && hit.d > 0.4) {
          bestD = hit.d;
          best = hit.p;
        }
      }
      if (best) cl[idx] = best;
    }
  }

  let streetTree = false;
  const walkOpen = (start: Vec, heading: Vec, maxLen: number): Vec[] => {
    const step = 12;
    const pts: Vec[] = [];
    let cur = start;
    let hops = 0;
    while (!buildable(cur) && hops++ < 12) cur = add(cur, scale(norm(heading), 3));
    if (!buildable(cur)) return [];
    pts.push(cur);
    let head = norm(heading);
    let traveled = 0;
    let guard = 0;
    while (traveled < maxLen && guard++ < 400) {
      let moved = false;
      for (const deg of [0, 16, -16, 34, -34, 52, -52, 72, -72]) {
        const dir = rot(head, deg);
        const next = add(cur, scale(dir, step));
        if (!buildable(next)) continue;
        const near = distToOtherRoads(next, null);
        if (near < halfRow + 2 && traveled > step * 2) {
          pts.push(next);
          return pts;
        }
        if (near < halfRow) continue;
        head = norm(add(scale(head, 0.7), scale(dir, 0.3)));
        cur = next;
        pts.push(cur);
        traveled += step;
        moved = true;
        break;
      }
      if (!moved) break;
    }
    return pts.length >= 2 ? pts : [];
  };

  // A street that holds its heading. It may bow a few meters, and it may
  // step sideways to stay on buildable ground. It does not turn back, so it
  // cannot close the triangular loop.
  const rayStreet = (start: Vec, heading: Vec): Vec[] => {
    const step = 12;
    const dir0 = norm(heading);
    const pts: Vec[] = [];
    let cur = start;
    let hops = 0;
    while ((!buildable(cur) || !inParent(cur)) && hops++ < 6) {
      cur = add(cur, scale(dir0, 4));
    }
    if (!buildable(cur) || !inParent(cur)) return [];
    pts.push(cur);
    let guard = 0;
    while (guard++ < 90) {
      const along = pts.length * step;
      const bow = Math.sin(Math.min(along / 220, 1) * Math.PI) * 12;
      let placed = false;
      for (const side of [bow, bow + 10, bow - 10, 0]) {
        const next = add(add(cur, scale(dir0, step)), scale(perp(dir0), side));
        if (!buildable(next) || !inParent(next)) continue;
        const near = distToOtherRoads(next, null);
        if (near < halfRow + 4 && along > step * 3) return pts;
        const progress = dot(sub(next, start), dir0);
        const off = len(sub(sub(next, start), scale(dir0, progress)));
        if (off > 26) continue;
        if (progress < along - step) continue;
        cur = next;
        pts.push(cur);
        placed = true;
        break;
      }
      if (!placed) break;
    }
    return pts.length >= 2 ? pts : [];
  };

  if (reservationLL.length > 0) {
    const saved = roads.map((cl) => cl.slice());
    roads.length = 0;
    let spine = rayStreet(entrance, v);
    if (polylineLength(spine) < 70) {
      for (const deg of [24, -24, 48, -48]) {
        const alt = rayStreet(entrance, rot(v, deg));
        if (polylineLength(alt) > polylineLength(spine)) spine = alt;
      }
    }
    if (polylineLength(spine) >= 70) pushRoad(spine);
    // The north edge, in from the entrance, is buildable. A street there
    // reaches the east tract without crossing the steep ground.
    const alongSpine = spine.length >= 2 ? pointAlong(spine, 36) : null;
    const inset = alongSpine ? alongSpine.p : add(entrance, scale(v, 30));
    const eastWest = alongSpine ? perp(alongSpine.along) : perp(v);
    for (const side of [1, -1] as const) {
      const arm = rayStreet(inset, scale(eastWest, side));
      if (polylineLength(arm) > 60) pushRoad(arm);
    }
    const bases = roads.slice();
    let branches = 0;
    for (const cl of bases) {
      const total = polylineLength(cl);
      let cursor = Math.min(140, total * 0.4);
      while (cursor < total - 50 && branches < 4) {
        const at = pointAlong(cl, cursor);
        if (!at) break;
        for (const side of [1, -1] as const) {
          if (branches >= 4) break;
          const branch = rayStreet(at.p, scale(perp(at.along), side));
          if (polylineLength(branch) < 80) continue;
          let crowded = 0;
          let samples = 0;
          for (let i = 4; i < branch.length; i += 2) {
            samples += 1;
            if (distToOtherRoads(branch[i]!, null) < 75) crowded += 1;
          }
          if (samples > 0 && crowded / samples > 0.5) continue;
          pushRoad(branch);
          branches += 1;
        }
        cursor += 200;
      }
    }
    // One elbow, not a loop: from a free tip toward buildable land the
    // straight streets did not reach. It stops at the green or the boundary.
    for (let elbow = 0; elbow < 2; elbow++) {
      let far: Vec | null = null;
      let farD = 100;
      for (let x = minU; x <= maxU; x += 28) {
        for (let y = minV; y <= maxV; y += 28) {
          const p = add(origin, add(scale(u, x), scale(v, y)));
          if (!buildable(p) || !inParent(p)) continue;
          const d = distToOtherRoads(p, null);
          if (d > farD) {
            farD = d;
            far = p;
          }
        }
      }
      if (!far) break;
      let tip: Vec | null = null;
      let tipD = Infinity;
      for (const cl of roads) {
        if (cl.length < 2) continue;
        const end = cl[cl.length - 1]!;
        if (distToOtherRoads(end, cl) < 14) continue;
        const d = len(sub(end, far));
        if (d < tipD) {
          tipD = d;
          tip = end;
        }
      }
      if (!tip) break;
      const branch = rayStreet(tip, norm(sub(far, tip)));
      const tipPt = branch[branch.length - 1];
      const clear =
        tipPt !== undefined && distToOtherRoads(tipPt, branch) > 22;
      if (polylineLength(branch) > 70 && clear) pushRoad(branch);
      else break;
    }
    if (roads.length === 0) {
      for (const cl of saved) roads.push(cl);
    } else {
      streetTree = true;
    }
  }


  if (reservationLL.length === 0 && (!simpleField || roads.length === 0)) {
    const spine = walkOpen(
      entrance,
      v,
      Math.max(depthV, widthU) * (priorities.lessRoad ? 0.7 : 0.95),
    );
    if (spine.length >= 2) pushRoad(spine);
    const branchEvery = Math.max(70, spacing * (priorities.lessRoad ? 1.3 : 0.95));
    const spineRoads = roads.slice();
    for (const cl of spineRoads) {
      const total = polylineLength(cl);
      let cursor = branchEvery;
      while (cursor < total - 30) {
        const at = pointAlong(cl, cursor);
        if (!at) break;
        for (const side of [1, -1] as const) {
          const branch = walkOpen(
            at.p,
            scale(perp(at.along), side),
            priorities.lessRoad ? spacing * 0.8 : spacing * 1.15,
          );
          if (polylineLength(branch) > 36) pushRoad(branch);
        }
        cursor += branchEvery;
      }
    }
    // Pockets of buildable land the spine did not reach → a street that ends there.
    for (let pocket = 0; pocket < (priorities.lessRoad ? 1 : 3); pocket++) {
      let far: Vec | null = null;
      let farD = 80;
      const step = Math.max(24, Math.min(widthU, depthV) / 14);
      for (let x = minU; x <= maxU; x += step) {
        for (let y = minV; y <= maxV; y += step) {
          const p = add(origin, add(scale(u, x), scale(v, y)));
          if (!buildable(p)) continue;
          const d = distToOtherRoads(p, null);
          if (d > farD) {
            farD = d;
            far = p;
          }
        }
      }
      if (!far) break;
      let near: Vec | null = null;
      let nearD = Infinity;
      for (const cl of roads) {
        const hit = nearestOnPolyline(far, cl);
        if (hit && hit.d < nearD) {
          nearD = hit.d;
          near = hit.p;
        }
      }
      if (!near) break;
      const branch = walkOpen(near, norm(sub(far, near)), nearD + 24);
      if (polylineLength(branch) > 55) pushRoad(branch);
      else break;
    }
  }

  type Bulb = { center: Vec; radius: number };
  const bulbs: Bulb[] = [];

  const capFreeEnd = (cl: Vec[], end: 0 | 1) => {
    if (cl.length < 2) return;
    const tip = end === 0 ? cl[0]! : cl[cl.length - 1]!;
    const prev = end === 0 ? cl[1]! : cl[cl.length - 2]!;
    const towardTip = norm(sub(tip, prev));
    const radius = bulbR;
    let center = tip;
    let ok = false;
    for (const back of [bulbR * 0.2, bulbR * 0.55, bulbR * 0.9]) {
      center = add(
        tip,
        scale(towardTip, -Math.min(back, polylineLength(cl) * 0.4)),
      );
      if (!buildable(center) || !inParent(center)) continue;
      let outside = 0;
      const samples = 16;
      for (let k = 0; k < samples; k++) {
        const ang = (k / samples) * Math.PI * 2;
        const p = {
          x: center.x + Math.cos(ang) * radius,
          y: center.y + Math.sin(ang) * radius,
        };
        if (!buildable(p) || !inParent(p)) outside++;
      }
      if (outside <= 7) {
        ok = true;
        break;
      }
    }
    if (!ok) return;
    // A bad tip used to drop the turnaround on the other end of the street
    // and draw a line back across the tract.
    if (len(sub(center, tip)) > 40) return;
    if (end === 0) cl[0] = center;
    else cl[cl.length - 1] = center;
    bulbs.push({ center, radius });
  };

  // Trim short spurs; cap long free ends as cul-de-sacs.
  for (let pass = 0; pass < 2; pass++) {
    for (const cl of roads) {
      for (const end of [0, 1] as const) {
        if (cl.length < 3) continue;
        if (endpointJoined(cl[end]!, cl)) continue;
        // Walk inward until the street meets something.
        let idx = end === 0 ? 0 : cl.length - 1;
        const step = end === 0 ? 1 : -1;
        let tail = 0;
        let joinAt = idx;
        while (idx >= 0 && idx < cl.length) {
          if (endpointJoined(cl[idx]!, cl) && idx !== (end === 0 ? 0 : cl.length - 1)) {
            joinAt = idx;
            break;
          }
          const nxt = idx + step;
          if (nxt < 0 || nxt >= cl.length) break;
          tail += len(sub(cl[idx]!, cl[nxt]!));
          idx = nxt;
          joinAt = idx;
        }
        const longEnough = tail >= Math.max(52, frontageM * 1.5);
        if (!longEnough && pass === 0) {
          if (end === 0) {
            cl.splice(0, Math.max(0, joinAt));
          } else {
            cl.splice(joinAt + 1);
          }
        } else if (longEnough && pass === 1 && !endpointJoined(cl[end]!, cl)) {
          const tip = cl[end]!;
          const prev = cl[end === 0 ? 1 : cl.length - 2]!;
          const dir = norm(sub(tip, prev));
          let reservedAhead = false;
          for (const d of [8, 16, 28]) {
            const p = add(tip, scale(dir, d));
            if (!inParent(p)) break;
            if (!buildable(p)) reservedAhead = true;
          }
          // A free end at the property line stays a through-street stop.
          // A free end at steep ground or drainage becomes a cul-de-sac.
          if (reservedAhead && reservationLL.length === 0) capFreeEnd(cl, end);
        }
      }
    }
  }

  // Drop streets that trimming emptied, and duplicate centerlines.
  const kept: Vec[][] = [];
  for (const cl of roads) {
    if (cl.length < 2 || polylineLength(cl) < 24) continue;
    const a = cl[0]!;
    const b = cl[cl.length - 1]!;
    const dup = kept.some((r) => {
      const ra = r[0]!;
      const rb = r[r.length - 1]!;
      return (
        (len(sub(ra, a)) < 8 && len(sub(rb, b)) < 8) ||
        (len(sub(ra, b)) < 8 && len(sub(rb, a)) < 8)
      );
    });
    if (!dup) kept.push(cl);
  }
  roads.length = 0;
  roads.push(...kept);

  // A second pass of bulbs in case trimming created a new free end.
  for (const cl of roads) {
    if (cl.length < 2) continue;
    const reservedAheadOf = (tip: Vec, prev: Vec) => {
      const dir = norm(sub(tip, prev));
      for (const d of [8, 16, 28]) {
        const p = add(tip, scale(dir, d));
        if (!inParent(p)) return false;
        if (!buildable(p)) return true;
      }
      return false;
    };
    if (
      !endpointJoined(cl[0]!, cl) &&
      polylineLength(cl) >= Math.max(52, frontageM * 1.5) &&
      reservedAheadOf(cl[0]!, cl[1]!) &&
      reservationLL.length === 0
    ) {
      const already = bulbs.some((b) => len(sub(b.center, cl[0]!)) < 8);
      if (!already) capFreeEnd(cl, 0);
    }
    const last = cl[cl.length - 1]!;
    if (
      !endpointJoined(last, cl) &&
      polylineLength(cl) >= Math.max(52, frontageM * 1.5) &&
      reservedAheadOf(last, cl[cl.length - 2]!) &&
      reservationLL.length === 0
    ) {
      const already = bulbs.some((b) => len(sub(b.center, last)) < 8);
      if (!already) capFreeEnd(cl, 1);
    }
  }

  // Seat each bulb where a ring of lots fits, then stop the street in that circle.
  if (reservationLL.length) {
    bulbs.length = 0;
    const ringRoom = (center: Vec): number => {
      let outside = 0;
      let room = 0;
      let far = 0;
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        const rim = {
          x: center.x + Math.cos(ang) * bulbR,
          y: center.y + Math.sin(ang) * bulbR,
        };
        const lot = {
          x: center.x + Math.cos(ang) * (bulbR + 36),
          y: center.y + Math.sin(ang) * (bulbR + 36),
        };
        const deep = {
          x: center.x + Math.cos(ang) * (bulbR + 54),
          y: center.y + Math.sin(ang) * (bulbR + 54),
        };
        if (!buildable(rim) || !inParent(rim)) outside++;
        if (
          buildable(lot) &&
          inParent(lot) &&
          distToOtherRoads(lot, null) > halfRow + 4
        ) {
          room++;
        }
        if (
          buildable(deep) &&
          inParent(deep) &&
          distToOtherRoads(deep, null) > halfRow + 4
        ) {
          far++;
        }
      }
      return outside <= 4 && room >= 6 ? room + far * 0.5 : 0;
    };
    const trimEnd = (cl: Vec[], end: 0 | 1, back: number, center: Vec) => {
      const total = polylineLength(cl);
      if (end === 1) {
        const keep = Math.max(20, total - back);
        const pts: Vec[] = [cl[0]!];
        let acc = 0;
        for (let i = 1; i < cl.length; i++) {
          const seg = len(sub(cl[i]!, cl[i - 1]!));
          if (acc + seg >= keep) {
            const t = seg < 1e-6 ? 0 : (keep - acc) / seg;
            pts.push(lerp(cl[i - 1]!, cl[i]!, Math.max(0, Math.min(1, t))));
            break;
          }
          acc += seg;
          pts.push(cl[i]!);
        }
        pts.push(center);
        cl.length = 0;
        cl.push(...pts);
        return;
      }
      const drop = Math.min(Math.max(0, total - 20), back);
      const pts: Vec[] = [];
      let acc = 0;
      let started = false;
      for (let i = 1; i < cl.length; i++) {
        const seg = len(sub(cl[i]!, cl[i - 1]!));
        if (!started) {
          if (acc + seg >= drop) {
            const t = seg < 1e-6 ? 1 : (drop - acc) / seg;
            pts.push(lerp(cl[i - 1]!, cl[i]!, Math.max(0, Math.min(1, t))));
            started = true;
          }
          acc += seg;
          if (!started) continue;
        }
        pts.push(cl[i]!);
      }
      if (!pts.length) pts.push(cl[cl.length - 1]!);
      cl.length = 0;
      cl.push(center, ...pts);
    };
    type Seat = { cl: Vec[]; end: 0 | 1; back: number; center: Vec; score: number };
    const freeTip = (tip: Vec, self: Vec[]): boolean =>
      len(sub(tip, entrance)) > 25 && distToOtherRoads(tip, self) >= 12;
    const seats: Seat[] = [];
    for (const cl of roads) {
      if (polylineLength(cl) < 70 || cl.length < 2) continue;
      for (const end of [0, 1] as const) {
        if (streetTree) continue;
        if (endpointJoined(cl[end]!, cl)) continue;
        const total = polylineLength(cl);
        for (const back of [18, 40, 70, 104]) {
          if (back > total - 24) continue;
          const station = end === 1 ? total - back : back;
          const at = pointAlong(cl, station);
          if (!at) continue;
          const nrm = perp(at.along);
          for (const kick of [0, 10]) {
            for (const side of [1, -1] as const) {
              const center = add(at.p, scale(nrm, side * kick));
              const score = ringRoom(center);
              if (score >= 6) seats.push({ cl, end, back, center, score });
            }
          }
        }
      }
    }
    seats.sort((a, b) => b.score - a.score);
    const used: Vec[] = [];
    let made = 0;
    for (const seat of seats) {
      if (made >= (streetTree ? 6 : 3)) break;
      if (used.some((p) => len(sub(p, seat.center)) < 70)) continue;
      if (!roads.includes(seat.cl)) continue;
      trimEnd(seat.cl, seat.end, seat.back, seat.center);
      bulbs.push({ center: seat.center, radius: bulbR });
      used.push(seat.center);
      made += 1;
    }
    if (streetTree) {
      for (const cl of roads) {
        if (bulbs.length >= 6) break;
        for (const end of [0, 1] as const) {
          const at = end === 0 ? cl[0]! : cl[cl.length - 1]!;
          if (cl.length < 2 || !freeTip(at, cl)) continue;
          if (bulbs.some((b) => len(sub(b.center, at)) < 24)) continue;
          const before = bulbs.length;
          capFreeEnd(cl, end);
          const atNow = end === 0 ? cl[0]! : cl[cl.length - 1]!;
          if (bulbs.length === before && inParent(atNow)) {
            bulbs.push({ center: atNow, radius: bulbR });
          }
        }
      }
    }
  }

  // Do not force a bulb onto a street that already connects.
  let realBulbs = bulbs.filter((b) => {
    const onRoad = roads.some((cl) => (nearestOnPolyline(b.center, cl)?.d ?? 99) < 8);
    return onRoad;
  });

  // Land more than one lot deep from every street gets its own street,
  // tied back to the network, so a row is not left floating off the road.
  const servePocket = (): boolean => {
    const step = 22;
    const reach = halfRow + Math.max(32, lotDepthM) + 8;
    type Cell = { x: number; y: number; i: number; j: number };
    const cells: Cell[] = [];
    const index = new Map<string, number>();
    for (let uu = minU; uu <= maxU; uu += step) {
      for (let vv = minV; vv <= maxV; vv += step) {
        const p = add(origin, add(scale(u, uu), scale(v, vv)));
        if (!buildable(p) || !inParent(p)) continue;
        if (distToOtherRoads(p, null) < reach) continue;
        const i = Math.round(uu / step);
        const j = Math.round(vv / step);
        index.set(`${i},${j}`, cells.length);
        cells.push({ x: p.x, y: p.y, i, j });
      }
    }
    const seen = new Set<number>();
    const minArea = reservationLL.length > 0 ? 8000 : 4200;
    const comps: Cell[][] = [];
    for (let s = 0; s < cells.length; s++) {
      if (seen.has(s)) continue;
      const comp: Cell[] = [];
      const q = [s];
      seen.add(s);
      while (q.length) {
        const k = q.pop()!;
        comp.push(cells[k]!);
        const c = cells[k]!;
        for (const [di, dj] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nb = index.get(`${c.i + di},${c.j + dj}`);
          if (nb == null || seen.has(nb)) continue;
          seen.add(nb);
          q.push(nb);
        }
      }
      if (comp.length * step * step < minArea) continue;
      comps.push(comp);
    }
    comps.sort((a, b) => b.length - a.length);
    if (!comps.length) return false;
    if (reservationLL.length > 0) {
      // The steep patch does not cover both tracts. Walk a curve from the
      // streets already drawn into each leftover buildable piece.
      const bowOpen = (pts: Vec[]): Vec[] => {
        if (pts.length < 4 || polylineLength(pts) < 70) return pts;
        const side = perp(norm(sub(pts[pts.length - 1]!, pts[0]!)));
        const mid = pts[Math.floor(pts.length / 2)]!;
        let sign = 1;
        let roomBest = -1;
        for (const s of [1, -1] as const) {
          let room = 0;
          for (const d of [16, 32]) {
            const p = add(mid, scale(side, s * d));
            if (buildable(p) && inParent(p)) room += 1;
          }
          if (room > roomBest) {
            roomBest = room;
            sign = s;
          }
        }
        return pts.map((pt, i) => {
          const t = i / (pts.length - 1);
          const p = add(pt, scale(side, sign * 18 * Math.sin(Math.PI * t)));
          return buildable(p) && inParent(p) ? p : pt;
        });
      };
      for (const piece of comps.slice(0, 4)) {
        let cx = 0;
        let cy = 0;
        for (const c of piece) {
          cx += c.x;
          cy += c.y;
        }
        const centroid = { x: cx / piece.length, y: cy / piece.length };
        let np: Vec | null = null;
        let nd = Infinity;
        for (const cl of roads) {
          const hit = nearestOnPolyline(centroid, cl);
          if (hit && hit.d < nd) {
            nd = hit.d;
            np = hit.p;
          }
        }
        if (!np || nd < 36 || nd > 460) continue;
        const walked = walkOpen(
          np,
          norm(sub(centroid, np)),
          Math.min(460, nd + 90),
        );
        if (polylineLength(walked) < 55) continue;
        const bowed = bowOpen(walked);
        const tip = bowed[bowed.length - 1]!;
        const start = bowed[0]!;
        if (
          distToOtherRoads(start, null) > 18 &&
          distToOtherRoads(tip, null) > 18
        ) {
          continue;
        }
        pushRoad(bowed);
        return true;
      }
      return false;
    }
    const best = comps[0]!;
    let minPu = Infinity;
    let maxPu = -Infinity;
    let minPv = Infinity;
    let maxPv = -Infinity;
    for (const c of best) {
      const d = sub({ x: c.x, y: c.y }, origin);
      const pu = dot(d, u);
      const pv = dot(d, v);
      if (pu < minPu) minPu = pu;
      if (pu > maxPu) maxPu = pu;
      if (pv < minPv) minPv = pv;
      if (pv > maxPv) maxPv = pv;
    }
    const horizontal = maxPu - minPu >= maxPv - minPv;
    const a = horizontal
      ? add(origin, add(scale(u, minPu + 8), scale(v, (minPv + maxPv) / 2)))
      : add(origin, add(scale(u, (minPu + maxPu) / 2), scale(v, minPv + 8)));
    const b = horizontal
      ? add(origin, add(scale(u, maxPu - 8), scale(v, (minPv + maxPv) / 2)))
      : add(origin, add(scale(u, (minPu + maxPu) / 2), scale(v, maxPv - 8)));
    const segs = traceLine(a, b).sort(
      (p, q) => polylineLength(q) - polylineLength(p),
    );
    const seg = segs[0];
    if (!seg || polylineLength(seg) < 40) return false;
    let conn: Vec[] | null = null;
    let connD = Infinity;
    for (const pt of [seg[0]!, seg[seg.length - 1]!, seg[Math.floor(seg.length / 2)]!]) {
      let np: Vec | null = null;
      let nd = Infinity;
      for (const cl of roads) {
        const hit = nearestOnPolyline(pt, cl);
        if (hit && hit.d < nd) {
          nd = hit.d;
          np = hit.p;
        }
      }
      if (!np || nd < 12 || nd > 280 || nd >= connD) continue;
      const link = traceLine(np, pt).sort(
        (p, q) => polylineLength(q) - polylineLength(p),
      )[0];
      if (link && polylineLength(link) > 16) {
        connD = nd;
        conn = link;
      }
    }
    pushRoad(seg);
    if (conn) pushRoad(conn);
    return true;
  };
  const roadsBeforePockets = roads.length;
  let addedPocketM = 0;
  const pocketCap = reservationLL.length > 0 ? 5 : 4;
  for (let pocketN = 0; pocketN < pocketCap; pocketN++) {
    if (streetTree) break;
    const beforeLen = roads.reduce((sum, cl) => sum + polylineLength(cl), 0);
    if (!servePocket()) break;
    addedPocketM +=
      roads.reduce((sum, cl) => sum + polylineLength(cl), 0) - beforeLen;
    if (reservationLL.length > 0 && addedPocketM > 2000) break;
  }
  if (reservationLL.length > 0 && roads.length > roadsBeforePockets) {
    for (let i = roadsBeforePockets; i < roads.length; i++) {
      const cl = roads[i]!;
      if (bulbs.length >= 6) break;
      for (const end of [0, 1] as const) {
        if (cl.length < 2 || endpointJoined(cl[end]!, cl)) continue;
        if (bulbs.length >= 6) break;
        capFreeEnd(cl, end);
      }
    }
    realBulbs = bulbs.filter((b) => {
      const onRoad = roads.some((cl) => (nearestOnPolyline(b.center, cl)?.d ?? 99) < 8);
      return onRoad;
    });
  }

  const stamp = new Map<string, "road" | "lot" | "hold">();
  const cell = 6;
  const keyOf = (p: Vec) => `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`;

  const stampDisk = (center: Vec, radius: number, kind: "road" | "lot" | "hold") => {
    let n = 0;
    for (let x = center.x - radius; x <= center.x + radius; x += cell) {
      for (let y = center.y - radius; y <= center.y + radius; y += cell) {
        const p = { x, y };
        if (len(sub(p, center)) > radius) continue;
        if (!inParent(p)) continue;
        const ll = toLatLng(frame, p);
        if (reservationLL.some((r) => pointInPolygon(ll, r))) continue;
        const k = keyOf(p);
        if (!stamp.has(k)) {
          stamp.set(k, kind);
          n++;
        }
      }
    }
    return n;
  };

  const stampBand = (cl: Vec[], half: number) => {
    let n = 0;
    for (let i = 0; i < cl.length - 1; i++) {
      const a = cl[i]!;
      const b = cl[i + 1]!;
      const segLen = len(sub(b, a));
      const steps = Math.max(1, Math.ceil(segLen / 4));
      const across = norm(perp(sub(b, a)));
      for (let s = 0; s <= steps; s++) {
        const p = lerp(a, b, s / steps);
        const bands = Math.ceil(half / 4);
        for (let k = -bands; k <= bands; k++) {
          const q = add(p, scale(across, k * 4));
          if (Math.abs(k * 4) > half) continue;
          if (!inParent(q)) continue;
          const ll = toLatLng(frame, q);
          if (reservationLL.some((r) => pointInPolygon(ll, r))) continue;
          const id = keyOf(q);
          if (!stamp.has(id)) {
            stamp.set(id, "road");
            n++;
          }
        }
      }
    }
    return n;
  };

  let roadLengthM = 0;
  let bandCells = 0;
  let roadN = 0;
  let culDeSacCount = 0;
  let crossingNoted = false;
  for (const cl of roads) {
    if (cl.length < 2) continue;
    roadN += 1;
    roadLengthM += polylineLength(cl);
    const ll = cl.map((p) => toLatLng(frame, p));
    const capped =
      realBulbs.some((b) => len(sub(b.center, cl[0]!)) < 8) ||
      realBulbs.some((b) => len(sub(b.center, cl[cl.length - 1]!)) < 8);
    features.push(
      lineFeature(ll, {
        kind: "road",
        id: `RD${roadN}`,
        label: capped ? `Proposed street ${roadN}` : `Proposed street ${roadN}`,
        acres: 0,
        honesty: "Assumption",
        altId,
      }),
    );
    const cells = stampBand(cl, halfRow);
    bandCells += cells;
    // One pavement polygon per street, so the road reads as a surface with an edge.
    const inReservation = (p: Vec) => {
      const ll = toLatLng(frame, p);
      return reservationLL.some((r) => pointInPolygon(ll, r));
    };
    const pullIn = (p: Vec, center: Vec): Vec | null => {
      if (inParent(p) && !inReservation(p)) return p;
      for (let t = 1; t <= 5; t++) {
        const q = lerp(p, center, t / 5);
        if (inParent(q) && !inReservation(q)) return q;
      }
      return null;
    };
    let left: Vec[] = [];
    let right: Vec[] = [];
    let piece = 0;
    const flushRoad = () => {
      if (left.length >= 2 && right.length >= 2) {
        const poly = left.concat(right.slice().reverse());
        if (Math.abs(ringArea(poly)) > 20) {
          piece += 1;
          features.push(
            polyFeature(
              poly.map((p) => toLatLng(frame, p)),
              {
                kind: "road",
                id: `ROW${roadN}-${piece}`,
                label: `Proposed ROW ${roadN}`,
                acres: 0,
                honesty: "Assumption",
                altId,
              },
            ),
          );
        }
      } else if (left.length + right.length > 0 && !crossingNoted) {
        crossingNoted = true;
        gaps.push(
          "A street meets a Potential drainage area — that crossing stays unresolved and is not drawn as ordinary pavement.",
        );
      }
      left = [];
      right = [];
    };
    for (let i = 0; i < cl.length; i++) {
      const prev = cl[Math.max(0, i - 1)]!;
      const next = cl[Math.min(cl.length - 1, i + 1)]!;
      const nrm = norm(perp(sub(next, prev)));
      const center = cl[i]!;
      const L = pullIn(add(center, scale(nrm, halfRow)), center);
      const R = pullIn(add(center, scale(nrm, -halfRow)), center);
      if (!L || !R) flushRoad();
      else {
        left.push(L);
        right.push(R);
      }
    }
    flushRoad();
  }

  for (const bulb of realBulbs) {
    const circle: Vec[] = [];
    for (let k = 0; k < 24; k++) {
      const ang = (k / 24) * Math.PI * 2;
      const raw = {
        x: bulb.center.x + Math.cos(ang) * bulb.radius,
        y: bulb.center.y + Math.sin(ang) * bulb.radius,
      };
      let kept = raw;
      if (!inParent(raw) || !buildable(raw)) {
        kept = bulb.center;
        for (let step = 1; step <= 8; step++) {
          const q = lerp(raw, bulb.center, step / 8);
          if (inParent(q) && buildable(q)) {
            kept = q;
            break;
          }
        }
      }
      circle.push(kept);
    }
    const circleLL = circle.map((p) => toLatLng(frame, p));
    const insideCircle = circleLL.filter((p) => pointInAny(rings, p)).length;
    if (!streetTree && insideCircle < 16) continue;
    culDeSacCount += 1;
    const cells = stampDisk(bulb.center, bulb.radius, "road");
    const acres = (cells * cell * cell) / SQ_M_PER_ACRE;
    features.push(
      polyFeature(circleLL, {
        kind: "road",
        id: `CDS${culDeSacCount}`,
        label: "Cul-de-sac",
        acres: Number(acres.toFixed(4)),
        honesty: "Assumption",
        altId,
      }),
    );
  }

  // Band acres live on the first ROW feature. Each cul-de-sac keeps its own acres.
  // Their sum is the right-of-way total (overlapping cells are stamped once).
  const bulbAcres = features
    .filter((f) => f.properties.id.startsWith("CDS"))
    .reduce((s, f) => s + f.properties.acres, 0);
  const bandAcres = (bandCells * cell * cell) / SQ_M_PER_ACRE;
  const roadRowAcres = bandAcres + bulbAcres;
  const firstRow = features.find(
    (f) => f.properties.kind === "road" && f.properties.id.startsWith("ROW"),
  );
  if (firstRow) {
    firstRow.properties.acres = Number(bandAcres.toFixed(4));
    firstRow.properties.label = `Proposed ROW · ${bandAcres.toFixed(2)} ac`;
  }

  features.push(
    lineFeature(
      [toLatLng(frame, frontage.a), toLatLng(frame, frontage.b)],
      {
        kind: "entrance",
        id: "frontage-edge",
        label: "Frontage edge (≠ legal access)",
        acres: 0,
        honesty: entranceHonesty,
        altId,
      },
    ),
  );
  features.push(
    pointFeature(toLatLng(frame, entrance), {
      kind: "entrance",
      id: "entrance-proposed",
      label: "Proposed entrance (not verified)",
      acres: 0,
      honesty: "Assumption",
      altId,
    }),
  );

  // Commercial strip along the entrance edge, before lots.
  let commercialAcres = 0;
  let commercialLotCount = 0;
  const commercialTarget = resolveCommercialAcres(parentAcres, goal, commercial);
  if (commercialTarget > 0.2) {
    const depthM = Math.max(
      20,
      Math.min(
        depthV * 0.35,
        (commercialTarget * SQ_M_PER_ACRE) / Math.max(24, frontage.length),
      ),
    );
    const inset = Math.min(12, frontage.length * 0.04);
    const a = add(frontage.a, scale(u, inset));
    const b = add(frontage.b, scale(u, -inset));
    const strip = [
      add(a, scale(v, 3)),
      add(b, scale(v, 3)),
      add(b, scale(v, depthM)),
      add(a, scale(v, depthM)),
    ];
    const stripLL = strip.map((p) => toLatLng(frame, p));
    if (
      stripLL.every((p) => pointInAny(rings, p)) &&
      !stripLL.some((p) => reservationLL.some((r) => pointInPolygon(p, r)))
    ) {
      const acres = acresOfRing(stripLL);
      if (acres >= 0.25) {
        commercialAcres = acres;
        commercialLotCount = 1;
        features.push(
          polyFeature(stripLL, {
            kind: "commercial_lot",
            id: "C1",
            label: `C1 · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Calculated",
            altId,
          }),
        );
        for (const p of strip) stampDisk(p, 8, "hold");
        reservationLL.push(stripLL);
      }
    }
    if (!commercialLotCount) {
      gaps.push(
        "Commercial frontage strip could not fit fully inside parent — skipped rather than overhang.",
      );
    }
  }

  const maxLots = Math.max(
    8,
    Math.floor(
      parentAcres / Math.max(0.35, Math.min(lotGoals.minAcres, targetAcres) * 0.62),
    ),
  );

  const resLots: { ring: LatLng[]; acres: number; fromFill?: boolean }[] = [];

  const sampleInside = (corners: Vec[]): Vec[] => {
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const out: Vec[] = [];
    for (let x = minX; x <= maxX; x += cell) {
      for (let y = minY; y <= maxY; y += cell) {
        const p = { x, y };
        if (pointInPolyLocal(p, corners)) out.push(p);
      }
    }
    out.push(centroid(corners));
    return out;
  };

  // Road cells are a lookup, not a scan of every centerline, so large tracts stay fast.
  const roadCell = 4;
  const roadCells = new Set<string>();
  const roadKey = (p: Vec) =>
    `${Math.floor(p.x / roadCell)},${Math.floor(p.y / roadCell)}`;
  const paintRoad = (center: Vec, radius: number) => {
    const r = Math.max(1, radius - 1.5);
    for (let x = center.x - r; x <= center.x + r; x += roadCell) {
      for (let y = center.y - r; y <= center.y + r; y += roadCell) {
        const p = { x, y };
        if (len(sub(p, center)) <= r) roadCells.add(roadKey(p));
      }
    }
  };
  for (const cl of roads) {
    for (let i = 0; i < cl.length - 1; i++) {
      const a = cl[i]!;
      const b = cl[i + 1]!;
      const steps = Math.max(1, Math.ceil(len(sub(b, a)) / roadCell));
      const across = norm(perp(sub(b, a)));
      for (let s = 0; s <= steps; s++) {
        const p = lerp(a, b, s / steps);
        const bands = Math.ceil((halfRow - 1.5) / roadCell);
        for (let k = -bands; k <= bands; k++) {
          roadCells.add(roadKey(add(p, scale(across, k * roadCell))));
        }
      }
    }
  }
  for (const bulb of realBulbs) paintRoad(bulb.center, bulb.radius);

  const hitsRoad = (p: Vec): boolean => roadCells.has(roadKey(p));

  const lotOk = (corners: Vec[]): boolean => {
    const ll = corners.map((p) => toLatLng(frame, p));
    if (!ll.every((p) => pointInAny(rings, p))) return false;
    if (ll.some((p) => reservationLL.some((r) => pointInPolygon(p, r)))) return false;
    const samples = sampleInside(corners);
    if (samples.length < 3) return false;
    for (const s of samples) {
      if (!inParent(s) || inHole(s)) return false;
      if (hitsRoad(s)) return false;
      const mark = stamp.get(keyOf(s));
      if (mark === "lot" || mark === "hold") return false;
      const sll = toLatLng(frame, s);
      if (reservationLL.some((r) => pointInPolygon(sll, r))) return false;
    }
    return true;
  };

  const acceptLot = (corners: Vec[]) => {
    const ll = corners.map((p) => toLatLng(frame, p));
    const acres = acresOfRing(ll);
    // A sliver under about 0.4 ac is dropped. Bulb lots use the same floor.
    if (acres + 1e-6 < 0.4) return;
    // A real tract keeps a row near one acre. A field can still hold a wider lot.
    if (acres > targetAcres * (streetTree ? 1.35 : 2.6)) return;
    const xs = corners.map((p) => p.x);
    const ys = corners.map((p) => p.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);
    const longSide = Math.max(spanX, spanY);
    const shortSide = Math.max(1, Math.min(spanX, spanY));
    // One tall column along a street is not a lot row.
    if (longSide > 140 && longSide > shortSide * 3.5) return;
    if (resLots.length >= maxLots) return;
    // Stamp the core only, so two lots that meet at a back line do not
    // knock each other out through a shared grid cell.
    for (const s of sampleInside(corners)) {
      let edge = Infinity;
      for (let i = 0; i < corners.length; i++) {
        const d = distPointSeg(s, corners[i]!, corners[(i + 1) % corners.length]!);
        if (d < edge) edge = d;
      }
      if (edge < 6) continue;
      stamp.set(keyOf(s), "lot");
    }
    resLots.push({ ring: ll, acres });
  };

  if (goal !== "commercial") {
    const touchesStreet = (poly: Vec[]): boolean => {
      let bestRoad = Infinity;
      let bestBulb = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i]!;
        const b = poly[(i + 1) % poly.length]!;
        for (let t = 0; t <= 1; t += 0.5) {
          const p = lerp(a, b, t);
          const d = distToOtherRoads(p, null);
          if (d < bestRoad) bestRoad = d;
          for (const bulb of realBulbs) {
            const gap = Math.abs(len(sub(p, bulb.center)) - bulb.radius);
            if (gap < bestBulb) bestBulb = gap;
          }
        }
      }
      // On a real tract a lot has to sit on the pavement, not 16 m back in the field.
      const roadLimit = streetTree ? halfRow + 3.5 : halfRow + 16;
      const bulbLimit = streetTree ? 4 : 8;
      return bestRoad <= roadLimit || bestBulb <= bulbLimit;
    };
    const tryLot = (corners: Vec[]) => {
      if (corners.length < 3 || Math.abs(ringArea(corners)) < 300) return;
      if (!touchesStreet(corners) || !lotOk(corners)) return;
      acceptLot(corners);
    };
    // A bulb lot is narrow at the curb, so a few samples sit on the pavement.
    const tryBulbLot = (corners: Vec[], bulb: { center: Vec; radius: number }) => {
      if (corners.length < 3) return false;
      const acres = Math.abs(ringArea(corners)) / SQ_M_PER_ACRE;
      if (acres < 0.4 || acres > 1.15) return false;
      const samples = sampleInside(corners);
      if (samples.length < 3) return false;
      for (const s of samples) {
        if (!inParent(s) || inHole(s)) return false;
        if (!buildable(s) && len(sub(s, bulb.center)) > bulb.radius + 6) return false;
        const mark = stamp.get(keyOf(s));
        if (mark === "lot" || mark === "hold") return false;
        if (hitsRoad(s) && len(sub(s, bulb.center)) > bulb.radius + 8) return false;
      }
      const nearCurb = corners.some((p) => len(sub(p, bulb.center)) <= bulb.radius + 6);
      if (!nearCurb && !touchesStreet(corners)) return false;
      const before = resLots.length;
      acceptLot(corners);
      return resLots.length > before;
    };

    // A leftover strip that runs the length of a street is cut into fronting
    // lots. A single column is not kept.
    const placeHole = (poly: Vec[]) => {
      if (poly.length < 3) return;
      const xs = poly.map((p) => p.x);
      const ys = poly.map((p) => p.y);
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      const minY = Math.min(...ys);
      const maxY = Math.max(...ys);
      const w = maxX - minX;
      const h = maxY - minY;
      const longSide = Math.max(w, h);
      const shortSide = Math.min(w, h);
      if (streetTree) {
        const acres = Math.abs(ringArea(poly)) / SQ_M_PER_ACRE;
        if (acres <= 1.15 && longSide < 95 && longSide < shortSide * 2.05) {
          tryLot(poly);
          return;
        }
        const vertical = h >= w;
        const span = Math.max(1, vertical ? h : w);
        const start = vertical ? minY : minX;
        const pieces = Math.max(2, Math.round(span / 62));
        const win = span / pieces;
        for (let i = 0; i < pieces && resLots.length < maxLots; i++) {
          const cursor = start + i * win;
          const cut = cursor + win;
          const rect = vertical
            ? [
                { x: minX - 2, y: cursor },
                { x: maxX + 2, y: cursor },
                { x: maxX + 2, y: cut },
                { x: minX - 2, y: cut },
              ]
            : [
                { x: cursor, y: minY - 2 },
                { x: cut, y: minY - 2 },
                { x: cut, y: maxY + 2 },
                { x: cursor, y: maxY + 2 },
              ];
          const piece = clipToConvex(poly, rect);
          if (piece.length >= 3) tryLot(piece);
        }
        return;
      }
      if (longSide < 120 || longSide < shortSide * 2.8) {
        tryLot(poly);
        return;
      }
      const vertical = h >= w;
      const start = vertical ? minY : minX;
      const end = vertical ? maxY : maxX;
      const depth = Math.max(1, vertical ? w : h);
      let cursor = start;
      let guard = 0;
      while (cursor < end - 8 && resLots.length < maxLots && guard++ < 40) {
        let cut = Math.min(end, cursor + Math.max(frontageM, 40));
        let piece: Vec[] = [];
        let acres = 0;
        while (cut <= end + 0.1) {
          const rect = vertical
            ? [
                { x: minX - 4, y: cursor },
                { x: maxX + 4, y: cursor },
                { x: maxX + 4, y: cut },
                { x: minX - 4, y: cut },
              ]
            : [
                { x: cursor, y: minY - 4 },
                { x: cut, y: minY - 4 },
                { x: cut, y: maxY + 4 },
                { x: cursor, y: maxY + 4 },
              ];
          piece = clipToConvex(poly, rect);
          acres = piece.length >= 3 ? Math.abs(ringArea(piece)) / SQ_M_PER_ACRE : 0;
          const span = cut - cursor;
          if (acres >= 0.4 && span <= Math.max(depth * 4.8, 96)) break;
          if (cut >= end - 0.5) break;
          cut = Math.min(end, cut + 14);
        }
        const span = cut - cursor;
        if (
          piece.length >= 3 &&
          acres >= 0.4 &&
          span / depth <= 4.8 &&
          touchesStreet(piece)
        ) {
          const cleared = piece.map((p) => {
            let q = p;
            for (const cl of roads) {
              const hit = nearestOnPolyline(q, cl);
              if (!hit || hit.d >= halfRow + 1.6) continue;
              const away = sub(q, hit.p);
              const dir = len(away) < 0.2 ? perp(sub(cl[1] ?? q, cl[0] ?? q)) : norm(away);
              const pushed = add(hit.p, scale(dir, halfRow + 2));
              if (inParent(pushed)) q = pushed;
            }
            return q;
          });
          tryLot(cleared);
        }
        cursor = cut + 0.6;
      }
    };

    // On a real tract, several lots sit around each bulb before the street row.
    // Each one is narrow at the curb and only as deep as the buildable ground.
    if (streetTree) {
      const angDiff = (a: number, b: number) => {
        let d = a - b;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return Math.abs(d);
      };
      const rays = 48;
      const rayStep = (Math.PI * 2) / rays;
      for (const bulb of realBulbs) {
        let stem = Math.atan2(v.y, v.x);
        let bestStem = Infinity;
        for (const cl of roads) {
          const total = polylineLength(cl);
          for (let d = 0; d <= total; d += 8) {
            const at = pointAlong(cl, d);
            if (!at) continue;
            const dist = len(sub(at.p, bulb.center));
            if (dist > bulb.radius + 1 && dist < bulb.radius + 24 && dist < bestStem) {
              bestStem = dist;
              stem = Math.atan2(at.p.y - bulb.center.y, at.p.x - bulb.center.x);
            }
          }
        }
        const reach: number[] = [];
        for (let k = 0; k < rays; k++) {
          const ang = -Math.PI + (k + 0.5) * rayStep;
          if (angDiff(ang, stem) < 0.42) {
            reach.push(0);
            continue;
          }
          const dir = { x: Math.cos(ang), y: Math.sin(ang) };
          let r = bulb.radius + 8;
          while (r < bulb.radius + 110) {
            const p = add(bulb.center, scale(dir, r));
            if (!inParent(p) || !buildable(p) || inHole(p)) break;
            if (hitsRoad(p) && r > bulb.radius + 10) break;
            r += 4;
          }
          reach.push(r - bulb.radius);
        }
        const groups: number[][] = [];
        let group: number[] = [];
        for (let k = 0; k < rays; k++) {
          if (reach[k]! >= 48) group.push(k);
          else if (group.length) {
            groups.push(group);
            group = [];
          }
        }
        if (group.length) groups.push(group);
        if (
          groups.length >= 2 &&
          groups[0]![0] === 0 &&
          groups[groups.length - 1]![groups[groups.length - 1]!.length - 1] === rays - 1
        ) {
          const tail = groups.pop()!;
          groups[0] = [...tail, ...groups[0]!.map((k) => k + rays)];
        }
        const inner = bulb.radius + 2.4;
        const reachAt = (k: number) => reach[((k % rays) + rays) % rays]!;
        const offRoad = (wedge: Vec[]) => {
          const pts: Vec[] = [];
          for (let i = 0; i < wedge.length; i++) {
            const a = wedge[i]!;
            const b = wedge[(i + 1) % wedge.length]!;
            const n = Math.max(1, Math.ceil(len(sub(b, a)) / 8));
            for (let k = 0; k < n; k++) pts.push(lerp(a, b, k / n));
          }
          const xs = wedge.map((p) => p.x);
          const ys = wedge.map((p) => p.y);
          for (let x = Math.min(...xs); x <= Math.max(...xs); x += 8) {
            for (let y = Math.min(...ys); y <= Math.max(...ys); y += 8) {
              const p = { x, y };
              if (pointInPolyLocal(p, wedge)) pts.push(p);
            }
          }
          if (pts.length < 3) return false;
          for (const s of pts) {
            if (!inParent(s) || inHole(s)) return false;
            const fromBulb = len(sub(s, bulb.center));
            if (fromBulb < bulb.radius - 0.4) return false;
            if (!buildable(s) && fromBulb > bulb.radius + 6) return false;
            if (distToOtherRoads(s, null) < halfRow + 0.4) return false;
          }
          return true;
        };
        for (const ids of groups) {
          let cursor = 0;
          while (cursor < ids.length) {
            let best: Vec[] | null = null;
            let bestEnd = cursor;
            for (let end = cursor; end < ids.length; end++) {
              const slice = ids.slice(cursor, end + 1);
              const minR = Math.min(...slice.map(reachAt));
              const ang0 = -Math.PI + (slice[0]! + 0.08) * rayStep;
              const ang1 = -Math.PI + (slice[slice.length - 1]! + 0.92) * rayStep;
              const theta = ang1 - ang0;
              if (theta < 0.4) continue;
              if (theta > 0.9) break;
              const full = Math.min(104, minR - 3);
              const build = (aA: number, aB: number, depth: number): Vec[] => {
                const outerR = bulb.radius + depth;
                const wedge: Vec[] = [];
                for (let t = 0; t <= 5; t++) {
                  const ang = aA + (aB - aA) * (t / 5);
                  wedge.push({
                    x: bulb.center.x + Math.cos(ang) * inner,
                    y: bulb.center.y + Math.sin(ang) * inner,
                  });
                }
                for (let t = 5; t >= 0; t--) {
                  const ang = aA + (aB - aA) * (t / 5);
                  wedge.push({
                    x: bulb.center.x + Math.cos(ang) * outerR,
                    y: bulb.center.y + Math.sin(ang) * outerR,
                  });
                }
                return wedge;
              };
              let fitted = false;
              for (let inset = 0; inset < theta * 0.34; inset += 0.05) {
                const aA = ang0 + inset;
                const aB = ang1 - inset;
                const th = aB - aA;
                if (th < 0.4) break;
                const areaAt = (depth: number) =>
                  (0.5 *
                    ((bulb.radius + depth) * (bulb.radius + depth) - inner * inner) *
                    th) /
                  SQ_M_PER_ACRE;
                if (areaAt(full) < 0.42) break;
                let depth0 = full;
                while (depth0 > 34 && areaAt(depth0) > 0.72) depth0 -= 8;
                for (let depth = depth0; depth >= 30; depth -= 8) {
                  if (areaAt(depth) < 0.42) break;
                  const wedge = build(aA, aB, depth);
                  if (!offRoad(wedge)) continue;
                  best = wedge;
                  bestEnd = end;
                  fitted = true;
                  break;
                }
                if (fitted) break;
              }
              if (fitted) break;
            }
            if (!best || !tryBulbLot(best, bulb)) {
              cursor += 1;
              continue;
            }
            cursor = bestEnd + 1;
          }
        }
      }
    }

    // A ring around each bulb: narrow at the curb, wider at the back.
    for (const bulb of realBulbs) {
      let stem = Math.atan2(v.y, v.x);
      let bestStem = Infinity;
      for (const cl of roads) {
        const total = polylineLength(cl);
        for (let d = 0; d <= total; d += 8) {
          const at = pointAlong(cl, d);
          if (!at) continue;
          const dist = len(sub(at.p, bulb.center));
          if (dist > bulb.radius + 1 && dist < bulb.radius + 24 && dist < bestStem) {
            bestStem = dist;
            stem = Math.atan2(at.p.y - bulb.center.y, at.p.x - bulb.center.x);
          }
        }
      }
      const gap = 0.32;
      const sweep = Math.PI * 2 - gap;
      const count = 8;
      const inner = bulb.radius + 2.2;
      for (let i = 0; i < count; i++) {
        if (resLots.length >= maxLots) break;
        const a0 = stem + gap / 2 + (sweep * i) / count;
        const a1 = stem + gap / 2 + (sweep * (i + 1)) / count;
        const bis = (a0 + a1) / 2;
        const dir = { x: Math.cos(bis), y: Math.sin(bis) };
        let outer = inner + 18;
        while (outer < inner + 46) {
          const p = add(bulb.center, scale(dir, outer + 3));
          if (!inParent(p) || !buildable(p)) break;
          let blocking = false;
          for (const cl of roads) {
            const hit = nearestOnPolyline(p, cl);
            if (
              hit &&
              hit.d < halfRow + 1 &&
              len(sub(hit.p, bulb.center)) > bulb.radius + 6
            ) {
              blocking = true;
              break;
            }
          }
          if (blocking) break;
          outer += 3;
        }
        if (outer < inner + 16) continue;
        const wedge: Vec[] = [];
        for (const t of [0, 0.5, 1]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * inner,
            y: bulb.center.y + Math.sin(ang) * inner,
          });
        }
        for (const t of [1, 0.5, 0]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * outer,
            y: bulb.center.y + Math.sin(ang) * outer,
          });
        }
        let pie = wedge;
        if (!wedge.every((p) => inParent(p) && buildable(p))) {
          let best: Vec[] | null = null;
          let bestA = 0;
          for (const loop of boundaryLoops) {
            const clipped = clipToConvex(loop, wedge);
            const area = Math.abs(ringArea(clipped));
            if (clipped.length >= 3 && area > bestA) {
              best = clipped;
              bestA = area;
            }
          }
          if (!best || bestA < 220) continue;
          pie = best;
        }
        const ll = pie.map((p) => toLatLng(frame, p));
        if (!ll.every((p) => pointInAny(rings, p))) continue;
        if (ll.some((p) => reservationLL.some((r) => pointInPolygon(p, r)))) continue;
        const samples = sampleInside(pie);
        if (samples.length < 3) continue;
        let bad = false;
        for (const s of samples) {
          if (!inParent(s)) {
            bad = true;
            break;
          }
          const mark = stamp.get(keyOf(s));
          if (mark === "lot" || mark === "hold") {
            bad = true;
            break;
          }
          const sll = toLatLng(frame, s);
          if (reservationLL.some((r) => pointInPolygon(sll, r))) {
            bad = true;
            break;
          }
          if (hitsRoad(s) && len(sub(s, bulb.center)) > bulb.radius + 8) {
            bad = true;
            break;
          }
        }
        if (bad || !touchesStreet(pie)) continue;
        acceptLot(pie);
      }
      const around = resLots.filter((lot) => {
        const c = centroid(lot.ring.map((p) => toLocal(frame, p)));
        return len(sub(c, bulb.center)) < bulb.radius + 52;
      }).length;
      if (around >= 6) continue;
      const gap2 = 0.24;
      const sweep2 = Math.PI * 2 - gap2;
      const count2 = 8;
      for (let i = 0; i < count2; i++) {
        if (resLots.length >= maxLots) break;
        const a0 = stem + gap2 / 2 + (sweep2 * i) / count2;
        const a1 = stem + gap2 / 2 + (sweep2 * (i + 1)) / count2;
        const bis = (a0 + a1) / 2;
        const dir = { x: Math.cos(bis), y: Math.sin(bis) };
        let outer = inner + 16;
        while (outer < inner + 40) {
          const p = add(bulb.center, scale(dir, outer + 3));
          if (!inParent(p) || !buildable(p)) break;
          let blocking = false;
          for (const cl of roads) {
            const hit = nearestOnPolyline(p, cl);
            if (
              hit &&
              hit.d < halfRow + 1 &&
              len(sub(hit.p, bulb.center)) > bulb.radius + 6
            ) {
              blocking = true;
              break;
            }
          }
          if (blocking) break;
          outer += 4;
        }
        if (outer < inner + 22) continue;
        const wedge: Vec[] = [];
        for (const t of [0, 0.5, 1]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * inner,
            y: bulb.center.y + Math.sin(ang) * inner,
          });
        }
        for (const t of [1, 0.5, 0]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * outer,
            y: bulb.center.y + Math.sin(ang) * outer,
          });
        }
        let pie = wedge;
        if (!wedge.every((p) => inParent(p) && buildable(p))) {
          let best: Vec[] | null = null;
          let bestA = 0;
          for (const loop of boundaryLoops) {
            const clipped = clipToConvex(loop, wedge);
            const area = Math.abs(ringArea(clipped));
            if (clipped.length >= 3 && area > bestA) {
              best = clipped;
              bestA = area;
            }
          }
          if (!best || bestA < 220) continue;
          pie = best;
        }
        const ll = pie.map((p) => toLatLng(frame, p));
        if (!ll.every((p) => pointInAny(rings, p))) continue;
        if (ll.some((p) => reservationLL.some((r) => pointInPolygon(p, r)))) continue;
        const samples = sampleInside(pie);
        if (samples.length < 3) continue;
        let bad = false;
        for (const s of samples) {
          if (!inParent(s)) {
            bad = true;
            break;
          }
          const mark = stamp.get(keyOf(s));
          if (mark === "lot" || mark === "hold") {
            bad = true;
            break;
          }
          const sll = toLatLng(frame, s);
          if (reservationLL.some((r) => pointInPolygon(sll, r))) {
            bad = true;
            break;
          }
          if (hitsRoad(s) && len(sub(s, bulb.center)) > bulb.radius + 8) {
            bad = true;
            break;
          }
        }
        if (bad || !touchesStreet(pie)) continue;
        acceptLot(pie);
      }
      const angDiff = (a: number, b: number) => {
        let d = a - b;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        return Math.abs(d);
      };
      const sectorTaken = (ang: number) =>
        resLots.some((lot) => {
          const c = centroid(lot.ring.map((p) => toLocal(frame, p)));
          const d = len(sub(c, bulb.center));
          if (d < bulb.radius * 0.35 || d > bulb.radius + 46) return false;
          const a = Math.atan2(c.y - bulb.center.y, c.x - bulb.center.x);
          return angDiff(a, ang) < 0.4;
        });
      for (let k = 0; k < 12; k++) {
        if (resLots.length >= maxLots) break;
        const ang = stem + (k / 12) * Math.PI * 2;
        if (sectorTaken(ang)) continue;
        const half = 0.46;
        for (let outer = inner + 56; outer >= inner + 18; outer -= 6) {
          const a0 = ang - half;
          const a1 = ang + half;
          const wedge: Vec[] = [];
          for (const t of [0, 0.5, 1]) {
            const a = a0 + (a1 - a0) * t;
            wedge.push({
              x: bulb.center.x + Math.cos(a) * inner,
              y: bulb.center.y + Math.sin(a) * inner,
            });
          }
          for (const t of [1, 0.5, 0]) {
            const a = a0 + (a1 - a0) * t;
            wedge.push({
              x: bulb.center.x + Math.cos(a) * outer,
              y: bulb.center.y + Math.sin(a) * outer,
            });
          }
          let pie = wedge;
          if (!wedge.every((p) => inParent(p) && buildable(p))) {
            let best: Vec[] | null = null;
            let bestA = 0;
            for (const loop of boundaryLoops) {
              const clipped = clipToConvex(loop, wedge);
              const area = Math.abs(ringArea(clipped));
              if (clipped.length >= 3 && area > bestA) {
                best = clipped;
                bestA = area;
              }
            }
            if (!best || bestA < 1620) continue;
            pie = best;
          }
          const before = resLots.length;
          tryLot(pie);
          if (resLots.length > before) break;
        }
      }
    }

    const placeRibbons = () => {
      for (const cl of roads) {
        const total = polylineLength(cl);
        if (total < 18) continue;
        for (const side of [1, -1] as const) {
          let cursor = 3;
          let guard = 0;
          const bulbClear = (b: { radius: number }) => b.radius * 0.15 + 6;
          while (cursor < total - 6 && resLots.length < maxLots && guard++ < 240) {
            const clearAt = (s: number) => {
              const at = pointAlong(cl, Math.max(0, Math.min(total - 0.5, s)));
              if (!at) return false;
              const nrm = scale(perp(at.along), side);
              const inner = add(at.p, scale(nrm, halfRow + 2.4));
              const outer = add(at.p, scale(nrm, halfRow + (streetTree ? 12 : 22)));
              if (!buildable(inner) || !inParent(inner) || inHole(inner)) return false;
              if (!buildable(outer) || !inParent(outer) || inHole(outer)) return false;
              if (distToOtherRoads(inner, cl) < halfRow + 1.5) return false;
              if (
                realBulbs.some(
                  (b) => len(sub(inner, b.center)) < b.radius + bulbClear(b),
                )
              ) {
                return false;
              }
              return true;
            };
            if (!clearAt(cursor + 2)) {
              cursor += 7;
              continue;
            }
            let probeDepth = 28;
            if (streetTree) {
              const at = pointAlong(cl, Math.min(total - 2, cursor + 6));
              if (at) {
                const nrm = norm(scale(perp(at.along), side));
                while (probeDepth < 72) {
                  const p = add(at.p, scale(nrm, halfRow + 1.7 + probeDepth));
                  const blocked =
                    !buildable(p) ||
                    !inParent(p) ||
                    inHole(p) ||
                    distToOtherRoads(p, cl) < halfRow + 3.5 ||
                    realBulbs.some((bb) => len(sub(p, bb.center)) < bb.radius + 3);
                  if (blocked) break;
                  probeDepth += 4;
                }
              }
            }
            const rowFront = streetTree
              ? Math.min(88, Math.max(42, (SQ_M_PER_ACRE * 0.92) / Math.max(probeDepth, 28)))
              : frontageM;
            let end = Math.min(total - 2, cursor + rowFront);
            while (end > cursor + rowFront * 0.45 && !clearAt(end - 1)) end -= 4;
            if (end < cursor + rowFront * 0.45) {
              cursor += 8;
              continue;
            }
            const a = pointAlong(cl, cursor);
            const bpt = pointAlong(cl, end);
            if (!a || !bpt) break;
            const n0 = norm(scale(perp(a.along), side));
            const n1 = norm(scale(perp(bpt.along), side));
            const innerOff = halfRow + 1.7;
            let depth = 16;
            const mid = lerp(a.p, bpt.p, 0.5);
            const nmid = norm(add(n0, n1));
            // One lot deep, so the opposite row can front the next street.
            const cap = streetTree ? 72 : Math.max(34, lotDepthM * 0.98);
            while (depth < cap) {
              const edge = innerOff + depth;
              const probes = [
                add(mid, scale(nmid, edge)),
                add(a.p, scale(n0, edge)),
                add(bpt.p, scale(n1, edge)),
              ];
              const blocked = probes.some(
                (p) =>
                  !buildable(p) ||
                  !inParent(p) ||
                  inHole(p) ||
                  distToOtherRoads(p, cl) < halfRow + 3.5 ||
                  realBulbs.some((bb) => len(sub(p, bb.center)) < bb.radius + 3),
              );
              if (blocked) break;
              depth += 4;
            }
            if (depth < 16) {
              cursor = end + 4;
              continue;
            }
            const quadAt = (edge: number): Vec[] => [
              add(a.p, scale(n0, innerOff)),
              add(bpt.p, scale(n1, innerOff)),
              add(bpt.p, scale(n1, edge)),
              add(a.p, scale(n0, edge)),
            ];
            const usable = (corners: Vec[]) =>
              corners.length >= 3 &&
              Math.abs(ringArea(corners)) / SQ_M_PER_ACRE >= 0.4 &&
              touchesStreet(corners) &&
              lotOk(corners);
            let placed = false;
            const tryDepths = () => {
              for (let edge = innerOff + depth; edge >= innerOff + 14; edge -= 4) {
                const quad = quadAt(edge);
                if (usable(quad)) return quad;
                for (const loop of boundaryLoops) {
                  const clipped = clipToConvex(loop, quad);
                  if (usable(clipped)) return clipped;
                }
              }
              return null;
            };
            let fit = tryDepths();
            if (!fit && !streetTree && end < total - 8) {
              const longer = Math.min(total - 2, cursor + frontageM * 2.4);
              const b2 = pointAlong(cl, longer);
              if (b2 && clearAt(longer - 1)) {
                end = longer;
                const n1b = norm(scale(perp(b2.along), side));
                const quadAtLong = (edge: number): Vec[] => [
                  add(a.p, scale(n0, innerOff)),
                  add(b2.p, scale(n1b, innerOff)),
                  add(b2.p, scale(n1b, edge)),
                  add(a.p, scale(n0, edge)),
                ];
                for (let edge = innerOff + depth; edge >= innerOff + 14; edge -= 6) {
                  const quad = quadAtLong(edge);
                  if (usable(quad)) {
                    fit = quad;
                    break;
                  }
                }
              }
            }
            if (fit) {
              const before = resLots.length;
              tryLot(fit);
              placed = resLots.length > before;
            }
            cursor = placed ? end + 0.4 : end + 8;
          }
        }
      }
    };
    placeRibbons();

    // Ribbons use one depth. On a real tract the buildable ground beside a
    // street is often deeper on one end than the other, so follow that edge
    // and cut it into lots that still front the street.
    if (reservationLL.length > 0) {
      const taken = (p: Vec) => {
        if (!inParent(p) || inHole(p) || !buildable(p) || hitsRoad(p)) return true;
        const ll = toLatLng(frame, p);
        return resLots.some((lot) => pointInPolygon(ll, lot.ring));
      };
      for (const cl of roads) {
        const total = polylineLength(cl);
        if (total < 36) continue;
        for (const side of [1, -1] as const) {
          const stations: { p: Vec; n: Vec; depth: number }[] = [];
          for (let s = 8; s < total - 8; s += 8) {
            const at = pointAlong(cl, s);
            if (!at) continue;
            const nrm = norm(scale(perp(at.along), side));
            const mouth = add(at.p, scale(nrm, halfRow + 3));
            if (
              taken(mouth) ||
              realBulbs.some((b) => len(sub(mouth, b.center)) < b.radius + 6)
            ) {
              stations.push({ p: at.p, n: nrm, depth: 0 });
              continue;
            }
            let depth = 4;
            while (depth < (streetTree ? 68 : 74)) {
              const p = add(at.p, scale(nrm, halfRow + 3 + depth));
              if (taken(p) || distToOtherRoads(p, cl) < halfRow + 3) break;
              depth += 4;
            }
            stations.push({ p: at.p, n: nrm, depth });
          }
          let run: { p: Vec; n: Vec; depth: number }[] = [];
          const flush = () => {
            const depthHint = run.length
              ? Math.min(...run.map((st) => st.depth))
              : 40;
            const wantM = (SQ_M_PER_ACRE * 0.92) / Math.max(depthHint, 28);
            const chunk = streetTree
              ? Math.max(5, Math.min(11, Math.round(wantM / 8)))
              : Math.max(3, Math.round(frontageM / 8));
            for (let i = 0; i + 2 < run.length; i += chunk) {
              const part = run.slice(i, Math.min(run.length, i + chunk + 1));
              if (part.length < 3) continue;
              if (part.some((st) => st.depth < (streetTree ? 14 : 20))) continue;
              const evenDepth = streetTree
                ? Math.min(70, ...part.map((st) => st.depth))
                : 0;
              for (let shrink = 0; shrink <= 20; shrink += 4) {
                const poly: Vec[] = [];
                for (const st of part) {
                  poly.push(add(st.p, scale(st.n, halfRow + 3)));
                }
                for (let k = part.length - 1; k >= 0; k--) {
                  const st = part[k]!;
                  const d = streetTree
                    ? Math.max(18, evenDepth - shrink)
                    : Math.max(16, st.depth - 3 - shrink);
                  poly.push(add(st.p, scale(st.n, halfRow + 3 + d)));
                }
                const xs = poly.map((p) => p.x);
                const ys = poly.map((p) => p.y);
                let bites = false;
                for (let x = Math.min(...xs); x <= Math.max(...xs) && !bites; x += 3) {
                  for (let y = Math.min(...ys); y <= Math.max(...ys); y += 3) {
                    const p = { x, y };
                    if (!pointInPolyLocal(p, poly)) continue;
                    let edge = Infinity;
                    for (let i = 0; i < poly.length; i++) {
                      edge = Math.min(
                        edge,
                        distPointSeg(p, poly[i]!, poly[(i + 1) % poly.length]!),
                      );
                    }
                    if (edge < 4) continue;
                    const ll = toLatLng(frame, p);
                    if (resLots.some((lot) => pointInPolygon(ll, lot.ring))) {
                      bites = true;
                      break;
                    }
                  }
                }
                if (bites) continue;
                const before = resLots.length;
                tryLot(poly);
                if (resLots.length > before) {
                  resLots[resLots.length - 1]!.fromFill = true;
                  break;
                }
              }
            }
            run = [];
          };
          for (const st of stations) {
            const closeEnough =
              run.length === 0 ||
              !streetTree ||
              Math.abs(st.depth - run[run.length - 1]!.depth) < 16;
            if (st.depth >= 20 && closeEnough) run.push(st);
            else flush();
          }
          flush();
        }
      }
    }

    // A bend that leaves buildable ground becomes a lot when that ground
    // touches a street, and open green when it does not. Never a blank hole.
    {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const loop of boundaryLoops) {
        for (const p of loop) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
      }
      const span = Math.max(maxX - minX, maxY - minY, 1);
      const step = Math.max(14, Math.min(32, span / 48));
      const cols = Math.max(1, Math.ceil((maxX - minX) / step));
      const rows = Math.max(1, Math.ceil((maxY - minY) / step));
      const open: boolean[][] = Array.from({ length: rows }, () =>
        Array(cols).fill(false),
      );
      const lotLocal = resLots.map((lot) => lot.ring.map((p) => toLocal(frame, p)));
      const insideLot = (p: Vec) =>
        lotLocal.some((poly) => poly.length >= 3 && pointInPolyLocal(p, poly));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const p = {
            x: minX + (c + 0.5) * step,
            y: maxY - (r + 0.5) * step,
          };
          if (!buildable(p) || !inParent(p)) continue;
          const mark = stamp.get(keyOf(p));
          if (mark === "lot" || mark === "hold" || mark === "road") continue;
          if (hitsRoad(p) || distToOtherRoads(p, null) <= halfRow + 2) continue;
          const half = step / 2;
          const corners = [
            p,
            { x: p.x - half, y: p.y - half },
            { x: p.x + half, y: p.y - half },
            { x: p.x - half, y: p.y + half },
            { x: p.x + half, y: p.y + half },
          ];
          if (corners.some((q) => insideLot(q))) continue;
          open[r]![c] = true;
        }
      }
      const seen = new Set<string>();
      const corner = (col: number, row: number, cx: number, cy: number) => ({
        x: minX + (col + cx) * step,
        y: maxY - (row + cy) * step,
      });
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (!open[r]![c] || seen.has(`${c},${r}`)) continue;
          const comp: { c: number; r: number }[] = [];
          const q = [{ c, r }];
          seen.add(`${c},${r}`);
          while (q.length) {
            const cur = q.pop()!;
            comp.push(cur);
            for (const [dc, dr] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const nc = cur.c + dc;
              const nr = cur.r + dr;
              if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
              if (!open[nr]![nc] || seen.has(`${nc},${nr}`)) continue;
              seen.add(`${nc},${nr}`);
              q.push({ c: nc, r: nr });
            }
          }
          if (comp.length * step * step < 1100) continue;
          const reach = halfRow + Math.min(lotDepthM, 72) + 8;
          const nearMask: boolean[][] = Array.from({ length: rows }, () =>
            Array(cols).fill(false),
          );
          const farMask: boolean[][] = Array.from({ length: rows }, () =>
            Array(cols).fill(false),
          );
          for (const cell of comp) {
            const p = {
              x: minX + (cell.c + 0.5) * step,
              y: maxY - (cell.r + 0.5) * step,
            };
            if (distToOtherRoads(p, null) <= reach) nearMask[cell.r]![cell.c] = true;
            else farMask[cell.r]![cell.c] = true;
          }
          for (const poly of maskToRings(nearMask, cols, rows, corner)) placeHole(poly);
          if (!reservationLL.length || shapedGreen) continue;
          for (const poly of maskToRings(farMask, cols, rows, corner)) {
            const ll = pullRing(poly);
            if (!ll) continue;
            const acres = acresOfRing(ll);
            if (acres < 1.2) continue;
            greenAcres += acres;
            const n = features.filter((f) => f.properties.kind === "green").length + 1;
            features.push(
              polyFeature(ll, {
                kind: "green",
                id: `G${n}`,
                label: `Open ground · ${acres.toFixed(2)} ac`,
                acres: Number(acres.toFixed(4)),
                honesty: "Assumption",
                altId,
              }),
            );
          }
        }
      }
    }
  }

  // One green block when asked — not a grid of leftover squares.
  if (priorities.moreGreen && goal !== "commercial") {
    const side = Math.sqrt(Math.max(0.6, parentAcres * 0.06) * SQ_M_PER_ACRE);
    let best: Vec[] | null = null;
    let bestD = 0;
    const step = Math.max(20, side * 0.45);
    for (let x = minU; x <= maxU; x += step) {
      for (let y = minV; y <= maxV; y += step) {
        const c = add(origin, add(scale(u, x), scale(v, y)));
        const rect = [
          add(c, { x: -side / 2, y: -side / 2 }),
          add(c, { x: side / 2, y: -side / 2 }),
          add(c, { x: side / 2, y: side / 2 }),
          add(c, { x: -side / 2, y: side / 2 }),
        ];
        if (!lotOk(rect)) continue;
        const d = distToOtherRoads(c, null);
        if (d > bestD) {
          bestD = d;
          best = rect;
        }
      }
    }
    if (best) {
      const ll = best.map((p) => toLatLng(frame, p));
      const acres = acresOfRing(ll);
      if (acres >= 0.25) {
        greenAcres += acres;
        const n = features.filter((f) => f.properties.kind === "green").length + 1;
        features.push(
          polyFeature(ll, {
            kind: "green",
            id: `G${n}`,
            label: `Green space · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Assumption",
            altId,
          }),
        );
        for (const s of sampleInside(best)) stamp.set(keyOf(s), "hold");
      }
    }
  }

  if (reservationLL.length) {
    const ringsLocal = reservationLL.map((ll) => ll.map((p) => toLocal(frame, p)));
    const nearestRingPoint = (p: Vec) => {
      let best = p;
      let bestD = Infinity;
      for (const ring of ringsLocal) {
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i]!;
          const b = ring[(i + 1) % ring.length]!;
          const ab = sub(b, a);
          const ab2 = dot(ab, ab);
          let t = ab2 < 1e-6 ? 0 : dot(sub(p, a), ab) / ab2;
          t = Math.max(0, Math.min(1, t));
          const q = add(a, scale(ab, t));
          const d = len(sub(p, q));
          if (d < bestD) {
            bestD = d;
            best = q;
          }
        }
      }
      return { p: best, d: bestD };
    };
    for (const lot of resLots) {
      const poly = lot.ring.map((p) => toLocal(frame, p));
      if (poly.length >= 2) {
        const a = poly[0]!;
        const b = poly[poly.length - 1]!;
        if (len(sub(a, b)) < 0.05) poly.pop();
      }
      const ranked = poly
        .map((p, i) => ({ i, d: nearestRingPoint(p).d }))
        .sort((a, b) => a.d - b.d);
      if (!ranked.length || ranked[0]!.d > 22) continue;
      const move = new Set(ranked.slice(0, 2).map((r) => r.i));
      let changed = false;
      const next = poly.map((p, i) => {
        if (!move.has(i)) return p;
        const hit = nearestRingPoint(p);
        if (hit.d < 3 || hit.d > 22) return p;
        const moved = add(hit.p, scale(norm(sub(p, hit.p)), 3));
        if (!inParent(moved)) return p;
        if (streetTree && distToOtherRoads(moved, null) < halfRow + 1) return p;
        if (streetTree && realBulbs.some((b) => len(sub(moved, b.center)) < b.radius + 1)) return p;
        const ll = toLatLng(frame, moved);
        if (reservationLL.some((r) => pointInPolygon(ll, r))) return p;
        changed = true;
        return moved;
      });
      if (!changed) continue;
      const ll = next.map((p) => toLatLng(frame, p));
      const acres = acresOfRing(ll);
      if (acres < 0.4 || acres > targetAcres * 3.2) continue;
      lot.ring = ll;
      lot.acres = acres;
    }
  }

  // A lot that a later snap pushed onto pavement, or that shrank under
  // about 0.4 ac, is removed. The street stays.
  const overlapsPavement = (ring: LatLng[]): boolean => {
    const poly = ring.map((p) => toLocal(frame, p));
    if (poly.length >= 2 && len(sub(poly[0]!, poly[poly.length - 1]!)) < 0.05) {
      poly.pop();
    }
    if (poly.length < 3) return false;
    const pts: Vec[] = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i]!;
      const b = poly[(i + 1) % poly.length]!;
      const n = Math.max(1, Math.ceil(len(sub(b, a)) / 8));
      for (let k = 0; k < n; k++) pts.push(lerp(a, b, k / n));
    }
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 8) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += 8) {
        const p = { x, y };
        if (pointInPolyLocal(p, poly)) pts.push(p);
      }
    }
    for (const s of pts) {
      if (distToOtherRoads(s, null) < halfRow - 0.6) return true;
      for (const b of realBulbs) {
        if (len(sub(s, b.center)) < b.radius - 1) return true;
      }
    }
    return false;
  };
  const overlapsEarlierLot = (ring: LatLng[], self: number): boolean => {
    const poly = ring.map((p) => toLocal(frame, p));
    if (poly.length < 3) return false;
    const xs = poly.map((p) => p.x);
    const ys = poly.map((p) => p.y);
    for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) {
      for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) {
        const p = { x, y };
        if (!pointInPolyLocal(p, poly)) continue;
        let edge = Infinity;
        for (let k = 0; k < poly.length; k++) {
          edge = Math.min(
            edge,
            distPointSeg(p, poly[k]!, poly[(k + 1) % poly.length]!),
          );
        }
        if (edge < 4) continue;
        const ll = toLatLng(frame, p);
        for (let j = 0; j < self; j++) {
          if (pointInPolygon(ll, resLots[j]!.ring)) return true;
        }
      }
    }
    return false;
  };
  for (let i = resLots.length - 1; i >= 0; i--) {
    const lot = resLots[i]!;
    if (
      lot.acres < 0.4 ||
      overlapsPavement(lot.ring) ||
      (lot.fromFill === true && overlapsEarlierLot(lot.ring, i))
    ) {
      resLots.splice(i, 1);
    }
  }

  // Leftover buildable ground on a ravine becomes open green. A corner
  // that the first pass missed must not stay blank.
  if (reservationLL.length) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const loop of boundaryLoops) {
      for (const p of loop) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
    }
    const span = Math.max(maxX - minX, maxY - minY, 1);
    const step = Math.max(16, Math.min(28, span / 40));
    const cols = Math.max(1, Math.ceil((maxX - minX) / step));
    const rows = Math.max(1, Math.ceil((maxY - minY) / step));
    const lotPolys = resLots.map((lot) => {
      const poly = lot.ring.map((p) => toLocal(frame, p));
      if (poly.length >= 2 && len(sub(poly[0]!, poly[poly.length - 1]!)) < 0.05) {
        poly.pop();
      }
      return poly;
    });
    const greenPolys = features
      .filter((f) => f.properties.kind === "green" && f.geometry.type === "Polygon")
      .map((f) => {
        if (f.geometry.type !== "Polygon") return [];
        return f.geometry.coordinates[0]!.map((c) => toLocal(frame, { lng: c[0]!, lat: c[1]! }));
      });
    const open: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p = { x: minX + (c + 0.5) * step, y: maxY - (r + 0.5) * step };
        if (!buildable(p) || !inParent(p)) continue;
        if (hitsRoad(p) || distToOtherRoads(p, null) <= halfRow + 3) continue;
        if (realBulbs.some((b) => len(sub(p, b.center)) < b.radius + 2)) continue;
        const corners = [
          p,
          { x: p.x - step / 2, y: p.y - step / 2 },
          { x: p.x + step / 2, y: p.y - step / 2 },
          { x: p.x - step / 2, y: p.y + step / 2 },
          { x: p.x + step / 2, y: p.y + step / 2 },
        ];
        if (corners.some((q) => lotPolys.some((poly) => poly.length >= 3 && pointInPolyLocal(q, poly)))) {
          continue;
        }
        if (greenPolys.some((poly) => poly.length >= 3 && pointInPolyLocal(p, poly))) continue;
        open[r]![c] = true;
      }
    }
    const seen = new Set<string>();
    const corner = (col: number, row: number, cx: number, cy: number) => ({
      x: minX + (col + cx) * step,
      y: maxY - (row + cy) * step,
    });
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (!open[r]![c] || seen.has(`${c},${r}`)) continue;
        const comp: { c: number; r: number }[] = [];
        const q = [{ c, r }];
        seen.add(`${c},${r}`);
        while (q.length) {
          const cur = q.pop()!;
          comp.push(cur);
          for (const [dc, dr] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nc = cur.c + dc;
            const nr = cur.r + dr;
            if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
            if (!open[nr]![nc] || seen.has(`${nc},${nr}`)) continue;
            seen.add(`${nc},${nr}`);
            q.push({ c: nc, r: nr });
          }
        }
        if (comp.length * step * step < 1400 || shapedGreen) continue;
        const mask: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
        for (const cell of comp) mask[cell.r]![cell.c] = true;
        for (const poly of maskToRings(mask, cols, rows, corner)) {
          const ll = pullRing(poly);
          if (!ll) continue;
          const acres = acresOfRing(ll);
          if (acres < 1.2) continue;
          greenAcres += acres;
          const n = features.filter((f) => f.properties.kind === "green").length + 1;
          features.push(
            polyFeature(ll, {
              kind: "green",
              id: `G${n}`,
              label: `Open ground · ${acres.toFixed(2)} ac`,
              acres: Number(acres.toFixed(4)),
              honesty: "Assumption",
              altId,
            }),
          );
        }
      }
    }
  }

  // Push each lot's back edge out to the green so a pocket beside the
  // ravine does not stay empty. The street edge stays put.
  // A real-tract row keeps one depth, so this grow stays on the ravine path.
  if (shapedGreen && !streetTree) {
    for (let i = 0; i < resLots.length; i++) {
      const local = resLots[i]!.ring.map((p) => toLocal(frame, p));
      const c = centroid(local);
      let near: { p: Vec } | null = null;
      let nd = Infinity;
      for (const cl of roads) {
        const hit = nearestOnPolyline(c, cl);
        if (hit && hit.d < nd) {
          nd = hit.d;
          near = hit;
        }
      }
      if (!near || nd > halfRow + 48) continue;
      if (realBulbs.some((b) => len(sub(c, b.center)) < b.radius + 36)) continue;
      const away = norm(sub(c, near.p));
      const midAlong = dot(sub(c, near.p), away);
      const grown = local.map((p) => {
        if (dot(sub(p, near.p), away) < midAlong - 1) return p;
        let q = p;
        for (let step = 0; step < 14; step++) {
          const next = add(q, scale(away, 4));
          if (!inParent(next) || !buildable(next)) break;
          if (distToOtherRoads(next, null) < halfRow + 2) break;
          const blocked = resLots.some((other, j) => {
            if (j === i) return false;
            const ol = other.ring.map((pt) => toLocal(frame, pt));
            return ol.length >= 3 && pointInPolyLocal(next, ol);
          });
          if (blocked) break;
          q = next;
        }
        return q;
      });
      if (grown.length < 3) continue;
      const acres = Math.abs(ringArea(grown)) / SQ_M_PER_ACRE;
      if (acres < 0.4 || acres > targetAcres * 2.6) continue;
      const samples = sampleInside(grown);
      let bitesNeighbor = false;
      const gxs = grown.map((p) => p.x);
      const gys = grown.map((p) => p.y);
      for (let x = Math.min(...gxs); x <= Math.max(...gxs) && !bitesNeighbor; x += 4) {
        for (let y = Math.min(...gys); y <= Math.max(...gys); y += 4) {
          const p = { x, y };
          if (!pointInPolyLocal(p, grown)) continue;
          let edge = Infinity;
          for (let k = 0; k < grown.length; k++) {
            edge = Math.min(
              edge,
              distPointSeg(p, grown[k]!, grown[(k + 1) % grown.length]!),
            );
          }
          if (edge < 4) continue;
          const ll = toLatLng(frame, p);
          if (resLots.some((other, j) => j !== i && pointInPolygon(ll, other.ring))) {
            bitesNeighbor = true;
            break;
          }
        }
      }
      const clean =
        !bitesNeighbor &&
        samples.every((s) => {
          if (!inParent(s) || !buildable(s) || hitsRoad(s)) return false;
          return resLots.every((other, j) => {
            if (j === i) return true;
            const ol = other.ring.map((pt) => toLocal(frame, pt));
            return ol.length < 3 || !pointInPolyLocal(s, ol);
          });
        });
      let fronts = false;
      for (const p of grown) {
        if (distToOtherRoads(p, null) <= halfRow + (streetTree ? 4 : 16)) fronts = true;
        for (const b of realBulbs) {
          if (Math.abs(len(sub(p, b.center)) - b.radius) <= (streetTree ? 4 : 8)) fronts = true;
        }
      }
      if (!clean || !fronts) continue;
      resLots[i] = { ring: grown.map((p) => toLatLng(frame, p)), acres };
    }
  }

  // A CAD hole is not a lot and not a road. Keep the street side of any lot
  // that crossed one, as a straight cut, so the hole is not traced as a loop.
  if (holeRings.length) {
    for (let i = resLots.length - 1; i >= 0; i--) {
      let poly = resLots[i]!.ring.map((p) => toLocal(frame, p));
      if (poly.length >= 2 && len(sub(poly[0]!, poly[poly.length - 1]!)) < 0.05) poly.pop();
      let changed = false;
      for (const hole of holeRings) {
        const overlaps =
          pointInPolyLocal(centroid(hole), poly) ||
          hole.some((p) => pointInPolyLocal(p, poly)) ||
          poly.some((p) => pointInPolyLocal(p, hole));
        if (!overlaps) continue;
        let front = poly[0]!;
        let frontD = distToOtherRoads(front, null);
        for (const p of poly) {
          const d = distToOtherRoads(p, null);
          if (d < frontD) {
            frontD = d;
            front = p;
          }
        }
        let edgeA = hole[0]!;
        let edgeB = hole[1] ?? hole[0]!;
        let edgeD = Infinity;
        for (let k = 0; k < hole.length; k++) {
          const a = hole[k]!;
          const b = hole[(k + 1) % hole.length]!;
          const d = distPointSeg(front, a, b);
          if (d < edgeD) {
            edgeD = d;
            edgeA = a;
            edgeB = b;
          }
        }
        let nrm = norm(perp(sub(edgeB, edgeA)));
        if (dot(sub(front, edgeA), nrm) < 0) nrm = scale(nrm, -1);
        const tangent = norm(sub(edgeB, edgeA));
        const origin = add(edgeA, scale(nrm, 1.2));
        const clip = [
          add(origin, scale(tangent, -500)),
          add(origin, scale(tangent, 500)),
          add(add(origin, scale(tangent, 500)), scale(nrm, 500)),
          add(add(origin, scale(tangent, -500)), scale(nrm, 500)),
        ];
        const cut = clipToConvex(poly, clip);
        if (cut.length >= 3) {
          poly = cut;
          changed = true;
        }
      }
      if (!changed) continue;
      const acres = Math.abs(ringArea(poly)) / SQ_M_PER_ACRE;
      if (acres < 0.4) {
        resLots.splice(i, 1);
        continue;
      }
      resLots[i] = { ring: poly.map((p) => toLatLng(frame, p)), acres };
    }
  }

  // A box that sits off the pavement is pulled onto the street edge.
  // A box that still does not front the street or a cul-de-sac is dropped.
  if (streetTree) {
    const frontsPavement = (poly: Vec[]): boolean => {
      let along = 0;
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k]!;
        const b = poly[(k + 1) % poly.length]!;
        const L = len(sub(b, a));
        const n = Math.max(1, Math.ceil(L / 4));
        let close = 0;
        for (let s = 0; s < n; s++) {
          const p = lerp(a, b, (s + 0.5) / n);
          const onRoad = distToOtherRoads(p, null) <= halfRow + 3.5;
          const onBulb = realBulbs.some(
            (bulb) => Math.abs(len(sub(p, bulb.center)) - bulb.radius) <= 4,
          );
          if (onRoad || onBulb) close += 1;
        }
        along += L * (close / n);
      }
      return along >= 12;
    };
    for (let i = resLots.length - 1; i >= 0; i--) {
      let poly = resLots[i]!.ring.map((p) => toLocal(frame, p));
      if (poly.length >= 2 && len(sub(poly[0]!, poly[poly.length - 1]!)) < 0.05) poly.pop();
      if (poly.length < 3) {
        resLots.splice(i, 1);
        continue;
      }
      if (!frontsPavement(poly)) {
        let tip = poly[0]!;
        let tipD = Infinity;
        let aim: Vec | null = null;
        for (const p of poly) {
          for (const cl of roads) {
            const hit = nearestOnPolyline(p, cl);
            if (hit && hit.d < tipD) {
              tipD = hit.d;
              tip = p;
              aim = hit.p;
            }
          }
        }
        const gap = tipD - halfRow;
        if (aim && gap > 3 && gap < 28) {
          const dir = norm(sub(aim, tip));
          const shift = gap - 1.4;
          const moved = poly.map((p) => add(p, scale(dir, shift)));
          const acres = Math.abs(ringArea(moved)) / SQ_M_PER_ACRE;
          const inside =
            acres >= 0.4 &&
            moved.every((p) => inParent(p)) &&
            !overlapsPavement(moved.map((p) => toLatLng(frame, p))) &&
            frontsPavement(moved);
          const llMoved = moved.map((p) => toLatLng(frame, p));
          const bites = resLots.some((other, j) => {
            if (j === i) return false;
            const ol = other.ring.map((pt) => toLocal(frame, pt));
            return moved.some((p) => ol.length >= 3 && pointInPolyLocal(p, ol));
          });
          if (inside && !bites) {
            poly = moved;
            resLots[i] = { ring: llMoved, acres };
          }
        }
      }
      const seated = resLots[i]!.ring.map((p) => toLocal(frame, p));
      if (!frontsPavement(seated)) resLots.splice(i, 1);
    }
  }

  // Deep lots that face one street and reach the next are cut in two, then
  // any curb that is still open gets a lot of the same depth as the row.
  if (streetTree) {
    const curb = halfRow + 2.2;
    const keepOff = halfRow + 1.5;
    const rowDepth = 70;
    const sq = (acres: number) => acres * SQ_M_PER_ACRE;
    const openPt = (p: Vec, self: Vec[] | null) =>
      inParent(p) &&
      !inHole(p) &&
      buildable(p) &&
      distToOtherRoads(p, self) >= keepOff &&
      !realBulbs.some((b) => len(sub(p, b.center)) < b.radius + 1);
    const minRoad = (ring: Vec[], cl: Vec[]) => {
      let best = Infinity;
      for (const p of ring) {
        const hit = nearestOnPolyline(p, cl);
        if (hit && hit.d < best) best = hit.d;
      }
      return best;
    };
    const tangentAt = (cl: Vec[], p: Vec) => {
      let best = Infinity;
      let tan = { x: 1, y: 0 };
      for (let i = 0; i < cl.length - 1; i++) {
        const a = cl[i]!;
        const b = cl[i + 1]!;
        const ab = sub(b, a);
        const L = len(ab);
        if (L < 1) continue;
        const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (L * L)));
        const q = add(a, scale(ab, t));
        const d = len(sub(p, q));
        if (d < best) {
          best = d;
          tan = scale(ab, 1 / L);
        }
      }
      return tan;
    };
    const offPavement = (ring: Vec[]) => {
      if (ring.length < 3) return false;
      const pts: Vec[] = [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!;
        const b = ring[(i + 1) % ring.length]!;
        const n = Math.max(1, Math.ceil(len(sub(b, a)) / 6));
        for (let k = 0; k <= n; k++) pts.push(lerp(a, b, k / n));
      }
      const xs = ring.map((p) => p.x);
      const ys = ring.map((p) => p.y);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 6) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += 6) {
          const p = { x, y };
          if (pointInPolyLocal(p, ring)) pts.push(p);
        }
      }
      for (const s of pts) {
        if (!inParent(s) || inHole(s) || !buildable(s)) return false;
        if (distToOtherRoads(s, null) < halfRow - 0.4) return false;
        if (realBulbs.some((b) => len(sub(s, b.center)) < b.radius - 1)) return false;
      }
      return true;
    };
    const lotPolys = (skip: (typeof resLots)[number] | null) =>
      resLots
        .filter((other) => other !== skip)
        .map((other) => {
          const ol = other.ring.map((pt) => toLocal(frame, pt));
          if (ol.length >= 2 && len(sub(ol[0]!, ol[ol.length - 1]!)) < 0.05) ol.pop();
          return ol;
        })
        .filter((ol) => ol.length >= 3);
    const hitsLots = (ring: Vec[], polys: Vec[][]) => {
      const xs = ring.map((p) => p.x);
      const ys = ring.map((p) => p.y);
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 4) {
        for (let y = Math.min(...ys); y <= Math.max(...ys); y += 4) {
          const p = { x, y };
          if (!pointInPolyLocal(p, ring)) continue;
          let edge = Infinity;
          for (let k = 0; k < ring.length; k++) {
            edge = Math.min(edge, distPointSeg(p, ring[k]!, ring[(k + 1) % ring.length]!));
          }
          if (edge < 4) continue;
          for (const ol of polys) {
            if (pointInPolyLocal(p, ol)) return true;
          }
        }
      }
      return false;
    };
    for (const lot of resLots.slice()) {
      if (lot.acres < 0.75) continue;
      const poly = lot.ring.map((p) => toLocal(frame, p));
      if (poly.length >= 2 && len(sub(poly[0]!, poly[poly.length - 1]!)) < 0.05) poly.pop();
      if (poly.length < 4) continue;
      const ranked = roads
        .map((cl) => ({ cl, d: minRoad(poly, cl) }))
        .sort((a, b) => a.d - b.d);
      const frontRoad = ranked[0];
      const sideRoad = ranked.find((r) => r.cl !== frontRoad?.cl && r.d > halfRow + 4 && r.d < 42);
      if (!frontRoad || !sideRoad || frontRoad.d > halfRow + 4) continue;
      const heart = centroid(poly);
      if (Math.abs(dot(tangentAt(frontRoad.cl, heart), tangentAt(sideRoad.cl, heart))) > 0.78) continue;
      let edge = -1;
      let edgeD = Infinity;
      for (let i = 0; i < poly.length; i++) {
        const mid = lerp(poly[i]!, poly[(i + 1) % poly.length]!, 0.5);
        const hit = nearestOnPolyline(mid, sideRoad.cl);
        if (hit && hit.d < edgeD) {
          edgeD = hit.d;
          edge = i;
        }
      }
      if (edge < 0) continue;
      const i0 = edge;
      const i1 = (edge + 1) % poly.length;
      const d0 = minRoad([poly[i0]!], frontRoad.cl);
      const d1 = minRoad([poly[i1]!], frontRoad.cl);
      if (Math.min(d0, d1) <= halfRow + 6 && Math.max(d0, d1) < halfRow + 12) continue;
      const stationOf = (p: Vec) => {
        let best = Infinity;
        let s = 0;
        let acc = 0;
        for (let i = 0; i < sideRoad.cl.length - 1; i++) {
          const a = sideRoad.cl[i]!;
          const b = sideRoad.cl[i + 1]!;
          const ab = sub(b, a);
          const L = len(ab);
          if (L < 1e-6) continue;
          const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / (L * L)));
          const q = add(a, scale(ab, t));
          const d = len(sub(p, q));
          if (d < best) {
            best = d;
            s = acc + t * L;
          }
          acc += L;
        }
        return s;
      };
      const pointAt = (s: number) => {
        let acc = 0;
        for (let i = 0; i < sideRoad.cl.length - 1; i++) {
          const a = sideRoad.cl[i]!;
          const b = sideRoad.cl[i + 1]!;
          const L = len(sub(b, a));
          if (L < 1e-6) continue;
          if (acc + L >= s || i === sideRoad.cl.length - 2) {
            const t = Math.max(0, Math.min(1, (s - acc) / L));
            return { p: lerp(a, b, t), tan: scale(sub(b, a), 1 / L) };
          }
          acc += L;
        }
        return null;
      };
      const sStart = stationOf(poly[i0]!);
      const sEnd = stationOf(poly[i1]!);
      const lo = Math.min(sStart, sEnd);
      const hi = Math.max(sStart, sEnd);
      if (hi - lo < 16) continue;
      const curbPts: Vec[] = [];
      for (let s = lo; s <= hi + 0.1; s += 8) {
        const at = pointAt(Math.min(s, hi));
        if (!at) continue;
        let nrm = { x: -at.tan.y, y: at.tan.x };
        if (dot(nrm, sub(heart, at.p)) < 0) nrm = scale(nrm, -1);
        const q = add(at.p, scale(nrm, curb));
        if (!openPt(q, sideRoad.cl)) continue;
        const prev = curbPts[curbPts.length - 1];
        if (prev && len(sub(prev, q)) < 3) continue;
        curbPts.push(q);
      }
      if (sStart > sEnd) curbPts.reverse();
      if (curbPts.length < 2) continue;
      const expanded: Vec[] = [...curbPts];
      for (let k = 1; k < poly.length; k++) expanded.push(poly[(i1 + k) % poly.length]!);
      const mid = lerp(curbPts[0]!, curbPts[curbPts.length - 1]!, 0.5);
      const along = norm(sub(curbPts[curbPts.length - 1]!, curbPts[0]!));
      let inward = { x: -along.y, y: along.x };
      if (dot(inward, sub(heart, mid)) < 0) inward = scale(inward, -1);
      const originalArea = Math.abs(ringArea(poly));
      let chosen: { front: Vec[]; back: Vec[] } | null = null;
      let chosenGap = Infinity;
      for (let depth = 16; depth <= 64; depth += 2) {
        const origin = add(mid, scale(inward, depth));
        const big = 500;
        const nearClip = [
          add(origin, add(scale(along, -big), scale(inward, -big))),
          add(origin, add(scale(along, big), scale(inward, -big))),
          add(origin, add(scale(along, big), scale(inward, 1))),
          add(origin, add(scale(along, -big), scale(inward, 1))),
        ];
        const farClip = [
          add(origin, add(scale(along, -big), scale(inward, -1))),
          add(origin, add(scale(along, big), scale(inward, -1))),
          add(origin, add(scale(along, big), scale(inward, big))),
          add(origin, add(scale(along, -big), scale(inward, big))),
        ];
        const front = clipToConvex(expanded, nearClip);
        const back = clipToConvex(poly, farClip);
        if (front.length < 3 || back.length < 3) continue;
        const fa = Math.abs(ringArea(front));
        const ba = Math.abs(ringArea(back));
        if (fa < sq(0.42) || fa > sq(0.72)) continue;
        if (ba < sq(0.42) || ba > originalArea - sq(0.08)) continue;
        if (!offPavement(front) || !offPavement(back)) continue;
        if (hitsLots(front, lotPolys(lot)) || hitsLots(back, lotPolys(lot))) continue;
        if (pointInPolyLocal(centroid(front), back) || pointInPolyLocal(centroid(back), front)) continue;
        const gap = Math.abs(fa - sq(0.52));
        if (gap < chosenGap) {
          chosenGap = gap;
          chosen = { front, back };
        }
      }
      if (!chosen) continue;
      const idx = resLots.indexOf(lot);
      if (idx < 0) continue;
      resLots.splice(
        idx,
        1,
        {
          ring: chosen.front.map((p) => toLatLng(frame, p)),
          acres: Math.abs(ringArea(chosen.front)) / SQ_M_PER_ACRE,
        },
        {
          ring: chosen.back.map((p) => toLatLng(frame, p)),
          acres: Math.abs(ringArea(chosen.back)) / SQ_M_PER_ACRE,
        },
      );
    }

    // Open curb beyond those pieces. Same depth as the row, and only where
    // the strip is about half an acre or more before the green or a bulb.
    const frontOff = halfRow + 2.4;
    for (const cl of roads) {
      let total = 0;
      const spans: { a: Vec; b: Vec; acc: number; len: number }[] = [];
      for (let i = 0; i < cl.length - 1; i++) {
        const a = cl[i]!;
        const b = cl[i + 1]!;
        const L = len(sub(b, a));
        spans.push({ a, b, acc: total, len: L });
        total += L;
      }
      // The open curb past the junction is this east-west street.
      // The longer streets already have their row.
      if (total < 160 || total > 250) continue;
      const atS = (s: number) => {
        for (let i = 0; i < spans.length; i++) {
          const seg = spans[i]!;
          if (seg.acc + seg.len >= s || i === spans.length - 1) {
            const t = seg.len < 1e-6 ? 0 : Math.max(0, Math.min(1, (s - seg.acc) / seg.len));
            return { p: lerp(seg.a, seg.b, t), tan: scale(sub(seg.b, seg.a), 1 / Math.max(seg.len, 1e-6)) };
          }
        }
        return null;
      };
      for (const side of [1, -1]) {
        let run: { p: Vec; n: Vec; depth: number }[] = [];
        const polysNow = () => lotPolys(null);
        const blocked = (q: Vec, polys: Vec[][]) => {
          if (!inParent(q) || inHole(q) || !buildable(q)) return true;
          if (distToOtherRoads(q, cl) < keepOff) return true;
          if (realBulbs.some((b) => len(sub(q, b.center)) < b.radius + 1)) return true;
          return polys.some((ol) => pointInPolyLocal(q, ol));
        };
        const place = (part: { p: Vec; n: Vec; depth: number }[]) => {
          if (part.length < 3) return;
          const poly: Vec[] = [];
          for (const st of part) poly.push(add(st.p, scale(st.n, frontOff)));
          for (let k = part.length - 1; k >= 0; k--) {
            const st = part[k]!;
            poly.push(add(st.p, scale(st.n, frontOff + Math.min(rowDepth, st.depth))));
          }
          const acres = Math.abs(ringArea(poly)) / SQ_M_PER_ACRE;
          if (acres < 0.5 || acres > 1.2) return;
          if (!offPavement(poly) || hitsLots(poly, polysNow())) return;
          resLots.push({ ring: poly.map((p) => toLatLng(frame, p)), acres });
        };
        const flush = () => {
          let i = 0;
          while (i + 2 < run.length) {
            let best = -1;
            for (let j = i + 3; j <= run.length; j++) {
              const part = run.slice(i, j);
              const poly: Vec[] = [];
              for (const st of part) poly.push(add(st.p, scale(st.n, frontOff)));
              for (let k = part.length - 1; k >= 0; k--) {
                const st = part[k]!;
                poly.push(add(st.p, scale(st.n, frontOff + Math.min(rowDepth, st.depth))));
              }
              const acres = Math.abs(ringArea(poly)) / SQ_M_PER_ACRE;
              if (acres >= 0.5 && acres <= 0.95) best = j;
              if (acres > 0.95) break;
            }
            if (best < 0) break;
            place(run.slice(i, best));
            i = best;
          }
          run = [];
        };
        const polys = polysNow();
        for (let s = 8; s < total - 6; s += 8) {
          const at = atS(s);
          if (!at) continue;
          const left = { x: -at.tan.y, y: at.tan.x };
          const nrm = scale(left, side);
          const curbP = add(at.p, scale(nrm, frontOff));
          if (blocked(curbP, polys)) {
            flush();
            continue;
          }
          let depth = 0;
          for (let d = 8; d <= rowDepth + 8; d += 4) {
            const q = add(at.p, scale(nrm, frontOff + d));
            if (blocked(q, polys)) break;
            depth = d;
          }
          if (depth < 24) {
            flush();
            continue;
          }
          const prev = run[run.length - 1];
          if (prev && len(sub(prev.p, at.p)) > 14) flush();
          run.push({ p: at.p, n: nrm, depth });
        }
        flush();
      }
    }
  }

  resLots.sort((a, b) => {
    const ca = centroid(a.ring.map((p) => toLocal(frame, p)));
    const cb = centroid(b.ring.map((p) => toLocal(frame, p)));
    const north = dot(sub(cb, origin), v) - dot(sub(ca, origin), v);
    if (Math.abs(north) > 8) return -north;
    return dot(sub(ca, origin), u) - dot(sub(cb, origin), u);
  });
  let rN = 0;
  const seenLotIds = new Set<string>();
  for (const lot of resLots) {
    rN += 1;
    const id = `R${rN}`;
    if (seenLotIds.has(id)) continue;
    seenLotIds.add(id);
    features.push(
      polyFeature(lot.ring, {
        kind: "residential_lot",
        id,
        label: `${id} · ${lot.acres.toFixed(2)} ac`,
        acres: Number(lot.acres.toFixed(4)),
        honesty: "Calculated",
        altId,
      }),
    );
  }

  if (reservationLL.length > 0 && !shapedGreen) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const loop of boundaryLoops) {
      for (const p of loop) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }
    const step = 12;
    const cols = Math.max(1, Math.ceil((maxX - minX) / step));
    const rows = Math.max(1, Math.ceil((maxY - minY) / step));
    const mask: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    const core: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        const p = { x: minX + (col + 0.5) * step, y: maxY - (row + 0.5) * step };
        if (!inParent(p)) continue;
        const ll = toLatLng(frame, p);
        const nearLot = resLots.some((lot) => pointInPolygon(ll, lot.ring));
        if (nearLot) continue;
        const inCore = reservationLL.some((r) => pointInPolygon(ll, r));
        if (inCore) {
          mask[row]![col] = true;
          core[row]![col] = true;
        }
      }
    }
    const keep: boolean[][] = Array.from({ length: rows }, () => Array(cols).fill(false));
    const stack: Array<[number, number]> = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (core[row]![col]) stack.push([row, col]);
      }
    }
    while (stack.length) {
      const cur = stack.pop()!;
      const row = cur[0];
      const col = cur[1];
      if (keep[row]![col] || !mask[row]![col]) continue;
      keep[row]![col] = true;
      for (const [dr, dc] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const rr = row + dr;
        const cc = col + dc;
        if (rr >= 0 && cc >= 0 && rr < rows && cc < cols) stack.push([rr, cc]);
      }
    }
    const traced = maskToRings(keep, cols, rows, (col, row, cx, cy) => ({
      x: minX + (col + cx) * step,
      y: maxY - (row + cy) * step,
    }));
    let best: Vec[] | null = null;
    let bestA = 0;
    for (const ring of traced) {
      const a = Math.abs(ringArea(ring));
      if (a > bestA) {
        bestA = a;
        best = ring;
      }
    }
    if (best && best.length >= 8) {
      let ring = best;
      if (len(sub(ring[0]!, ring[ring.length - 1]!)) < 0.05) ring = ring.slice(0, -1);
      for (let pass = 0; pass < 5; pass++) {
        const next: Vec[] = [];
        const n = ring.length;
        for (let i = 0; i < n; i++) {
          const a = ring[i]!;
          const b = ring[(i + 1) % n]!;
          next.push(lerp(a, b, 0.22), lerp(a, b, 0.78));
        }
        ring = next;
      }
      const sparse: Vec[] = [];
      let walked = 99;
      for (const p of ring) {
        const prev = sparse[sparse.length - 1];
        walked = prev ? walked + len(sub(p, prev)) : 99;
        if (!prev || walked >= 18) {
          sparse.push(p);
          walked = 0;
        }
      }
      if (sparse.length >= 8) ring = sparse;
      let sx = 0;
      let sy = 0;
      for (const p of ring) {
        sx += p.x;
        sy += p.y;
      }
      const mid = { x: sx / ring.length, y: sy / ring.length };
      const cleared = ring.map((start) => {
        let p = start;
        for (let n = 0; n < 8; n++) {
          const ll = toLatLng(frame, p);
          const inLot = resLots.some((lot) => pointInPolygon(ll, lot.ring));
          const inRoad = distToOtherRoads(p, null) < halfRow - 1;
          if (inParent(p) && !inLot && !inRoad) break;
          p = lerp(p, mid, 0.2);
        }
        return p;
      });
      for (let pass = 0; pass < 8; pass++) {
        const ringLL = cleared.map((p) => toLatLng(frame, p));
        let hit = false;
        for (const lot of resLots) {
          const stepN = Math.max(1, Math.floor(lot.ring.length / 8));
          for (let i = 0; i < lot.ring.length; i += stepN) {
            const sample = lot.ring[i]!;
            if (!pointInPolygon(sample, ringLL)) continue;
            hit = true;
            const at = toLocal(frame, sample);
            let nearest = 0;
            let bestD = Infinity;
            for (let k = 0; k < cleared.length; k++) {
              const d = len(sub(cleared[k]!, at));
              if (d < bestD) {
                bestD = d;
                nearest = k;
              }
            }
            for (const k of [
              nearest,
              (nearest + 1) % cleared.length,
              (nearest + cleared.length - 1) % cleared.length,
            ]) {
              cleared[k] = lerp(cleared[k]!, mid, 0.4);
            }
          }
        }
        if (!hit) break;
      }
      const ll = dedupeRing(cleared.map((p) => toLatLng(frame, p)));
      const acres = acresOfRing(ll);
      if (ll.length >= 4 && acres >= 1) {
        for (let i = features.length - 1; i >= 0; i--) {
          if (features[i]!.properties.kind === "green") features.splice(i, 1);
        }
        greenAcres = acres;
        features.push(
          polyFeature(ll, {
            kind: "green",
            id: "G1",
            label: `Steep ground · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Calculated",
            altId,
          }),
        );
      }
    }
  }

  // The flow mask is a raster rectangle. Draw it as a creek that widens
  // with the low end of the green, and keep it inside that green.
  if (shapedGreen) {
    const greenFeat = features.find(
      (f) => f.properties.kind === "green" && f.geometry.type === "Polygon",
    );
    const drainFeat = features.find(
      (f) =>
        f.properties.kind === "drainage_reservation" && f.geometry.type === "Polygon",
    );
    if (
      greenFeat &&
      drainFeat &&
      greenFeat.geometry.type === "Polygon" &&
      drainFeat.geometry.type === "Polygon"
    ) {
      const green = greenFeat.geometry.coordinates[0]!.map((c) =>
        toLocal(frame, { lng: c[0]!, lat: c[1]! }),
      );
      const drain = drainFeat.geometry.coordinates[0]!.map((c) =>
        toLocal(frame, { lng: c[0]!, lat: c[1]! }),
      );
      const ySouth = Math.min(...green.map((p) => p.y), ...drain.map((p) => p.y));
      const yNorth = Math.max(...drain.map((p) => p.y));
      const span = Math.max(20, yNorth - ySouth);
      const edgeAt = (y: number) => {
        let left = Infinity;
        let right = -Infinity;
        const n = green.length;
        for (let i = 0; i < n; i++) {
          const a = green[i]!;
          const b = green[(i + 1) % n]!;
          const dy = b.y - a.y;
          if (Math.abs(dy) < 1e-6) continue;
          const t = (y - a.y) / dy;
          if (t < -0.02 || t > 1.02) continue;
          const x = a.x + (b.x - a.x) * Math.max(0, Math.min(1, t));
          if (x < left) left = x;
          if (x > right) right = x;
        }
        if (!Number.isFinite(left) || right - left < 8) return null;
        return { mid: (left + right) / 2, half: (right - left) / 2 };
      };
      const west: Vec[] = [];
      const east: Vec[] = [];
      const steps = Math.max(8, Math.round(span / 14));
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const y = yNorth - t * span;
        const edge = edgeAt(y);
        if (!edge) continue;
        const frac = 0.26 + 0.52 * t * t;
        const half = Math.max(12, edge.half * frac);
        west.push({ x: edge.mid - half, y });
        east.push({ x: edge.mid + half, y });
      }
      if (west.length >= 4) {
        let ring = [...west, ...east.slice().reverse()];
        for (let pass = 0; pass < 3; pass++) {
          const next: Vec[] = [];
          const n = ring.length;
          for (let i = 0; i < n; i++) {
            const a = ring[i]!;
            const b = ring[(i + 1) % n]!;
            next.push(lerp(a, b, 0.25), lerp(a, b, 0.75));
          }
          ring = next;
        }
        const gLL = green.map((p) => toLatLng(frame, p));
        const mid = centroid(ring);
        const held = ring.map((start) => {
          let p = start;
          for (let n = 0; n < 6; n++) {
            if (inParent(p) && pointInPolygon(toLatLng(frame, p), gLL)) break;
            p = lerp(p, mid, 0.28);
          }
          return p;
        });
        const ll = dedupeRing(held.map((p) => toLatLng(frame, p)));
        const acres = acresOfRing(ll);
        if (ll.length >= 4 && acres >= 0.4) {
          for (let i = features.length - 1; i >= 0; i--) {
            if (features[i]!.properties.kind === "drainage_reservation") features.splice(i, 1);
          }
          features.push(
            polyFeature(ll, {
              kind: "drainage_reservation",
              id: "D1",
              label: `Potential drainage area · ${acres.toFixed(2)} ac`,
              acres: Number(acres.toFixed(4)),
              honesty: "Calculated",
              altId,
            }),
          );
          drainageAcres = acres;
        }
      }
    }
  }

  if (realBulbs.length) {
    assumptions.push(
      "Cul-de-sacs end streets that do not connect to another street or to frontage. Lots wrap the bulb, narrower at the curb and wider at the back.",
    );
  } else {
    assumptions.push(
      "This layout stays on through streets — the streets connect frontage or a run of lots, so no cul-de-sac was added.",
    );
  }
  if (resLots.length === 0 && goal !== "commercial") {
    gaps.push(
      "No residential lots fit along proposed streets inside the parent — try a smaller target lot or less green.",
    );
  }

  const resAcresArr = resLots.map((l) => l.acres);
  const residentialAcres = resAcresArr.reduce((s, a) => s + a, 0);
  const allocated =
    residentialAcres + commercialAcres + roadRowAcres + greenAcres + drainageAcres;

  return {
    features,
    residentialLotCount: resLots.length,
    residentialAcres,
    residentialMinAcres: resAcresArr.length ? Math.min(...resAcresArr) : null,
    residentialAvgAcres: resAcresArr.length
      ? residentialAcres / resAcresArr.length
      : null,
    residentialMaxAcres: resAcresArr.length ? Math.max(...resAcresArr) : null,
    commercialLotCount,
    commercialAcres,
    roadLengthFt: roadLengthM * 3.28084,
    roadRowAcres,
    greenAcres,
    drainageReserveAcres: drainageAcres,
    commercialFrontageFt:
      commercialLotCount > 0 ? frontage.length * 3.28084 : null,
    unallocatedAcres: Math.max(0, parentAcres - allocated),
    assumptions,
    gaps,
    terrainAnalyzed,
    culDeSacCount,
  };
}

function pointAlong(
  cl: Vec[],
  dist: number,
): { p: Vec; along: Vec } | null {
  let remain = dist;
  for (let i = 0; i < cl.length - 1; i++) {
    const a = cl[i]!;
    const b = cl[i + 1]!;
    const seg = sub(b, a);
    const segLen = len(seg);
    if (segLen < 1e-6) continue;
    if (remain <= segLen) {
      const along = norm(seg);
      return { p: add(a, scale(along, remain)), along };
    }
    remain -= segLen;
  }
  return null;
}

/** Cancel edges shared by two selected parcels, then stitch the exterior. */
function unionExteriorLocal(rings: LayoutRingSet, frame: LocalFrame): Vec[][] {
  type E = { a: Vec; b: Vec };
  const directed = new Map<string, E>();
  const edgeKey = (a: Vec, b: Vec) => `${qkey(a.x, a.y)}|${qkey(b.x, b.y)}`;
  for (const ring of rings) {
    const local = ring.map((p) => toLocal(frame, p));
    for (let i = 0; i < local.length; i++) {
      const a = local[i]!;
      const b = local[(i + 1) % local.length]!;
      if (len(sub(b, a)) < 0.4) continue;
      const k = edgeKey(a, b);
      const rev = edgeKey(b, a);
      if (directed.has(rev)) directed.delete(rev);
      else directed.set(k, { a, b });
    }
  }
  const from = new Map<string, E[]>();
  for (const e of directed.values()) {
    const k = qkey(e.a.x, e.a.y);
    const arr = from.get(k) ?? [];
    arr.push(e);
    from.set(k, arr);
  }
  const used = new Set<E>();
  const loops: Vec[][] = [];
  for (const e0 of directed.values()) {
    if (used.has(e0)) continue;
    const ring: Vec[] = [];
    let e: E | undefined = e0;
    let guard = 0;
    while (e && !used.has(e) && guard++ < 10000) {
      used.add(e);
      ring.push(e.a);
      const nexts: E[] = from.get(qkey(e.b.x, e.b.y)) ?? [];
      e = nexts.find((n: E) => !used.has(n));
    }
    if (ring.length < 3) continue;
    // Drop colinear midpoints so a straight frontage is one edge.
    const merged: Vec[] = [];
    for (let i = 0; i < ring.length; i++) {
      const prev = ring[(i - 1 + ring.length) % ring.length]!;
      const cur = ring[i]!;
      const next = ring[(i + 1) % ring.length]!;
      const d1 = norm(sub(cur, prev));
      const d2 = norm(sub(next, cur));
      if (Math.abs(d1.x * d2.y - d1.y * d2.x) < 0.02 && dot(d1, d2) > 0.98) {
        continue;
      }
      merged.push(cur);
    }
    if (merged.length >= 3) loops.push(merged);
  }
  return loops;
}

function cross2(a: Vec, b: Vec): number {
  return a.x * b.y - a.y * b.x;
}

function ringArea(ring: Vec[]): number {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

function asCcw(ring: Vec[]): Vec[] {
  return ringArea(ring) < 0 ? ring.slice().reverse() : ring.slice();
}

/** Convex clip, subject may be concave. Clip ring is made CCW. */
function clipToConvex(subject: Vec[], clipIn: Vec[]): Vec[] {
  const clip = asCcw(clipIn);
  let output = subject.slice();
  if (output.length < 3 || clip.length < 3) return [];
  const segHit = (a: Vec, b: Vec, s: Vec, e: Vec): Vec => {
    const d1 = sub(b, a);
    const d2 = sub(e, s);
    const den = cross2(d1, d2);
    if (Math.abs(den) < 1e-9) return e;
    const t = cross2(sub(s, a), d2) / den;
    return add(a, scale(d1, t));
  };
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const input = output;
    output = [];
    if (!input.length) break;
    for (let j = 0; j < input.length; j++) {
      const s = input[j]!;
      const e = input[(j + 1) % input.length]!;
      const sIn = cross2(sub(b, a), sub(s, a)) >= -1e-6;
      const eIn = cross2(sub(b, a), sub(e, a)) >= -1e-6;
      if (sIn && eIn) output.push(e);
      else if (sIn && !eIn) output.push(segHit(a, b, s, e));
      else if (!sIn && eIn) {
        output.push(segHit(a, b, s, e));
        output.push(e);
      }
    }
  }
  return output.filter((p, i, arr) => {
    const q = arr[(i + 1) % arr.length]!;
    return len(sub(p, q)) > 0.05;
  });
}

function insetTowardCentroid(poly: Vec[], dist: number): Vec[] {
  const c = centroid(poly);
  return poly.map((p) => {
    const d = sub(c, p);
    const L = len(d);
    if (L < dist * 1.8) return lerp(p, c, 0.2);
    return add(p, scale(d, dist / L));
  });
}

function pointInPolyLocal(p: Vec, ring: Vec[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const yi = ring[i]!.y;
    const yj = ring[j]!.y;
    const xi = ring[i]!.x;
    const xj = ring[j]!.x;
    const hit =
      yi > p.y !== yj > p.y &&
      p.x < ((xj - xi) * (p.y - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (hit) inside = !inside;
  }
  return inside;
}
