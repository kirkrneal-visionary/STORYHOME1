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

/** IH / US / SH are highways. FM, county, and named local streets are not. */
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
    /\b(IH|INTERSTATE|U\.?S\.?|SH|HIGHWAY|STATE HWY|STATE HIGHWAY)\b/i.test(raw)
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

  if (roadLines.length) {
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

  let entrance = frontage.mid;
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

  // Tile the tract. One lot-depth to the boundary, a street, then back-to-back
  // lot depths between streets. Connectors tie those streets so a clear field
  // stays through-connected. A street stops at steep ground or drainage and
  // that free end becomes a cul-de-sac.
  const streetV: number[] = [];
  const streetU: number[] = [];
  let lotDepthM = depthTarget;
  {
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
    for (let i = 0; i < bestN; i++) {
      streetV.push(minV + bestDepth + halfRow + i * (2 * bestDepth + rowWidthM));
    }
    const block = frontageM * (priorities.lessRoad ? 9 : priorities.moreLots ? 4.2 : 6.2);
    let nConn = Math.max(2, Math.round(widthU / Math.max(90, block)));
    if (priorities.lessRoad) nConn = 1;
    nConn = Math.min(6, nConn);
    const uInset = Math.min(bestDepth, Math.max(36, widthU * 0.12));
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
    const uWest = priorities.lessRoad ? minU + halfRow + 4 : Math.min(...streetU);
    const uEast = priorities.lessRoad ? maxU - halfRow - 4 : Math.max(...streetU);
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

  if (!simpleField || roads.length === 0) {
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
    const tip = cl[end]!;
    const prev = cl[end === 0 ? 1 : cl.length - 2]!;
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
          if (reservedAhead) capFreeEnd(cl, end);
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
      reservedAheadOf(cl[0]!, cl[1]!)
    ) {
      const already = bulbs.some((b) => len(sub(b.center, cl[0]!)) < 8);
      if (!already) capFreeEnd(cl, 0);
    }
    const last = cl[cl.length - 1]!;
    if (
      !endpointJoined(last, cl) &&
      polylineLength(cl) >= Math.max(52, frontageM * 1.5) &&
      reservedAheadOf(last, cl[cl.length - 2]!)
    ) {
      const already = bulbs.some((b) => len(sub(b.center, last)) < 8);
      if (!already) capFreeEnd(cl, 1);
    }
  }

  // Do not force a bulb onto a street that already connects.
  const realBulbs = bulbs.filter((b) => {
    const onRoad = roads.some((cl) => (nearestOnPolyline(b.center, cl)?.d ?? 99) < 8);
    return onRoad;
  });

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
    if (circleLL.filter((p) => pointInAny(rings, p)).length < 16) continue;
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

  const resLots: { ring: LatLng[]; acres: number }[] = [];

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
      if (!inParent(s)) return false;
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
    const acreFloor = priorities.moreLots
      ? lotGoals.minAcres * 0.4
      : lotGoals.minAcres * 0.45;
    if (acres + 1e-6 < Math.max(0.28, acreFloor)) return;
    if (acres > targetAcres * 2.6) return;
    if (resLots.length >= maxLots) return;
    for (const s of sampleInside(corners)) stamp.set(keyOf(s), "lot");
    resLots.push({ ring: ll, acres });
  };

  const clearance = (originP: Vec, dir: Vec, maxD: number): number => {
    let last = 0;
    for (let d = 6; d <= maxD; d += 4) {
      const p = add(originP, scale(dir, d));
      if (!buildable(p)) break;
      const mark = stamp.get(keyOf(p));
      if (mark === "lot" || mark === "hold") break;
      if (hitsRoad(p) && d > 8) break;
      last = d;
    }
    return last;
  };

  if (goal !== "commercial") {
    // Cul-de-sac lots first: narrow at the curb, wider at the back.
    for (const bulb of realBulbs) {
      let approach = v;
      let bestD = Infinity;
      for (const cl of roads) {
        const hit = nearestOnPolyline(bulb.center, cl);
        if (!hit || hit.d > 10) continue;
        const along = pointAlong(cl, Math.max(0, polylineLength(cl) - 8));
        if (!along) continue;
        const d = len(sub(along.p, bulb.center));
        if (d < bestD) {
          bestD = d;
          approach = along.along;
        }
      }
      const base = Math.atan2(approach.y, approach.x);
      const start = base + 0.85;
      const sweep = Math.PI * 2 - 1.7;
      const arcFront = bulb.radius + 3.2;
      const count = 5;
      const stepA = sweep / count;
      for (let i = 0; i < count; i++) {
        if (resLots.length >= maxLots) break;
        const a0 = start + i * stepA;
        const a1 = a0 + stepA;
        const bis = (a0 + a1) / 2;
        const outward = { x: Math.cos(bis), y: Math.sin(bis) };
        const curb = add(bulb.center, scale(outward, arcFront));
        const room = clearance(curb, outward, depthTarget);
        // Size the wedge to the target acres so it stays narrow at the curb.
        const outerWant = Math.sqrt(
          arcFront * arcFront + (2 * lotArea) / Math.max(stepA, 0.2),
        );
        const depth = Math.min(room, 58, Math.max(36, outerWant - arcFront));
        if (depth < 28 || room < 28) continue;
        const outer = arcFront + depth;
        const wedge: Vec[] = [];
        for (const t of [0, 0.5, 1]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * arcFront,
            y: bulb.center.y + Math.sin(ang) * arcFront,
          });
        }
        for (const t of [1, 0.5, 0]) {
          const ang = a0 + (a1 - a0) * t;
          wedge.push({
            x: bulb.center.x + Math.cos(ang) * outer,
            y: bulb.center.y + Math.sin(ang) * outer,
          });
        }
        if (!lotOk(wedge)) continue;
        acceptLot(wedge);
      }
    }


    const puOf = (p: Vec) => dot(sub(p, origin), u);
    const pvOf = (p: Vec) => dot(sub(p, origin), v);
    const uvAt = (uu: number, vv: number) =>
      add(origin, add(scale(u, uu), scale(v, vv)));
    const uvBox = (ua: number, ub: number, va: number, vb: number): Vec[] => [
      uvAt(ua, va),
      uvAt(ub, va),
      uvAt(ub, vb),
      uvAt(ua, vb),
    ];
    const clipBox = (box: Vec[]): Vec[][] => {
      const out: Vec[][] = [];
      for (const loop of boundaryLoops) {
        const clipped = clipToConvex(loop, box);
        if (clipped.length >= 3 && Math.abs(ringArea(clipped)) > 70) out.push(clipped);
      }
      return out;
    };
    const samplePoly = (poly: Vec[]): Vec[] => {
      const xs = poly.map((p) => p.x);
      const ys = poly.map((p) => p.y);
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const out: Vec[] = [];
      const step = Math.max(6, Math.min(14, (maxX - minX) / 4));
      for (let x = minX; x <= maxX; x += step) {
        for (let y = minY; y <= maxY; y += step) {
          const p = { x, y };
          if (pointInPolyLocal(p, poly)) out.push(p);
        }
      }
      out.push(centroid(poly));
      return out;
    };
    const blockedSample = (p: Vec) => {
      if (!inParent(p)) return true;
      const ll = toLatLng(frame, p);
      return reservationLL.some((r) => pointInPolygon(ll, r));
    };
    const clearEnough = (poly: Vec[]) => {
      const samples = samplePoly(poly);
      if (samples.length < 3) return false;
      let bad = 0;
      for (const s of samples) if (blockedSample(s)) bad++;
      return bad / samples.length <= 0.14;
    };
    const curbGap = halfRow + 2.2;
    const slotsBetween = (lines: number[], lo: number, hi: number) => {
      const sorted = [...lines].sort((a, b) => a - b);
      const slots: [number, number][] = [];
      let cursor = lo;
      for (const line of sorted) {
        const before = line - curbGap;
        if (before - cursor > 16) slots.push([cursor, before]);
        cursor = line + curbGap;
      }
      if (hi - cursor > 16) slots.push([cursor, hi]);
      return slots;
    };
    const splitDeep = (slots: [number, number][]) => {
      const out: [number, number][] = [];
      for (const [a, b] of slots) {
        if (b - a > lotDepthM * 1.35) {
          const mid = (a + b) / 2;
          out.push([a, mid], [mid, b]);
        } else out.push([a, b]);
      }
      return out;
    };
    const vSlots = splitDeep(slotsBetween(streetV, minV, maxV));
    const uSlots = slotsBetween(streetU, minU, maxU);
    const nearBulb = (p: Vec) =>
      realBulbs.some((b) => len(sub(p, b.center)) < b.radius + 5);
    const openRuns = (ua: number, ub: number, va: number, vb: number) => {
      const mid = (va + vb) / 2;
      const step = 10;
      const runs: [number, number][] = [];
      let start: number | null = null;
      for (let uu = ua; uu <= ub + 0.1; uu += step) {
        const ok = !blockedSample(uvAt(Math.min(uu, ub), mid));
        if (ok && start == null) start = uu;
        if (!ok && start != null) {
          runs.push([start, uu - step]);
          start = null;
        }
      }
      if (start != null) runs.push([start, ub]);
      return runs.filter(([a, b]) => b - a > 16);
    };
    for (const [v0, v1] of vSlots) {
      for (const [u0, u1] of uSlots) {
        if (resLots.length >= maxLots) break;
        const pieces = openRuns(u0, u1, v0, v1);
        const ranges = pieces.length ? pieces : ([[u0, u1]] as [number, number][]);
        for (const [ua, ub] of ranges) {
        if (resLots.length >= maxLots) break;
        const alongU = ub - ua >= (v1 - v0) * 0.85;
        const span0 = alongU ? ua : v0;
        const span1 = alongU ? ub : v1;
        let t = span0;
        let guard = 0;
        while (t < span1 - 10 && resLots.length < maxLots && guard++ < 80) {
          let t1 = Math.min(span1, t + frontageM);
          if (span1 - t1 < frontageM * 0.4) t1 = span1;
          const box = alongU ? uvBox(t, t1, v0, v1) : uvBox(ua, ub, t, t1);
          const prev = t;
          t = t1;
          if (t <= prev + 0.5) break;
          for (const raw of clipBox(box)) {
            if (resLots.length >= maxLots) break;
            let poly = raw;
            if (!clearEnough(poly)) {
              const open = samplePoly(poly).filter((s) => !blockedSample(s));
              if (open.length < 4) continue;
              let a = Infinity;
              let b = -Infinity;
              let c = Infinity;
              let d = -Infinity;
              for (const s of open) {
                const su = puOf(s);
                const sv = pvOf(s);
                if (su < a) a = su;
                if (su > b) b = su;
                if (sv < c) c = sv;
                if (sv > d) d = sv;
              }
              if (b - a < 14 || d - c < 14) continue;
              const again = clipBox(uvBox(a + 1.2, b - 1.2, c + 1.2, d - 1.2));
              const next = again.sort(
                (p, q) => Math.abs(ringArea(q)) - Math.abs(ringArea(p)),
              )[0];
              if (!next || !clearEnough(next)) continue;
              poly = next;
            }
            const shrunk = insetTowardCentroid(poly, 0.85);
            if (shrunk.length < 3) continue;
            if (nearBulb(centroid(shrunk))) continue;
            if (!lotOk(shrunk)) continue;
            acceptLot(shrunk);
          }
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
        const ll = toLatLng(frame, moved);
        if (reservationLL.some((r) => pointInPolygon(ll, r))) return p;
        changed = true;
        return moved;
      });
      if (!changed) continue;
      const ll = next.map((p) => toLatLng(frame, p));
      const acres = acresOfRing(ll);
      if (acres < 0.28 || acres > targetAcres * 3.2) continue;
      lot.ring = ll;
      lot.acres = acres;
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
