/**
 * Subdivide layout_v1 — coordinated concept geometry inside the parent tract.
 *
 * Entrances + connected roads, lots along roads (clipped inside parent),
 * optional commercial frontage strip, green + drainage reservations.
 * Not a plat / not county-approved.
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

  // Candidate frontage edges (longest first) — try each until commercial fits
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
  if (
    commercial.mode === "frontage" &&
    commercial.frontage &&
    (goal === "mixed" || goal === "commercial")
  ) {
    frontage = {
      a: toLocal(frame, {
        lat: commercial.frontage.a.lat,
        lng: commercial.frontage.a.lng,
      }),
      b: toLocal(frame, {
        lat: commercial.frontage.b.lat,
        lng: commercial.frontage.b.lng,
      }),
      length: 0,
    };
    frontage.length = len(sub(frontage.b, frontage.a));
    frontageHonesty = "Observed";
  } else if (goal === "mixed" || goal === "commercial") {
    assumptions.push(
      "Commercial frontage uses a long parent edge (Assumption) — not a driveway permit.",
    );
  }
  void frontageHonesty;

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

  // Road network: primary spine + optional cross streets (no forced cul-de-sacs)
  const elongated = Math.max(siteW, siteH) / Math.max(1, Math.min(siteW, siteH));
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

  const roads: Vec[][] = [];
  if (primary.length >= 2) roads.push(primary);

  // Secondary: along long axis if elongated, else a few cross streets
  const crossCount = priorities.lessRoad
    ? elongated > 1.6
      ? 1
      : 0
    : priorities.moreLots
      ? elongated > 1.4
        ? 3
        : 2
      : elongated > 1.5
        ? 2
        : 1;

  if (primary.length >= 2 && crossCount > 0) {
    const crossDir = norm(perp(inward));
    const span = Math.max(siteW, siteH) * 0.35;
    for (let i = 1; i <= crossCount; i++) {
      const t = i / (crossCount + 1);
      const idx = Math.min(
        primary.length - 1,
        Math.max(1, Math.floor(t * (primary.length - 1))),
      );
      const hinge = primary[idx]!;
      const left: Vec[] = [];
      const right: Vec[] = [];
      let cur = hinge;
      for (let s = 0; s < span; s += 14) {
        const next = add(cur, scale(crossDir, -14));
        if (!localInParent(frame, rings, next)) break;
        left.push(next);
        cur = next;
      }
      cur = hinge;
      for (let s = 0; s < span; s += 14) {
        const next = add(cur, scale(crossDir, 14));
        if (!localInParent(frame, rings, next)) break;
        right.push(next);
        cur = next;
      }
      const cross = [...left.reverse(), hinge, ...right];
      if (cross.length >= 3) roads.push(cross);
    }
  }

  // Follow-terrain: gently bias the primary tip downhill (does not invent cul-de-sacs)
  if (priorities.followTerrain && primary.length >= 4) {
    const down = norm(aspectDownhill(terrain));
    const tip = primary[primary.length - 1]!;
    const nudged = add(tip, scale(down, 18));
    if (localInParent(frame, rings, nudged)) {
      roads[0] = [...primary.slice(0, -1), nudged];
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
      const insideCorners = bufLL.filter((p) => pointInAny(rings, p)).length;
      if (insideCorners >= Math.ceil(bufLL.length * 0.6)) {
        const clipped = bufLL.filter((p) => pointInAny(rings, p));
        if (clipped.length >= 4) {
          const acres = acresOfRing(clipped);
          roadRowAcres += acres;
          features.push(
            polyFeature(clipped, {
              kind: "road",
              id: `ROW${roadN}`,
              label: `Proposed ROW ${roadN} · ${acres.toFixed(2)} ac`,
              acres: Number(acres.toFixed(4)),
              honesty: "Assumption",
              altId,
            }),
          );
          occupied.push(clipped);
        }
      }
    }
  }

  function findReservePocket(
    bias: Vec,
    targetAcres: number,
    avoid: LatLng[][],
  ): LatLng[] | null {
    const side = Math.sqrt(Math.max(targetAcres, 0.4) * SQ_M_PER_ACRE);
    const scores: Array<{ c: Vec; score: number }> = [];
    const step = Math.max(20, Math.min(siteW, siteH) / 8);
    for (let x = box.minX + step * 0.5; x < box.maxX; x += step) {
      for (let y = box.minY + step * 0.5; y < box.maxY; y += step) {
        const c = { x, y };
        if (!localInParent(frame, rings, c)) continue;
        const score = c.x * bias.x + c.y * bias.y;
        scores.push({ c, score });
      }
    }
    scores.sort((a, b) => b.score - a.score);
    for (const { c } of scores.slice(0, 24)) {
      for (let scaleN = 1; scaleN >= 0.4; scaleN -= 0.1) {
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
    }
    return null;
  }

  // Drainage reservation — downhill-biased pocket inside parent
  let drainageAcres = 0;
  const drainTarget = parentAcres * drainageFraction(priorities);
  {
    const down = norm(aspectDownhill(terrain));
    const ok = findReservePocket(down, drainTarget, occupied);
    if (ok) {
      const acres = acresOfRing(ok);
      drainageAcres = acres;
      features.push(
        polyFeature(ok, {
          kind: "drainage_reservation",
          id: "D1",
          label: `Drainage reservation · ${acres.toFixed(2)} ac`,
          acres: Number(acres.toFixed(4)),
          honesty: "Unresolved",
          altId,
        }),
      );
      occupied.push(ok);
    } else {
      gaps.push("Drainage reservation pocket could not fit inside parent.");
    }
  }

  // Green reservation — uphill / opposite bias
  let greenAcres = 0;
  const greenTarget = parentAcres * greenFraction(priorities);
  {
    const up = scale(norm(aspectDownhill(terrain)), -1);
    const ok = findReservePocket(up, greenTarget, occupied);
    if (ok) {
      const acres = acresOfRing(ok);
      greenAcres = acres;
      features.push(
        polyFeature(ok, {
          kind: "green",
          id: "G1",
          label: `Green space · ${acres.toFixed(2)} ac`,
          acres: Number(acres.toFixed(4)),
          honesty: "Assumption",
          altId,
        }),
      );
      occupied.push(ok);
    }
  }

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
    const gap = priorities.moreLots ? 2 : 6;
    const curb = halfRow + 2;
    for (const cl of roads) {
      if (cl.length < 2) continue;
      const total = polylineLength(cl);
      // Skip a half-lot near entrance / tip so lots don't overhang ends
      let cursor = lotFrontageM * 0.15;
      while (cursor + lotFrontageM <= total - lotFrontageM * 0.1) {
        const at = pointAlongPolyline(cl, cursor);
        const atEnd = pointAlongPolyline(cl, cursor + lotFrontageM);
        if (!at || !atEnd) break;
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
  if (!terrain) {
    gaps.push(
      "3DEP parcel terrain unavailable — drainage pocket uses southern/downhill assumption only.",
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
