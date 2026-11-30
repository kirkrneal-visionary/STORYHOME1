/**
 * Subdivide layout_v1 — coordinated concept geometry inside the parent tract.
 *
 * Sequence: terrain/drainage analysis → frontage/entrance → roads →
 * drainage reservation → lots (clipped inside parent). Not a plat.
 */

import {
  pointInPolygon,
  polygonAreaSqMeters,
  type LatLng,
} from "@/lib/geo";
import type { SubdivideHonestyTag } from "@/lib/shi/subdivide-honesty";
import type { SubdivideLotGoals } from "@/lib/shi/subdivide-desk";
import type {
  SubdivideCommercialAllocation,
  SubdivideConceptFeature,
  SubdivideConceptKind,
  SubdivideDevGoal,
  SubdividePriorities,
  SubdivideRoadsContext,
  SubdivideTerrainContext,
} from "@/lib/shi/subdivide-concept";

export const SUBDIVIDE_LAYOUT_ENGINE = "layout_v1" as const;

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
  /** Observed mapped corridor frontage (TxDOT) — not legal access. */
  mappedRoads?: SubdivideRoadsContext | null;
  /**
   * Optional user entrance override (midpoint of a picked edge).
   * When set, roads regenerate from this access rather than the longest edge.
   */
  preferredEntrance?: { lng: number; lat: number } | null;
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
};

type Vec = { x: number; y: number };

type LocalFrame = {
  originLng: number;
  originLat: number;
  mPerLng: number;
};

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
  return {
    originLng,
    originLat,
    mPerLng: metersPerDegLng(originLat),
  };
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

function ringLocal(frame: LocalFrame, ring: LatLng[]): Vec[] {
  return ring.map((p) => toLocal(frame, p));
}

function closeCoords(ring: LatLng[]): number[][] {
  const coords = ring.map((p) => [p.lng, p.lat] as number[]);
  if (!coords.length) return coords;
  const a = coords[0]!;
  const b = coords[coords.length - 1]!;
  if (a[0] !== b[0] || a[1] !== b[1]) coords.push([a[0]!, a[1]!]);
  return coords;
}

function polyFeature(
  ring: LatLng[],
  props: {
    kind: SubdivideConceptKind;
    id: string;
    label: string;
    acres: number;
    honesty: SubdivideHonestyTag;
    altId: string;
  },
): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: { type: "Polygon", coordinates: [closeCoords(ring)] },
    properties: props,
  };
}

function lineFeature(
  pts: LatLng[],
  props: {
    kind: SubdivideConceptKind;
    id: string;
    label: string;
    acres: number;
    honesty: SubdivideHonestyTag;
    altId: string;
  },
): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: {
      type: "LineString",
      coordinates: pts.map((p) => [p.lng, p.lat]),
    },
    properties: props,
  };
}

function pointFeature(
  p: LatLng,
  props: {
    kind: SubdivideConceptKind;
    id: string;
    label: string;
    acres: number;
    honesty: SubdivideHonestyTag;
    altId: string;
  },
): SubdivideConceptFeature {
  return {
    type: "Feature",
    geometry: { type: "Point", coordinates: [p.lng, p.lat] },
    properties: props,
  };
}

function pointInAny(rings: LayoutRingSet, p: LatLng): boolean {
  return rings.some((r) => r.length >= 3 && pointInPolygon(p, r));
}

function allCornersInside(rings: LayoutRingSet, corners: LatLng[]): boolean {
  return corners.every((c) => pointInAny(rings, c));
}

function acresOfRing(ring: LatLng[]): number {
  return polygonAreaSqMeters(ring) / SQ_M_PER_ACRE;
}

function len(v: Vec): number {
  return Math.hypot(v.x, v.y);
}

function norm(v: Vec): Vec {
  const L = len(v) || 1;
  return { x: v.x / L, y: v.y / L };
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

function perp(v: Vec): Vec {
  return { x: -v.y, y: v.x };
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

function bboxLocal(ringsL: Vec[][]): {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
} {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const ring of ringsL) {
    for (const p of ring) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { minX, maxX, minY, maxY };
}

function longestEdgeLocal(ringsL: Vec[][]): {
  a: Vec;
  b: Vec;
  length: number;
} | null {
  let best: { a: Vec; b: Vec; length: number } | null = null;
  for (const ring of ringsL) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const L = len(sub(b, a));
      if (!best || L > best.length) best = { a, b, length: L };
    }
  }
  return best;
}

function centroidLocal(ringsL: Vec[][]): Vec {
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (const ring of ringsL) {
    for (const p of ring) {
      sx += p.x;
      sy += p.y;
      n++;
    }
  }
  return { x: sx / Math.max(1, n), y: sy / Math.max(1, n) };
}

/** Sample whether a local point lies in any parent ring. */
function localInParent(
  frame: LocalFrame,
  rings: LayoutRingSet,
  p: Vec,
): boolean {
  return pointInAny(rings, toLatLng(frame, p));
}

/**
 * Walk inward from a boundary mid-point along the inward normal until leaving
 * the parent; return the centerline polyline.
 */
function spineFromEntrance(
  frame: LocalFrame,
  rings: LayoutRingSet,
  entrance: Vec,
  inward: Vec,
  maxLen: number,
  step = 12,
): Vec[] {
  const dir = norm(inward);
  const pts: Vec[] = [entrance];
  let cur = entrance;
  let traveled = 0;
  // Nudge inside first so we start in-parent.
  let guard = 0;
  while (!localInParent(frame, rings, cur) && guard < 40) {
    cur = add(cur, scale(dir, 2));
    guard++;
  }
  pts[0] = cur;
  while (traveled < maxLen) {
    const next = add(cur, scale(dir, step));
    if (!localInParent(frame, rings, next)) break;
    pts.push(next);
    cur = next;
    traveled += step;
  }
  return pts;
}

function bufferPolyline(
  centerline: Vec[],
  halfWidth: number,
): Vec[] | null {
  if (centerline.length < 2) return null;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i < centerline.length; i++) {
    const prev = centerline[Math.max(0, i - 1)]!;
    const next = centerline[Math.min(centerline.length - 1, i + 1)]!;
    const t = norm(sub(next, prev));
    const n = perp(t);
    const p = centerline[i]!;
    left.push(add(p, scale(n, halfWidth)));
    right.push(add(p, scale(n, -halfWidth)));
  }
  const ring = [...left, ...right.reverse()];
  if (ring.length < 4) return null;
  return ring;
}

function rectAlong(
  origin: Vec,
  along: Vec,
  across: Vec,
  length: number,
  depth: number,
  side: 1 | -1,
): Vec[] {
  const u = norm(along);
  const v = scale(norm(across), side);
  const a = origin;
  const b = add(origin, scale(u, length));
  const c = add(b, scale(v, depth));
  const d = add(a, scale(v, depth));
  return [a, b, c, d];
}

function ringsOverlapLots(
  candidate: LatLng[],
  occupied: LatLng[][],
  frame: LocalFrame,
): boolean {
  const cLocal = candidate.map((p) => toLocal(frame, p));
  const cMinX = Math.min(...cLocal.map((p) => p.x));
  const cMaxX = Math.max(...cLocal.map((p) => p.x));
  const cMinY = Math.min(...cLocal.map((p) => p.y));
  const cMaxY = Math.max(...cLocal.map((p) => p.y));
  const candCentroid = {
    lng: candidate.reduce((s, p) => s + p.lng, 0) / candidate.length,
    lat: candidate.reduce((s, p) => s + p.lat, 0) / candidate.length,
  };
  for (const occ of occupied) {
    if (occ.length < 3) continue;
    const oLocal = occ.map((p) => toLocal(frame, p));
    const oMinX = Math.min(...oLocal.map((p) => p.x));
    const oMaxX = Math.max(...oLocal.map((p) => p.x));
    const oMinY = Math.min(...oLocal.map((p) => p.y));
    const oMaxY = Math.max(...oLocal.map((p) => p.y));
    if (cMaxX < oMinX || cMinX > oMaxX || cMaxY < oMinY || cMinY > oMaxY) {
      continue;
    }
    if (pointInPolygon(candCentroid, occ)) return true;
    const occCentroid = {
      lng: occ.reduce((s, p) => s + p.lng, 0) / occ.length,
      lat: occ.reduce((s, p) => s + p.lat, 0) / occ.length,
    };
    if (pointInPolygon(occCentroid, candidate)) return true;
    // Inset sample points (70% toward centroid) catch partial overlaps
    // without rejecting merely adjacent lots.
    for (const p of candidate) {
      const inset = {
        lng: candCentroid.lng + (p.lng - candCentroid.lng) * 0.7,
        lat: candCentroid.lat + (p.lat - candCentroid.lat) * 0.7,
      };
      if (pointInPolygon(inset, occ)) return true;
    }
  }
  return false;
}

function greenFraction(priorities: SubdividePriorities): number {
  let g = 0.08;
  if (priorities.moreGreen) g += 0.1;
  if (priorities.moreLots) g -= 0.04;
  return Math.max(0.04, Math.min(0.28, g));
}

function drainageFraction(priorities: SubdividePriorities): number {
  let d = 0.05;
  if (priorities.followTerrain) d += 0.02;
  if (priorities.moreLots) d -= 0.01;
  return Math.max(0.03, Math.min(0.12, d));
}

function effectiveTargetAcres(
  lotGoals: SubdivideLotGoals,
  priorities: SubdividePriorities,
): number {
  let t = lotGoals.targetAcres;
  if (priorities.moreLots) t = Math.max(lotGoals.minAcres, t * 0.75);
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

function aspectDownhill(terrain: SubdivideTerrainContext | null): Vec {
  const a = (terrain?.aspectSummary ?? "south").toLowerCase();
  const ordered: Array<[string, Vec]> = [
    ["northeast", { x: 0.707, y: 0.707 }],
    ["northwest", { x: -0.707, y: 0.707 }],
    ["southeast", { x: 0.707, y: -0.707 }],
    ["southwest", { x: -0.707, y: -0.707 }],
    ["north", { x: 0, y: 1 }],
    ["south", { x: 0, y: -1 }],
    ["east", { x: 1, y: 0 }],
    ["west", { x: -1, y: 0 }],
  ];
  for (const [k, v] of ordered) {
    if (a.includes(k)) return v;
  }
  return { x: 0, y: -1 };
}

function polylineLength(pts: Vec[]): number {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += len(sub(pts[i]!, pts[i - 1]!));
  return L;
}

/**
 * Walk a straight sample line across the bbox; return contiguous in-parent
 * centerline segments (handles multi-ring / notched parents).
 */
function traceSegmentsAcrossParent(
  frame: LocalFrame,
  rings: LayoutRingSet,
  origin: Vec,
  dir: Vec,
  extent: number,
  step = 12,
  forbid?: (p: Vec) => boolean,
): Vec[][] {
  const u = norm(dir);
  const segments: Vec[][] = [];
  let cur: Vec[] = [];
  const start = add(origin, scale(u, -extent));
  const steps = Math.ceil((extent * 2) / step) + 1;
  for (let i = 0; i <= steps; i++) {
    const p = add(start, scale(u, i * step));
    const ok =
      localInParent(frame, rings, p) && !(forbid && forbid(p));
    if (ok) {
      cur.push(p);
    } else if (cur.length >= 2) {
      segments.push(cur);
      cur = [];
    } else {
      cur = [];
    }
  }
  if (cur.length >= 2) segments.push(cur);
  return segments;
}

type SiteTerrainAnalysis = {
  terrainAware: boolean;
  downhill: Vec;
  /** Contour-ish direction (perp downhill) for gentler road alignment. */
  contour: Vec;
  drainageCells: Vec[];
  drainageCentroid: Vec | null;
  note: string;
};

/**
 * Coarse spatial terrain read from 3DEP summary (aspect + slope bands).
 * Does not use MapLibre relief exaggeration. When terrain is missing, returns
 * a basic southern bias and terrainAware=false.
 */
function analyzeSiteTerrain(
  frame: LocalFrame,
  rings: LayoutRingSet,
  box: { minX: number; maxX: number; minY: number; maxY: number },
  terrain: SubdivideTerrainContext | null,
): SiteTerrainAnalysis {
  const downhill = norm(aspectDownhill(terrain));
  const contour = norm(perp(downhill));
  if (!terrain) {
    return {
      terrainAware: false,
      downhill,
      contour,
      drainageCells: [],
      drainageCentroid: null,
      note: "Basic layout without terrain analysis — 3DEP parcel stats unavailable.",
    };
  }

  const siteW = box.maxX - box.minX;
  const siteH = box.maxY - box.minY;
  const step = Math.max(18, Math.min(siteW, siteH) / 14);
  const scored: Array<{ c: Vec; score: number }> = [];
  for (let x = box.minX + step * 0.5; x < box.maxX; x += step) {
    for (let y = box.minY + step * 0.5; y < box.maxY; y += step) {
      const c = { x, y };
      if (!localInParent(frame, rings, c)) continue;
      // Higher score = further downhill (flow-path proxy from aspect summary).
      const score = c.x * downhill.x + c.y * downhill.y;
      scored.push({ c, score });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  // Steeper sites reserve a larger downhill share for drainage corridors.
  const frac =
    terrain.meanSlopePct >= 8 ? 0.2 : terrain.meanSlopePct >= 4 ? 0.16 : 0.12;
  const take = Math.max(3, Math.floor(scored.length * frac));
  const drainageCells = scored.slice(0, take).map((s) => s.c);
  let drainageCentroid: Vec | null = null;
  if (drainageCells.length) {
    drainageCentroid = {
      x: drainageCells.reduce((s, p) => s + p.x, 0) / drainageCells.length,
      y: drainageCells.reduce((s, p) => s + p.y, 0) / drainageCells.length,
    };
  }
  return {
    terrainAware: true,
    downhill,
    contour,
    drainageCells,
    drainageCentroid,
    note: `3DEP Calculated terrain used (mean slope ~${terrain.meanSlopePct.toFixed(1)}%, aspect ${terrain.aspectSummary}). Visual Relief exaggeration not used.`,
  };
}

function inDrainageCorridor(
  analysis: SiteTerrainAnalysis,
  p: Vec,
  radiusM: number,
): boolean {
  if (!analysis.drainageCells.length) return false;
  const r2 = radiusM * radiusM;
  for (const c of analysis.drainageCells) {
    const dx = p.x - c.x;
    const dy = p.y - c.y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

/**
 * Connected road network from a chosen entrance, clipped to the parent.
 * Terrain-aware: aisle direction blends toward contour; segments skip the
 * downhill drainage corridor. Basic (no 3DEP): covers the site from the
 * entrance edge without claiming terrain analysis.
 */
function buildConnectedRoadNetwork(
  frame: LocalFrame,
  rings: LayoutRingSet,
  box: { minX: number; maxX: number; minY: number; maxY: number },
  entrance: Vec,
  inward: Vec,
  edgeDir: Vec,
  lotDepthM: number,
  rowWidthM: number,
  priorities: SubdividePriorities,
  analysis: SiteTerrainAnalysis,
): Vec[][] {
  const siteW = box.maxX - box.minX;
  const siteH = box.maxY - box.minY;
  const siteDiag = Math.hypot(siteW, siteH);
  const corridorR =
    Math.max(20, Math.min(siteW, siteH) * 0.11) *
    (priorities.followTerrain ? 1.15 : analysis.terrainAware ? 0.9 : 0.4);
  const forbid =
    analysis.terrainAware
      ? (p: Vec) => inDrainageCorridor(analysis, p, corridorR)
      : undefined;

  // Match layout_v1 aisle orientation (#370), then optionally blend to contour.
  let aisleDir = norm(inward);
  if (Math.abs(aisleDir.x * edgeDir.x + aisleDir.y * edgeDir.y) > 0.85) {
    aisleDir = perp(edgeDir);
  }
  const elongated =
    Math.max(siteW, siteH) / Math.max(1, Math.min(siteW, siteH));
  if (elongated > 1.35) {
    aisleDir = siteW >= siteH ? { x: 1, y: 0 } : { x: 0, y: 1 };
  }
  if (analysis.terrainAware) {
    const blend = priorities.followTerrain ? 0.7 : 0.3;
    const blended = norm({
      x: aisleDir.x * (1 - blend) + analysis.contour.x * blend,
      y: aisleDir.y * (1 - blend) + analysis.contour.y * blend,
    });
    // Keep travel into the site from the entrance.
    aisleDir =
      blended.x * inward.x + blended.y * inward.y >= 0
        ? blended
        : scale(blended, -1);
  }

  const roads: Vec[][] = [];
  const pushUnique = (seg: Vec[]) => {
    if (seg.length < 2) return;
    const a = seg[0]!;
    const b = seg[seg.length - 1]!;
    const dup = roads.some((r) => {
      const ra = r[0]!;
      const rb = r[r.length - 1]!;
      return (
        (len(sub(ra, a)) < 8 && len(sub(rb, b)) < 8) ||
        (len(sub(ra, b)) < 8 && len(sub(rb, a)) < 8)
      );
    });
    if (!dup) roads.push(seg);
  };

  // Site-covering aisles + connectors (clipped; drainage corridor skipped).
  let aisleSpacing =
    lotDepthM * 2 + rowWidthM + (priorities.moreLots ? 8 : 18);
  if (priorities.lessRoad) aisleSpacing *= 1.45;
  if (analysis.terrainAware && priorities.followTerrain) aisleSpacing *= 1.12;
  aisleSpacing = Math.max(rowWidthM + 40, Math.min(aisleSpacing, 220));

  const crossSpacing = priorities.lessRoad
    ? Math.max(120, aisleSpacing * 1.6)
    : priorities.moreLots
      ? Math.max(70, aisleSpacing * 0.85)
      : Math.max(90, aisleSpacing * 1.1);

  const across = norm(perp(aisleDir));
  const extent = siteDiag * 0.65;
  const center = {
    x: (box.minX + box.maxX) / 2,
    y: (box.minY + box.maxY) / 2,
  };

  const aisleReach = Math.max(siteW, siteH) * 0.55;
  for (let o = -aisleReach; o <= aisleReach + 1; o += aisleSpacing) {
    const origin = add(center, scale(across, o));
    for (const seg of traceSegmentsAcrossParent(
      frame,
      rings,
      origin,
      aisleDir,
      extent,
      12,
      forbid,
    )) {
      pushUnique(seg);
    }
  }

  const crossReach = Math.max(siteW, siteH) * 0.55;
  for (let o = -crossReach; o <= crossReach + 1; o += crossSpacing) {
    const origin = add(center, scale(aisleDir, o));
    for (const seg of traceSegmentsAcrossParent(
      frame,
      rings,
      origin,
      across,
      extent,
      12,
      forbid,
    )) {
      if (polylineLength(seg) >= Math.min(40, aisleSpacing * 0.35)) {
        pushUnique(seg);
      }
    }
  }

  // Entrance stub into the network (highway edge ≠ automatic legal access).
  const nearest = nearestOnRoads(roads, entrance);
  if (nearest && len(sub(nearest.p, entrance)) > 6) {
    const stub = spineFromEntrance(
      frame,
      rings,
      entrance,
      norm(sub(nearest.p, entrance)),
      len(sub(nearest.p, entrance)) + 8,
      8,
    );
    if (stub.length >= 2) roads.unshift(stub);
  } else if (roads.length === 0) {
    const spineBudget =
      Math.min(siteDiag * 0.72, Math.max(siteW, siteH) * 0.85) *
      (priorities.lessRoad ? 0.75 : 1);
    const primary = spineFromEntrance(
      frame,
      rings,
      entrance,
      aisleDir,
      spineBudget,
    );
    if (primary.length >= 2) pushUnique(primary);
  }

  return roads;
}

/** Nearest point on any road polyline to a query point. */
function nearestOnRoads(
  roads: Vec[][],
  q: Vec,
): { p: Vec; roadIdx: number } | null {
  let best: { p: Vec; roadIdx: number; d: number } | null = null;
  for (let ri = 0; ri < roads.length; ri++) {
    const cl = roads[ri]!;
    for (let i = 0; i < cl.length - 1; i++) {
      const a = cl[i]!;
      const b = cl[i + 1]!;
      const ab = sub(b, a);
      const ab2 = ab.x * ab.x + ab.y * ab.y;
      let t = ab2 < 1e-9 ? 0 : (sub(q, a).x * ab.x + sub(q, a).y * ab.y) / ab2;
      t = Math.max(0, Math.min(1, t));
      const p = add(a, scale(ab, t));
      const d = len(sub(q, p));
      if (!best || d < best.d) best = { p, roadIdx: ri, d };
    }
  }
  return best ? { p: best.p, roadIdx: best.roadIdx } : null;
}

/**
 * Build coordinated layout features for one alternative.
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
    mappedRoads = null,
    preferredEntrance = null,
  } = args;

  const assumptions: string[] = [];
  const gaps: string[] = [];
  assumptions.push(
    `ROW width ${rowWidthFt} ft is a planning Assumption — not county road acceptance.`,
  );
  assumptions.push(
    "Lots are clipped to stay inside the selected parent boundary — concept sketch, not a survey or plat.",
  );
  assumptions.push(
    "Mapped frontage and proposed entrances are not verified legal access.",
  );

  const frameOrNull = makeFrame(rings);
  if (!frameOrNull || !rings.length) {
    return {
      features: [],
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
      unallocatedAcres: parentAcres,
      assumptions,
      gaps: ["Parent geometry missing or invalid."],
    };
  }
  const frame: LocalFrame = frameOrNull;

  const ringsL = rings.map((r) => ringLocal(frame, r));
  const box = bboxLocal(ringsL);
  const siteW = box.maxX - box.minX;
  const siteH = box.maxY - box.minY;
  const siteDiag = Math.hypot(siteW, siteH);
  const center = centroidLocal(ringsL);

  // Terrain / drainage analysis BEFORE roads and lots.
  const terrainAnalysis = analyzeSiteTerrain(frame, rings, box, terrain);
  if (terrainAnalysis.terrainAware) {
    assumptions.push(terrainAnalysis.note);
  } else {
    gaps.push(terrainAnalysis.note);
  }

  // Candidate frontage edges (longest first) — prefer edges near mapped roads.
  const edgeCandidates: Array<{ a: Vec; b: Vec; length: number }> = [];
  for (const ring of ringsL) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % ring.length]!;
      const L = len(sub(b, a));
      if (L >= 20) edgeCandidates.push({ a, b, length: L });
    }
  }
  edgeCandidates.sort((a, b) => b.length - a.length);

  let frontage = edgeCandidates[0] ?? longestEdgeLocal(ringsL);
  let frontageHonesty: SubdivideHonestyTag = "Assumption";
  const userEdge =
    commercial.frontage != null
      ? {
          a: toLocal(frame, {
            lat: commercial.frontage.a.lat,
            lng: commercial.frontage.a.lng,
          }),
          b: toLocal(frame, {
            lat: commercial.frontage.b.lat,
            lng: commercial.frontage.b.lng,
          }),
          length: 0,
        }
      : null;
  if (userEdge) {
    userEdge.length = len(sub(userEdge.b, userEdge.a));
    if (userEdge.length >= 5) {
      frontage = userEdge;
      frontageHonesty =
        commercial.mode === "frontage" ? "Observed" : "Assumption";
      assumptions.push(
        "Entrance uses the user-picked frontage segment — still proposed, not a driveway permit.",
      );
    }
  } else if (preferredEntrance) {
    const pref = toLocal(frame, {
      lat: preferredEntrance.lat,
      lng: preferredEntrance.lng,
    });
    let best: { a: Vec; b: Vec; length: number; d: number } | null = null;
    for (const e of edgeCandidates) {
      const mid = scale(add(e.a, e.b), 0.5);
      const d = len(sub(mid, pref));
      if (!best || d < best.d) best = { ...e, d };
    }
    if (best) {
      frontage = { a: best.a, b: best.b, length: best.length };
      frontageHonesty = "Assumption";
      assumptions.push(
        "Entrance biased to the user-chosen access point — proposed, not verified legal access.",
      );
    }
  } else if (mappedRoads && mappedRoads.roads.length > 0) {
    // Prefer a long edge when mapped corridor frontage exists (highway ≠ automatic entrance).
    frontage = edgeCandidates[0] ?? frontage;
    frontageHonesty = "Observed";
    assumptions.push(
      `Mapped corridor frontage Observed (~${Math.round(mappedRoads.totalApproxFrontageFt)} ft: ${mappedRoads.roads
        .slice(0, 2)
        .map((r) => r.routeId)
        .join(", ")}) — a nearby highway is not automatically an available entrance.`,
    );
  } else if (goal === "mixed" || goal === "commercial") {
    assumptions.push(
      "Commercial frontage uses a long parent edge (Assumption) — not a driveway permit.",
    );
  }

  if (!frontage || frontage.length < 5) {
    gaps.push("Could not derive a frontage edge.");
    return {
      features: [],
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
      unallocatedAcres: parentAcres,
      assumptions,
      gaps,
    };
  }

  const edgeDir = norm(sub(frontage.b, frontage.a));
  const edgeMid = scale(add(frontage.a, frontage.b), 0.5);
  // Inward = toward centroid from edge mid
  let inward = norm(sub(center, edgeMid));
  // If nearly parallel to edge, flip using perp of edge toward center
  if (Math.abs(inward.x * edgeDir.x + inward.y * edgeDir.y) > 0.92) {
    const n = perp(edgeDir);
    inward =
      n.x * (center.x - edgeMid.x) + n.y * (center.y - edgeMid.y) >= 0
        ? n
        : scale(n, -1);
  }

  const rowWidthM = rowWidthFt * 0.3048;
  const halfRow = rowWidthM / 2;
  const targetAcres = effectiveTargetAcres(lotGoals, priorities);
  const lotDepthM = Math.sqrt(Math.max(targetAcres, 0.25) * SQ_M_PER_ACRE);
  // Prefer wider frontage for rural lots; depth ≈ lotDepth, frontage = acres*4046/depth
  const lotFrontageM = Math.max(
    24,
    Math.min(120, (targetAcres * SQ_M_PER_ACRE) / Math.max(30, lotDepthM * 0.85)),
  );
  const lotDepthUse = (targetAcres * SQ_M_PER_ACRE) / lotFrontageM;

  // Roads after terrain analysis — connected from entrance; avoid drainage corridor.
  const roads: Vec[][] = buildConnectedRoadNetwork(
    frame,
    rings,
    box,
    edgeMid,
    inward,
    edgeDir,
    lotDepthUse,
    rowWidthM,
    priorities,
    terrainAnalysis,
  );

  if (roads.length === 0) {
    const spineBudget =
      Math.min(siteDiag * 0.72, Math.max(siteW, siteH) * 0.85) *
      (priorities.lessRoad ? 0.75 : 1);
    const primary = spineFromEntrance(
      frame,
      rings,
      edgeMid,
      inward,
      spineBudget,
    );
    if (primary.length >= 2) roads.push(primary);
  }

  // Flag unresolved drainage crossings (road points that still enter corridor).
  if (terrainAnalysis.terrainAware && terrainAnalysis.drainageCells.length) {
    const corridorR = Math.max(22, Math.min(siteW, siteH) * 0.12);
    let crossingHits = 0;
    for (const cl of roads) {
      for (const p of cl) {
        if (inDrainageCorridor(terrainAnalysis, p, corridorR * 0.7)) {
          crossingHits += 1;
        }
      }
    }
    if (crossingHits > 4) {
      gaps.push(
        `Proposed roads approach a potential drainage corridor (${crossingHits} sample hits) — crossing design Unresolved (not ordinary road surface).`,
      );
    }
  }

  const features: SubdivideConceptFeature[] = [];
  const occupied: LatLng[][] = [];

  // Entrance markers first
  const entranceLL = toLatLng(frame, edgeMid);
  features.push(
    lineFeature(
      [toLatLng(frame, frontage.a), toLatLng(frame, frontage.b)],
      {
        kind: "entrance",
        id: "frontage-edge",
        label: "Frontage edge (≠ legal access)",
        acres: 0,
        honesty: frontageHonesty,
        altId,
      },
    ),
  );
  features.push(
    pointFeature(entranceLL, {
      kind: "entrance",
      id: "entrance-proposed",
      label: "Proposed entrance (not verified)",
      acres: 0,
      honesty: "Assumption",
      altId,
    }),
  );

  // Commercial strip along frontage before ROW occupy (roads still connect from entrance)
  let commercialAcres = 0;
  let commercialLotCount = 0;
  const commercialTarget = resolveCommercialAcres(
    parentAcres,
    goal,
    commercial,
  );
  if (commercialTarget > 0) {
    let placed = false;
    const edgesToTry =
      frontageHonesty === "Observed" && frontage
        ? [frontage]
        : edgeCandidates.slice(0, 8);
    for (const edge of edgesToTry) {
      const eDir = norm(sub(edge.b, edge.a));
      const mid = scale(add(edge.a, edge.b), 0.5);
      let inDir = norm(sub(center, mid));
      if (Math.abs(inDir.x * eDir.x + inDir.y * eDir.y) > 0.92) {
        const n = perp(eDir);
        inDir =
          n.x * (center.x - mid.x) + n.y * (center.y - mid.y) >= 0
            ? n
            : scale(n, -1);
      }
      const maxDepth = Math.min(
        siteDiag * 0.35,
        Math.max(
          28,
          (commercialTarget * SQ_M_PER_ACRE) / Math.max(20, edge.length),
        ),
      );
      for (const depthM of [
        maxDepth,
        maxDepth * 0.7,
        maxDepth * 0.5,
        36,
        24,
        16,
      ]) {
        const inset = Math.min(14, edge.length * 0.06);
        const a = add(edge.a, scale(eDir, inset));
        const b = add(edge.b, scale(eDir, -inset));
        // Keep strip shorter than full edge when needed
        for (const spanFrac of [1, 0.7, 0.5]) {
          const span = edge.length * spanFrac - inset * 2;
          if (span < 24) continue;
          const a2 = a;
          const b2 = add(a, scale(eDir, span));
          const stripLocal = [
            add(a2, scale(inDir, 3)),
            add(b2, scale(inDir, 3)),
            add(b2, scale(inDir, depthM)),
            add(a2, scale(inDir, depthM)),
          ];
          const stripLL = stripLocal.map((p) => toLatLng(frame, p));
          if (!allCornersInside(rings, stripLL)) continue;
          const acres = acresOfRing(stripLL);
          if (acres < 0.25) continue;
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
          occupied.push(stripLL);
          placed = true;
          break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
    if (!placed) {
      gaps.push(
        "Commercial frontage strip could not fit fully inside parent — skipped rather than overhang.",
      );
    }
  }

  // Road centerlines + ROW polygons
  let roadLengthM = 0;
  let roadRowAcres = 0;
  let roadN = 0;
  for (const cl of roads) {
    if (cl.length < 2) continue;
    roadN += 1;
    roadLengthM += polylineLength(cl);
    const latlngCl = cl.map((p) => toLatLng(frame, p));
    features.push(
      lineFeature(latlngCl, {
        kind: "road",
        id: `RD${roadN}`,
        label: `Proposed road ${roadN}`,
        acres: 0,
        honesty: "Assumption",
        altId,
      }),
    );
    const buf = bufferPolyline(cl, halfRow);
    if (buf) {
      const bufLL = buf.map((p) => toLatLng(frame, p));
      if (allCornersInside(rings, bufLL)) {
        const acres = acresOfRing(bufLL);
        roadRowAcres += acres;
        features.push(
          polyFeature(bufLL, {
            kind: "road",
            id: `ROW${roadN}`,
            label: `Proposed ROW ${roadN} · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Assumption",
            altId,
          }),
        );
        occupied.push(bufLL);
      } else {
        // Approximate ROW acres from length×width; keep a slim occupancy
        // band so lots do not sit on the centerline (no invalid filler poly).
        const approxAc =
          (polylineLength(cl) * rowWidthM) / SQ_M_PER_ACRE;
        roadRowAcres += approxAc;
        const slim = bufferPolyline(cl, Math.max(3, halfRow * 0.55));
        if (slim) {
          const slimLL = slim.map((p) => toLatLng(frame, p));
          const inside = slimLL.filter((p) => pointInAny(rings, p));
          if (inside.length >= 4) {
            // Occupancy only — do not render a corner-clipped polygon.
            occupied.push(inside);
          }
        }
      }
    }
  }

  function collectPocketCandidates(
    bias: Vec,
    avoid: LatLng[][],
  ): Array<{ c: Vec; score: number }> {
    const scores: Array<{ c: Vec; score: number }> = [];
    const step = Math.max(16, Math.min(siteW, siteH) / 10);
    for (let x = box.minX + step * 0.5; x < box.maxX; x += step) {
      for (let y = box.minY + step * 0.5; y < box.maxY; y += step) {
        const c = { x, y };
        if (!localInParent(frame, rings, c)) continue;
        const probe = [
          { x: c.x - 8, y: c.y - 8 },
          { x: c.x + 8, y: c.y - 8 },
          { x: c.x + 8, y: c.y + 8 },
          { x: c.x - 8, y: c.y + 8 },
        ].map((p) => toLatLng(frame, p));
        if (ringsOverlapLots(probe, avoid, frame)) continue;
        const score = c.x * bias.x + c.y * bias.y;
        scores.push({ c, score });
      }
    }
    scores.sort((a, b) => b.score - a.score);
    return scores;
  }

  function tryPocketAt(
    c: Vec,
    targetAcres: number,
    avoid: LatLng[][],
  ): LatLng[] | null {
    const side = Math.sqrt(Math.max(targetAcres, 0.35) * SQ_M_PER_ACRE);
    for (let scaleN = 1; scaleN >= 0.35; scaleN -= 0.08) {
      const h = (side / 2) * scaleN;
      const rect = [
        { x: c.x - h, y: c.y - h },
        { x: c.x + h, y: c.y - h },
        { x: c.x + h, y: c.y + h },
        { x: c.x - h, y: c.y + h },
      ].map((p) => toLatLng(frame, p));
      if (!allCornersInside(rings, rect)) continue;
      if (ringsOverlapLots(rect, avoid, frame)) continue;
      return rect;
    }
    return null;
  }

  function placeReservePockets(
    kind: "green" | "drainage_reservation",
    bias: Vec,
    targetAcres: number,
    idPrefix: string,
    honesty: SubdivideHonestyTag,
    maxPockets: number,
  ): number {
    let placedAcres = 0;
    let n = features.filter((f) => f.properties.kind === kind).length;
    const startN = n;
    const candidates = collectPocketCandidates(bias, occupied);
    for (const { c } of candidates) {
      if (
        placedAcres >= targetAcres * 0.92 ||
        n - startN >= maxPockets
      ) {
        break;
      }
      const remain = Math.max(0.35, targetAcres - placedAcres);
      const ok = tryPocketAt(c, remain, occupied);
      if (!ok) continue;
      const acres = acresOfRing(ok);
      if (acres < 0.25) continue;
      n += 1;
      placedAcres += acres;
      const label =
        kind === "green"
          ? n === 1
            ? `Green space · ${acres.toFixed(2)} ac`
            : `Green space ${n} · ${acres.toFixed(2)} ac`
          : n === 1
            ? `Potential drainage area · ${acres.toFixed(2)} ac`
            : `Potential drainage area ${n} · ${acres.toFixed(2)} ac`;
      features.push(
        polyFeature(ok, {
          kind,
          id: `${idPrefix}${n}`,
          label,
          acres: Number(acres.toFixed(4)),
          honesty,
          altId,
        }),
      );
      occupied.push(ok);
    }
    return placedAcres;
  }

  // Drainage reservation from terrain analysis (downhill / flow-path cluster) —
  // not a sized retention pond. Prefer analyzed cells over a random pocket.
  const drainTarget = parentAcres * drainageFraction(priorities);
  let drainageAcres = 0;
  {
    const seeds =
      terrainAnalysis.drainageCells.length > 0
        ? terrainAnalysis.drainageCells
        : terrainAnalysis.drainageCentroid
          ? [terrainAnalysis.drainageCentroid]
          : [];
    if (seeds.length) {
      const candidates = seeds.map((c) => ({
        c,
        score: c.x * terrainAnalysis.downhill.x + c.y * terrainAnalysis.downhill.y,
      }));
      candidates.sort((a, b) => b.score - a.score);
      let n = 0;
      for (const { c } of candidates) {
        if (drainageAcres >= drainTarget * 0.92 || n >= 2) break;
        const remain = Math.max(0.35, drainTarget - drainageAcres);
        const ok = tryPocketAt(c, remain, occupied);
        if (!ok) continue;
        const acres = acresOfRing(ok);
        if (acres < 0.25) continue;
        // Reject pockets that sit on a road centerline.
        const cLocal = ok.map((p) => toLocal(frame, p));
        const mid = {
          x: cLocal.reduce((s, p) => s + p.x, 0) / cLocal.length,
          y: cLocal.reduce((s, p) => s + p.y, 0) / cLocal.length,
        };
        let onRoad = false;
        for (const road of roads) {
          for (let i = 0; i < road.length - 1; i++) {
            if (distPointSeg(mid, road[i]!, road[i + 1]!) < halfRow + 4) {
              onRoad = true;
              break;
            }
          }
          if (onRoad) break;
        }
        if (onRoad) continue;
        n += 1;
        drainageAcres += acres;
        features.push(
          polyFeature(ok, {
            kind: "drainage_reservation",
            id: `D${n}`,
            label:
              n === 1
                ? `Potential drainage area · ${acres.toFixed(2)} ac`
                : `Potential drainage area ${n} · ${acres.toFixed(2)} ac`,
            acres: Number(acres.toFixed(4)),
            honesty: "Unresolved",
            altId,
          }),
        );
        occupied.push(ok);
      }
    }
    if (drainageAcres <= 0) {
      drainageAcres = placeReservePockets(
        "drainage_reservation",
        terrainAnalysis.downhill,
        drainTarget,
        "D",
        "Unresolved",
        priorities.followTerrain || terrainAnalysis.terrainAware ? 2 : 1,
      );
    }
  }
  if (drainageAcres <= 0) {
    gaps.push("Potential drainage area could not fit inside parent.");
  } else if (!terrainAnalysis.terrainAware) {
    assumptions.push(
      "Potential drainage area placed with a basic downhill assumption — not a designed retention pond.",
    );
  } else {
    assumptions.push(
      "Potential drainage area follows 3DEP downhill / flow-path cluster — not a designed retention pond or volume.",
    );
  }

  // Green reservation — uphill / opposite bias (before lots so parks are reserved)
  const greenTarget = parentAcres * greenFraction(priorities);
  let greenAcres = placeReservePockets(
    "green",
    scale(terrainAnalysis.downhill, -1),
    greenTarget,
    "G",
    "Assumption",
    priorities.moreGreen ? 3 : 2,
  );

  // Residential lots along roads (cumulative distance — segments are short steps)
  const resLots: { ring: LatLng[]; acres: number }[] = [];
  const minAcres = lotGoals.minAcres;

  function pointAlongPolyline(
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

  if (goal !== "commercial") {
    const gap = priorities.moreLots ? 2 : 4;
    const curb = halfRow + 2;
    for (const cl of roads) {
      if (cl.length < 2) continue;
      const total = polylineLength(cl);
      // Skip a half-lot near entrance / tip so lots don't overhang ends
      let cursor = lotFrontageM * 0.12;
      while (cursor + lotFrontageM <= total - lotFrontageM * 0.08) {
        const at = pointAlongPolyline(cl, cursor);
        if (!at) break;
        const along = at.along;
        const across = norm(perp(along));
        for (const side of [1, -1] as const) {
          const lotOrigin = add(at.p, scale(across, curb * side));
          const cornersL = rectAlong(
            lotOrigin,
            along,
            across,
            lotFrontageM,
            lotDepthUse,
            side,
          );
          const corners = cornersL.map((p) => toLatLng(frame, p));
          if (!allCornersInside(rings, corners)) continue;
          if (ringsOverlapLots(corners, occupied, frame)) continue;
          // Reject lots that sit on a road centerline
          const lotC = {
            x: cornersL.reduce((s, p) => s + p.x, 0) / cornersL.length,
            y: cornersL.reduce((s, p) => s + p.y, 0) / cornersL.length,
          };
          let onRoad = false;
          for (const road of roads) {
            for (let i = 0; i < road.length - 1; i++) {
              if (distPointSeg(lotC, road[i]!, road[i + 1]!) < halfRow * 0.85) {
                onRoad = true;
                break;
              }
            }
            if (onRoad) break;
          }
          if (onRoad) continue;
          const acres = acresOfRing(corners);
          if (acres + 1e-6 < minAcres * 0.85) continue;
          if (acres > targetAcres * 1.6) continue;
          resLots.push({ ring: corners, acres });
          occupied.push(corners);
        }
        cursor += lotFrontageM + gap;
      }
    }
  }

  // Cap extreme yield for sanity on huge grids
  const maxLots = Math.max(
    4,
    Math.floor((parentAcres * 0.85) / Math.max(minAcres, 0.25)),
  );
  const trimmed = resLots.slice(0, maxLots);
  let rN = 0;
  for (const lot of trimmed) {
    rN += 1;
    features.push(
      polyFeature(lot.ring, {
        kind: "residential_lot",
        id: `R${rN}`,
        label: `R${rN} · ${lot.acres.toFixed(2)} ac`,
        acres: Number(lot.acres.toFixed(4)),
        honesty: "Calculated",
        altId,
      }),
    );
  }

  // Leftover open-space fill — larger cells than lot packing so it reads as
  // open space, not a second grid of proposed lots.
  {
    const usedSoFar =
      trimmed.reduce((s, l) => s + l.acres, 0) +
      commercialAcres +
      roadRowAcres +
      greenAcres +
      drainageAcres;
    const leftover = Math.max(0, parentAcres - usedSoFar);
    const fillTarget = Math.max(
      0,
      leftover - Math.min(2.5, parentAcres * 0.04),
    );
    if (fillTarget > 0.5) {
      const cellAcres = Math.min(
        1.5,
        Math.max(0.55, fillTarget / Math.max(4, Math.ceil(fillTarget / 1.2))),
      );
      const side = Math.sqrt(cellAcres * SQ_M_PER_ACRE);
      const step = side * 0.95;
      let gN = features.filter((f) => f.properties.kind === "green").length;
      let filled = 0;
      for (
        let x = box.minX + side * 0.55;
        x < box.maxX && filled < fillTarget;
        x += step
      ) {
        for (
          let y = box.minY + side * 0.55;
          y < box.maxY && filled < fillTarget;
          y += step
        ) {
          const c = { x, y };
          if (!localInParent(frame, rings, c)) continue;
          if (
            terrainAnalysis.terrainAware &&
            inDrainageCorridor(
              terrainAnalysis,
              c,
              Math.max(18, Math.min(siteW, siteH) * 0.1),
            )
          ) {
            continue;
          }
          const h = side / 2;
          const rectL = [
            { x: c.x - h, y: c.y - h },
            { x: c.x + h, y: c.y - h },
            { x: c.x + h, y: c.y + h },
            { x: c.x - h, y: c.y + h },
          ];
          const rect = rectL.map((p) => toLatLng(frame, p));
          if (!allCornersInside(rings, rect)) continue;
          if (ringsOverlapLots(rect, occupied, frame)) continue;
          const acres = acresOfRing(rect);
          if (acres < 0.35) continue;
          gN += 1;
          filled += acres;
          greenAcres += acres;
          features.push(
            polyFeature(rect, {
              kind: "green",
              id: `G${gN}`,
              label: `Open space · ${acres.toFixed(2)} ac`,
              acres: Number(acres.toFixed(4)),
              honesty: "Assumption",
              altId,
            }),
          );
          occupied.push(rect);
        }
      }
      if (filled > 0.4) {
        assumptions.push(
          "Remaining interior after roads/lots reserved as open-space green (Assumption) — not a park dedication.",
        );
      }
    }
  }

  const resAcresArr = trimmed.map((l) => l.acres);
  const residentialAcres = resAcresArr.reduce((s, a) => s + a, 0);
  const allocated =
    residentialAcres +
    commercialAcres +
    roadRowAcres +
    greenAcres +
    drainageAcres;

  if (trimmed.length === 0 && goal !== "commercial") {
    gaps.push(
      "No residential lots fit along proposed roads inside the parent — try a smaller target lot or less green.",
    );
  }
  gaps.push(
    "Jurisdiction setbacks / min frontage not enforced — lot sketch is not a compliance check.",
  );

  return {
    features,
    residentialLotCount: trimmed.length,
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
  };
}
