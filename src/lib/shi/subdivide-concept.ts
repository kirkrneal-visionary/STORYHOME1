/**
 * Stage 4–5 Subdivide concept allocator (concept_alloc_v1).
 *
 * Deterministic land-use sketch from parent geometry + user goals/priorities.
 * Stage 5 wires 3DEP terrain, TxDOT mapped frontage, and NRCS CN hydro status
 * into drainage/results honesty — still does NOT claim county compliance,
 * legal access, or pond volumes from acreage×slope.
 * Label: "Development concept — estimated acreage."
 */

import {
  pointInPolygon,
  polygonAreaSqMeters,
  type LatLng,
} from "@/lib/geo";
import {
  SUBDIVIDE_CONCEPT_LABEL,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";
import type { SubdivideLotGoals } from "@/lib/shi/subdivide-desk";
import type { SubdivideParcelGeometry } from "@/lib/shi/subdivide-desk";
import {
  HYDRO_DEFAULT_ARI_YR,
  HYDRO_DEFAULT_DURATION,
  evaluateSubdivideHydro,
  type SubdivideHydroResult,
} from "@/lib/shi/subdivide-hydro";

export const SUBDIVIDE_CONCEPT_ENGINE = "concept_alloc_v1" as const;

const SQ_M_PER_ACRE = 4046.8564224;
const FT_PER_DEG_LAT = 364000; // approx
const METERS_PER_DEG_LAT = 111_320;

export type SubdivideDevGoal =
  | "residential"
  | "commercial"
  | "mixed";

export type SubdivideCommercialAllocMode = "acres" | "percent" | "frontage";

export type SubdividePriorityId =
  | "moreLots"
  | "lessRoad"
  | "followTerrain"
  | "moreGreen";

export type SubdividePriorities = Record<SubdividePriorityId, boolean>;

export const DEFAULT_SUBDIVIDE_PRIORITIES: SubdividePriorities = {
  moreLots: false,
  lessRoad: false,
  followTerrain: false,
  moreGreen: false,
};

export type SubdivideCommercialAllocation = {
  mode: SubdivideCommercialAllocMode;
  /** Absolute acres when mode=acres */
  acres: number;
  /** 0–100 when mode=percent */
  percent: number;
  /** Mapped frontage segment (≠ legal access) */
  frontage: {
    a: { lng: number; lat: number };
    b: { lng: number; lat: number };
  } | null;
};

export const DEFAULT_SUBDIVIDE_COMMERCIAL: SubdivideCommercialAllocation = {
  mode: "percent",
  acres: 2,
  percent: 15,
  frontage: null,
};

export type SubdivideConceptPresentation = "overview" | "lots" | "constraints";

export type SubdivideConceptKind =
  | "parent"
  | "residential_lot"
  | "commercial_lot"
  | "road"
  | "green"
  | "drainage_reservation"
  | "entrance";

export type SubdivideConceptFeatureProps = {
  kind: SubdivideConceptKind;
  id: string;
  label: string;
  acres: number;
  honesty: SubdivideHonestyTag;
  altId: string;
};

export type SubdivideConceptFeature = {
  type: "Feature";
  geometry:
    | { type: "Polygon"; coordinates: number[][][] }
    | { type: "MultiPolygon"; coordinates: number[][][][] }
    | { type: "LineString"; coordinates: number[][] }
    | { type: "Point"; coordinates: number[] };
  properties: SubdivideConceptFeatureProps;
};

export type SubdivideTerrainContext = {
  source: "usgs-3dep";
  honesty: "Calculated";
  meanSlopePct: number;
  maxSlopePct: number;
  reliefFt: number;
  minFt: number;
  maxFt: number;
  meanFt: number;
  aspectSummary: string;
  /** Explicit: MapLibre relief exaggeration is never an input. */
  visualExaggerationUsed: false;
};

export type SubdivideMappedRoad = {
  routeId: string;
  approxFrontageFt: number;
  aadt: number | null;
};

export type SubdivideRoadsContext = {
  roads: SubdivideMappedRoad[];
  totalApproxFrontageFt: number;
  honesty: "Observed";
  note: string;
};

export type SubdivideHydroSiteInputs = {
  hydgrp: string | null;
  hydgrpHonesty: SubdivideHonestyTag | null;
  nlcdClass: number | null;
  nlcdImperviousPct: number | null;
  nlcdHonesty: SubdivideHonestyTag | null;
  atlasDepthIn: number | null;
  atlasAriYr?: number;
  atlasDuration?: string;
  atlasHonesty: SubdivideHonestyTag | null;
  /** Explicit 0 = no offsite; null = unknown. */
  offsiteAcres: number | null;
  cnOverride?: number | null;
};

export type SubdivideConceptSiteInputs = {
  terrain: SubdivideTerrainContext | null;
  roads: SubdivideRoadsContext | null;
  hydro: SubdivideHydroSiteInputs | null;
};

export type SubdivideConceptSummary = {
  parentAcres: number;
  parentHonesty: SubdivideHonestyTag;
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
  drainageStatus: string;
  drainageHonesty: SubdivideHonestyTag;
  runoffDepthIn: number | null;
  hydroEngine: string | null;
  terrainMeanSlopePct: number | null;
  terrainReliefFt: number | null;
  mappedRoadFrontageFt: number | null;
  unallocatedAcres: number;
  commercialFrontageFt: number | null;
};

export type SubdivideConceptAlternative = {
  id: string;
  title: string;
  priorityEmphasis: string;
  features: SubdivideConceptFeature[];
  summary: SubdivideConceptSummary;
  explanation: string[];
  gaps: string[];
  assumptions: string[];
};

export type SubdivideConceptBundle = {
  engine: typeof SUBDIVIDE_CONCEPT_ENGINE;
  label: typeof SUBDIVIDE_CONCEPT_LABEL;
  generatedAt: string;
  alternatives: SubdivideConceptAlternative[];
};

export type SubdivideConceptParcelInput = {
  source: string;
  propId: string;
  geometry: SubdivideParcelGeometry;
};

type RingSet = LatLng[][];

function ringToLatLng(ring: number[][]): LatLng[] {
  const pts: LatLng[] = [];
  for (const c of ring) {
    const lng = c[0];
    const lat = c[1];
    if (typeof lng === "number" && typeof lat === "number") {
      pts.push({ lat, lng });
    }
  }
  if (
    pts.length > 1 &&
    pts[0].lat === pts[pts.length - 1].lat &&
    pts[0].lng === pts[pts.length - 1].lng
  ) {
    pts.pop();
  }
  return pts;
}

function exteriorRings(geom: SubdivideParcelGeometry): LatLng[][] {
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

function closeRing(ring: LatLng[]): number[][] {
  const coords = ring.map((p) => [p.lng, p.lat] as number[]);
  if (coords.length === 0) return coords;
  const first = coords[0];
  const last = coords[coords.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    coords.push([first[0], first[1]]);
  }
  return coords;
}

function pointInAny(rings: RingSet, p: LatLng): boolean {
  return rings.some((r) => r.length >= 3 && pointInPolygon(p, r));
}

function bboxOf(rings: RingSet): {
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  midLat: number;
} | null {
  let minLng = Infinity;
  let maxLng = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;
  let n = 0;
  for (const ring of rings) {
    for (const p of ring) {
      minLng = Math.min(minLng, p.lng);
      maxLng = Math.max(maxLng, p.lng);
      minLat = Math.min(minLat, p.lat);
      maxLat = Math.max(maxLat, p.lat);
      n++;
    }
  }
  if (!n || !Number.isFinite(minLng)) return null;
  return {
    minLng,
    maxLng,
    minLat,
    maxLat,
    midLat: (minLat + maxLat) / 2,
  };
}

function metersPerDegLng(lat: number): number {
  return METERS_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
}

function longestEdge(rings: RingSet): {
  a: LatLng;
  b: LatLng;
  lengthM: number;
} | null {
  let best: { a: LatLng; b: LatLng; lengthM: number } | null = null;
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % ring.length];
      const midLat = (a.lat + b.lat) / 2;
      const dx = (b.lng - a.lng) * metersPerDegLng(midLat);
      const dy = (b.lat - a.lat) * METERS_PER_DEG_LAT;
      const lengthM = Math.hypot(dx, dy);
      if (!best || lengthM > best.lengthM) best = { a, b, lengthM };
    }
  }
  return best;
}

function distPointToSegmentM(
  p: LatLng,
  a: LatLng,
  b: LatLng,
): number {
  const midLat = (a.lat + b.lat + p.lat) / 3;
  const mx = metersPerDegLng(midLat);
  const ax = a.lng * mx;
  const ay = a.lat * METERS_PER_DEG_LAT;
  const bx = b.lng * mx;
  const by = b.lat * METERS_PER_DEG_LAT;
  const px = p.lng * mx;
  const py = p.lat * METERS_PER_DEG_LAT;
  const abx = bx - ax;
  const aby = by - ay;
  const apx = px - ax;
  const apy = py - ay;
  const ab2 = abx * abx + aby * aby;
  if (ab2 < 1e-6) return Math.hypot(apx, apy);
  let t = (apx * abx + apy * aby) / ab2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function rectPolygon(
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number,
): { type: "Polygon"; coordinates: number[][][] } {
  return {
    type: "Polygon",
    coordinates: [
      [
        [minLng, minLat],
        [maxLng, minLat],
        [maxLng, maxLat],
        [minLng, maxLat],
        [minLng, minLat],
      ],
    ],
  };
}

function acresOfRect(
  minLng: number,
  minLat: number,
  maxLng: number,
  maxLat: number,
): number {
  return (
    polygonAreaSqMeters([
      { lng: minLng, lat: minLat },
      { lng: maxLng, lat: minLat },
      { lng: maxLng, lat: maxLat },
      { lng: minLng, lat: maxLat },
    ]) / SQ_M_PER_ACRE
  );
}

type Cell = {
  i: number;
  j: number;
  minLng: number;
  maxLng: number;
  minLat: number;
  maxLat: number;
  cx: number;
  cy: number;
  acres: number;
  frontageDistM: number;
  /** Normalized 0–1 southness fallback when 3DEP aspect unavailable */
  southness: number;
  /** Higher = preferred drainage cell (downhill bias from 3DEP aspect or south) */
  downhillness: number;
  use: "empty" | "commercial" | "residential" | "green" | "drainage" | "road";
};

/** Unit downhill vector from 3DEP aspect label (Calculated aspect summary). */
export function aspectToDownhillUnit(
  aspectSummary: string | null | undefined,
): { dLng: number; dLat: number } {
  const a = (aspectSummary ?? "south").toLowerCase();
  // Longest tokens first so "southeast" does not match "east".
  const ordered: Array<[string, { dLng: number; dLat: number }]> = [
    ["northeast", { dLng: 0.707, dLat: 0.707 }],
    ["northwest", { dLng: -0.707, dLat: 0.707 }],
    ["southeast", { dLng: 0.707, dLat: -0.707 }],
    ["southwest", { dLng: -0.707, dLat: -0.707 }],
    ["north", { dLng: 0, dLat: 1 }],
    ["south", { dLng: 0, dLat: -1 }],
    ["east", { dLng: 1, dLat: 0 }],
    ["west", { dLng: -1, dLat: 0 }],
  ];
  for (const [k, v] of ordered) {
    if (a.includes(k)) return v;
  }
  return { dLng: 0, dLat: -1 };
}

function resolveCommercialAcres(
  parentAcres: number,
  goal: SubdivideDevGoal,
  commercial: SubdivideCommercialAllocation,
): number {
  if (goal === "residential") return 0;
  if (goal === "commercial") {
    // Leave room for road/green/drainage reservations
    return parentAcres * 0.75;
  }
  if (commercial.mode === "acres") {
    return Math.max(0, Math.min(commercial.acres, parentAcres * 0.8));
  }
  if (commercial.mode === "percent") {
    const pct = Math.max(0, Math.min(100, commercial.percent)) / 100;
    return parentAcres * pct;
  }
  // frontage mode — acreage still needed; depth follows segment; default 15%
  if (commercial.acres > 0) {
    return Math.max(0, Math.min(commercial.acres, parentAcres * 0.8));
  }
  return parentAcres * 0.15;
}

function greenFraction(priorities: SubdividePriorities): number {
  let g = 0.08;
  if (priorities.moreGreen) g += 0.1;
  if (priorities.moreLots) g -= 0.04;
  return Math.max(0.04, Math.min(0.28, g));
}

function drainageFraction(priorities: SubdividePriorities): number {
  // Preliminary reservation only — not hydro-sized
  let d = 0.05;
  if (priorities.followTerrain) d += 0.02;
  if (priorities.moreLots) d -= 0.01;
  return Math.max(0.03, Math.min(0.12, d));
}

function roadFraction(priorities: SubdividePriorities): number {
  let r = 0.1;
  if (priorities.lessRoad) r -= 0.04;
  if (priorities.moreLots) r += 0.02;
  return Math.max(0.04, Math.min(0.16, r));
}

function effectiveTargetAcres(
  lotGoals: SubdivideLotGoals,
  priorities: SubdividePriorities,
): number {
  let t = lotGoals.targetAcres;
  if (priorities.moreLots) t = Math.max(lotGoals.minAcres, t * 0.75);
  return Math.max(lotGoals.minAcres, t);
}

function buildParentFeatures(
  parcels: SubdivideConceptParcelInput[],
  altId: string,
  parentAcres: number,
  honesty: SubdivideHonestyTag,
): SubdivideConceptFeature[] {
  return parcels.map((p, idx) => ({
    type: "Feature" as const,
    geometry: p.geometry,
    properties: {
      kind: "parent" as const,
      id: `parent-${p.source}-${p.propId}`,
      label: idx === 0 ? "Parent tract" : `Parent ${idx + 1}`,
      acres: idx === 0 ? parentAcres : 0,
      honesty,
      altId,
    },
  }));
}

function summarize(
  cells: Cell[],
  parentAcres: number,
  parentHonesty: SubdivideHonestyTag,
  frontageLengthM: number | null,
  rowWidthFt: number,
  hydro: SubdivideHydroResult | null,
  terrain: SubdivideTerrainContext | null,
  roads: SubdivideRoadsContext | null,
): SubdivideConceptSummary {
  const by = (u: Cell["use"]) => cells.filter((c) => c.use === u);
  const sum = (arr: Cell[]) => arr.reduce((s, c) => s + c.acres, 0);
  const res = by("residential");
  const com = by("commercial");
  const road = by("road");
  const green = by("green");
  const drain = by("drainage");
  const allocated = sum(res) + sum(com) + sum(road) + sum(green) + sum(drain);
  const resAcres = res.map((c) => c.acres);
  const roadAcres = sum(road);
  // Approximate centerline length from ROW acres / width
  const rowWidthM = rowWidthFt * 0.3048;
  const roadLengthM =
    rowWidthM > 0 ? (roadAcres * SQ_M_PER_ACRE) / rowWidthM : 0;

  return {
    parentAcres,
    parentHonesty,
    residentialLotCount: res.length,
    residentialAcres: sum(res),
    residentialMinAcres: resAcres.length ? Math.min(...resAcres) : null,
    residentialAvgAcres: resAcres.length
      ? resAcres.reduce((a, b) => a + b, 0) / resAcres.length
      : null,
    residentialMaxAcres: resAcres.length ? Math.max(...resAcres) : null,
    commercialLotCount: com.length,
    commercialAcres: sum(com),
    roadLengthFt: roadLengthM * 3.28084,
    roadRowAcres: roadAcres,
    greenAcres: sum(green),
    drainageReserveAcres: sum(drain),
    drainageStatus:
      hydro?.status ??
      "Preliminary drainage reservation — hydro inputs incomplete; not a sized pond.",
    drainageHonesty: hydro?.honesty ?? "Unresolved",
    runoffDepthIn: hydro?.runoffDepthIn ?? null,
    hydroEngine: hydro?.engine ?? null,
    terrainMeanSlopePct: terrain?.meanSlopePct ?? null,
    terrainReliefFt: terrain?.reliefFt ?? null,
    mappedRoadFrontageFt: roads != null ? roads.totalApproxFrontageFt : null,
    unallocatedAcres: Math.max(0, parentAcres - allocated),
    commercialFrontageFt:
      frontageLengthM != null ? frontageLengthM * 3.28084 : null,
  };
}

function cellsToFeatures(
  cells: Cell[],
  altId: string,
  frontage: { a: LatLng; b: LatLng } | null,
): SubdivideConceptFeature[] {
  const features: SubdivideConceptFeature[] = [];
  let rN = 0;
  let cN = 0;
  let gN = 0;
  let dN = 0;
  let roadN = 0;

  for (const cell of cells) {
    if (cell.use === "empty") continue;
    let kind: SubdivideConceptKind;
    let id: string;
    let label: string;
    let honesty: SubdivideHonestyTag = "Calculated";

    if (cell.use === "residential") {
      rN += 1;
      kind = "residential_lot";
      id = `R${rN}`;
      label = `R${rN}`;
    } else if (cell.use === "commercial") {
      cN += 1;
      kind = "commercial_lot";
      id = `C${cN}`;
      label = `C${cN}`;
    } else if (cell.use === "green") {
      gN += 1;
      kind = "green";
      id = `G${gN}`;
      label = "Green space";
      honesty = "Assumption";
    } else if (cell.use === "drainage") {
      dN += 1;
      kind = "drainage_reservation";
      id = `D${dN}`;
      label = "Drainage reservation";
      honesty = "Unresolved";
    } else {
      roadN += 1;
      kind = "road";
      id = `RD${roadN}`;
      label = "Proposed ROW";
      honesty = "Assumption";
    }

    features.push({
      type: "Feature",
      geometry: rectPolygon(
        cell.minLng,
        cell.minLat,
        cell.maxLng,
        cell.maxLat,
      ),
      properties: {
        kind,
        id,
        label: `${label} · ${cell.acres.toFixed(2)} ac`,
        acres: Number(cell.acres.toFixed(4)),
        honesty,
        altId,
      },
    });
  }

  if (frontage) {
    features.push({
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [
          [frontage.a.lng, frontage.a.lat],
          [frontage.b.lng, frontage.b.lat],
        ],
      },
      properties: {
        kind: "entrance",
        id: "frontage-mapped",
        label: "Mapped frontage (≠ legal access)",
        acres: 0,
        honesty: "Observed",
        altId,
      },
    });
    const mid = {
      lng: (frontage.a.lng + frontage.b.lng) / 2,
      lat: (frontage.a.lat + frontage.b.lat) / 2,
    };
    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [mid.lng, mid.lat],
      },
      properties: {
        kind: "entrance",
        id: "entrance-proposed",
        label: "Proposed entrance (not verified)",
        acres: 0,
        honesty: "Assumption",
        altId,
      },
    });
  }

  return features;
}

function buildExplanation(
  goal: SubdivideDevGoal,
  summary: SubdivideConceptSummary,
  priorities: SubdividePriorities,
  commercial: SubdivideCommercialAllocation,
  emphasis: string,
  terrain: SubdivideTerrainContext | null,
  roads: SubdivideRoadsContext | null,
  hydro: SubdivideHydroResult | null,
): string[] {
  const lines: string[] = [];
  lines.push(
    `Development goal: ${goal}. Alternative emphasis: ${emphasis}.`,
  );
  if (summary.commercialLotCount > 0) {
    const how =
      commercial.mode === "frontage"
        ? "along the mapped frontage segment (mapped frontage ≠ legal access)"
        : commercial.mode === "acres"
          ? `to meet the ${commercial.acres} ac commercial target`
          : `to meet the ${commercial.percent}% commercial share`;
    lines.push(
      `Commercial: ${summary.commercialLotCount} sketch lot(s), ${summary.commercialAcres.toFixed(2)} ac ${how}.`,
    );
  } else if (goal === "residential") {
    lines.push("No commercial allocation — residential goal.");
  }
  if (summary.residentialLotCount > 0) {
    lines.push(
      `Residential: ${summary.residentialLotCount} sketch lot(s), ${summary.residentialAcres.toFixed(2)} ac total (avg ${summary.residentialAvgAcres?.toFixed(2) ?? "—"} ac).`,
    );
  } else {
    lines.push(
      "Residential: no lots fit after reservations — target/min lot or commercial share may be too large.",
    );
  }
  lines.push(
    `Roads: ~${Math.round(summary.roadLengthFt).toLocaleString()} ft proposed ROW sketch (${summary.roadRowAcres.toFixed(2)} ac) — width is a planning Assumption, not a county acceptance.`,
  );
  if (roads && roads.roads.length > 0) {
    const names = roads.roads
      .slice(0, 3)
      .map((r) => r.routeId)
      .join(", ");
    lines.push(
      `Mapped TxDOT/corridor frontage (Observed): ~${Math.round(roads.totalApproxFrontageFt).toLocaleString()} ft (${names}${roads.roads.length > 3 ? ",…" : ""}) — mapped ≠ legal access.`,
    );
  }
  lines.push(
    `Green space: ${summary.greenAcres.toFixed(2)} ac reserved${priorities.moreGreen ? " (more green priority)" : ""}.`,
  );
  lines.push(
    `Drainage: ${summary.drainageReserveAcres.toFixed(2)} ac reservation. ${summary.drainageStatus}`,
  );
  if (hydro?.runoffDepthReady && hydro.runoffDepthIn != null) {
    lines.push(
      `NRCS CN runoff depth ${hydro.runoffDepthIn.toFixed(2)} in (CN ${hydro.cn}) — pond volume still Unresolved.`,
    );
  }
  if (terrain) {
    lines.push(
      `Terrain (3DEP Calculated): mean slope ~${terrain.meanSlopePct.toFixed(1)}%, relief ~${Math.round(terrain.reliefFt)} ft, aspect ${terrain.aspectSummary}. Visual exaggeration not used in math.`,
    );
  }
  if (priorities.followTerrain) {
    lines.push(
      terrain
        ? `Follow-terrain priority biased drainage toward the ${terrain.aspectSummary} downhill side of the parent (3DEP aspect proxy — full DEM flow-path network not applied).`
        : "Follow-terrain priority biased the drainage reservation toward the southern side of the parent bbox (proxy only — 3DEP aspect unavailable).",
    );
  }
  if (priorities.lessRoad) {
    lines.push("Less-road priority reduced the ROW sketch fraction.");
  }
  if (priorities.moreLots) {
    lines.push(
      "More-lots priority reduced effective target lot size and green/drainage fractions.",
    );
  }
  if (summary.unallocatedAcres > 0.05) {
    lines.push(
      `Unallocated / edge remainder: ${summary.unallocatedAcres.toFixed(2)} ac (grid cells outside centroid-in-parent filter or leftover).`,
    );
  }
  return lines;
}

function allocateCells(
  cells: Cell[],
  goal: SubdivideDevGoal,
  commercialAcresTarget: number,
  greenAcresTarget: number,
  drainageAcresTarget: number,
  roadAcresTarget: number,
  minLotAcres: number,
): void {
  const sortedByFrontage = [...cells].sort(
    (a, b) => a.frontageDistM - b.frontageDistM,
  );
  const sortedByDownhill = [...cells].sort(
    (a, b) =>
      b.downhillness - a.downhillness || b.frontageDistM - a.frontageDistM,
  );
  const sortedByInterior = [...cells].sort(
    (a, b) => b.frontageDistM - a.frontageDistM,
  );

  const take = (
    ordered: Cell[],
    targetAcres: number,
    use: Cell["use"],
  ) => {
    let got = 0;
    for (const c of ordered) {
      if (got >= targetAcres) break;
      if (c.use !== "empty") continue;
      c.use = use;
      got += c.acres;
    }
  };

  if (goal === "commercial") {
    take(sortedByFrontage, commercialAcresTarget, "commercial");
  } else if (goal === "mixed") {
    take(sortedByFrontage, commercialAcresTarget, "commercial");
  }

  take(sortedByDownhill, drainageAcresTarget, "drainage");
  take(sortedByInterior, greenAcresTarget, "green");

  // Road spine: cells near median frontage distance band
  if (cells.length) {
    const dists = cells.map((c) => c.frontageDistM).sort((a, b) => a - b);
    const median = dists[Math.floor(dists.length / 2)] ?? 0;
    const roadOrdered = [...cells].sort(
      (a, b) =>
        Math.abs(a.frontageDistM - median) - Math.abs(b.frontageDistM - median),
    );
    take(roadOrdered, roadAcresTarget, "road");
  }

  // Remainder → residential if goal allows and cell meets min
  if (goal !== "commercial") {
    for (const c of cells) {
      if (c.use !== "empty") continue;
      if (c.acres + 1e-6 >= minLotAcres * 0.85) {
        c.use = "residential";
      }
    }
  } else {
    // Commercial-only: leftover near frontage also commercial if large enough
    for (const c of sortedByFrontage) {
      if (c.use !== "empty") continue;
      if (c.acres >= minLotAcres * 0.5) c.use = "commercial";
    }
  }
}

/**
 * Build one alternative sketch.
 */
function buildAlternative(opts: {
  id: string;
  title: string;
  emphasis: string;
  parcels: SubdivideConceptParcelInput[];
  rings: RingSet;
  parentAcres: number;
  parentHonesty: SubdivideHonestyTag;
  lotGoals: SubdivideLotGoals;
  goal: SubdivideDevGoal;
  commercial: SubdivideCommercialAllocation;
  priorities: SubdividePriorities;
  rowWidthFt: number;
  site: SubdivideConceptSiteInputs | null;
}): SubdivideConceptAlternative {
  const {
    id,
    title,
    emphasis,
    parcels,
    rings,
    parentAcres,
    parentHonesty,
    lotGoals,
    goal,
    commercial,
    priorities,
    rowWidthFt,
    site,
  } = opts;

  const terrain = site?.terrain ?? null;
  const roads = site?.roads ?? null;
  const hydroInputs = site?.hydro ?? null;

  const hydro = evaluateSubdivideHydro({
    hydgrp: hydroInputs?.hydgrp ?? null,
    hydgrpHonesty: hydroInputs?.hydgrpHonesty ?? null,
    nlcdClass: hydroInputs?.nlcdClass ?? null,
    nlcdImperviousPct: hydroInputs?.nlcdImperviousPct ?? null,
    nlcdHonesty: hydroInputs?.nlcdHonesty ?? null,
    atlasDepthIn: hydroInputs?.atlasDepthIn ?? null,
    atlasAriYr: hydroInputs?.atlasAriYr ?? HYDRO_DEFAULT_ARI_YR,
    atlasDuration: hydroInputs?.atlasDuration ?? HYDRO_DEFAULT_DURATION,
    atlasHonesty: hydroInputs?.atlasHonesty ?? null,
    onsiteAcres: parentAcres,
    offsiteAcres: hydroInputs?.offsiteAcres ?? null,
    cnOverride: hydroInputs?.cnOverride ?? null,
  });

  const gaps: string[] = [];
  const assumptions: string[] = [];
  assumptions.push(
    `ROW width ${rowWidthFt} ft is a planning Assumption (Polk unincorporated snapshot / user-editable later) — not county road acceptance.`,
  );
  assumptions.push(
    "Sketch cells use centroid-in-parent filter; cell edges may extend past CAD boundary — not a survey or plat.",
  );
  assumptions.push(
    "Mapped frontage and proposed entrances are not verified legal access.",
  );
  for (const a of hydro.assumptions) assumptions.push(a);

  const box = bboxOf(rings);
  if (!box) {
    return {
      id,
      title,
      priorityEmphasis: emphasis,
      features: [],
      summary: {
        parentAcres,
        parentHonesty,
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
        drainageStatus: hydro.status,
        drainageHonesty: hydro.honesty,
        runoffDepthIn: hydro.runoffDepthIn,
        hydroEngine: hydro.engine,
        terrainMeanSlopePct: terrain?.meanSlopePct ?? null,
        terrainReliefFt: terrain?.reliefFt ?? null,
        mappedRoadFrontageFt: roads?.totalApproxFrontageFt ?? null,
        unallocatedAcres: parentAcres,
        commercialFrontageFt: null,
      },
      explanation: ["No usable parent geometry."],
      gaps: ["Parent geometry missing or invalid."],
      assumptions,
    };
  }

  let frontage = longestEdge(rings);
  let frontageHonesty: SubdivideHonestyTag = "Assumption";
  if (
    commercial.mode === "frontage" &&
    commercial.frontage &&
    (goal === "mixed" || goal === "commercial")
  ) {
    const a = {
      lat: commercial.frontage.a.lat,
      lng: commercial.frontage.a.lng,
    };
    const b = {
      lat: commercial.frontage.b.lat,
      lng: commercial.frontage.b.lng,
    };
    const midLat = (a.lat + b.lat) / 2;
    const dx = (b.lng - a.lng) * metersPerDegLng(midLat);
    const dy = (b.lat - a.lat) * METERS_PER_DEG_LAT;
    frontage = { a, b, lengthM: Math.hypot(dx, dy) };
    frontageHonesty = "Observed";
  } else if (goal === "mixed" || goal === "commercial") {
    assumptions.push(
      "Commercial frontage uses the longest parent edge (Assumption) — not a driveway permit.",
    );
  }

  if (roads && roads.roads.length > 0) {
    assumptions.push(roads.note);
  } else if (goal === "mixed" || goal === "commercial") {
    gaps.push(
      "TxDOT/corridor mapped frontage not loaded — commercial road-class suitability Unresolved.",
    );
  }

  if (!frontage) {
    gaps.push("Could not derive a frontage edge.");
  }

  const downhill = aspectToDownhillUnit(terrain?.aspectSummary);
  const lngSpan = box.maxLng - box.minLng || 1;
  const latSpan = box.maxLat - box.minLat || 1;

  const targetAcres = effectiveTargetAcres(lotGoals, priorities);
  const mPerLng = metersPerDegLng(box.midLat);
  // Square-ish cell ≈ target acres
  const cellSideM = Math.sqrt(Math.max(targetAcres, 0.25) * SQ_M_PER_ACRE);
  const dLng = cellSideM / mPerLng;
  const dLat = cellSideM / METERS_PER_DEG_LAT;

  const cells: Cell[] = [];
  let i = 0;
  for (let lng = box.minLng; lng < box.maxLng - dLng * 0.25; lng += dLng, i++) {
    let j = 0;
    for (
      let lat = box.minLat;
      lat < box.maxLat - dLat * 0.25;
      lat += dLat,
        j++
    ) {
      const minLng = lng;
      const maxLng = Math.min(lng + dLng, box.maxLng);
      const minLat = lat;
      const maxLat = Math.min(lat + dLat, box.maxLat);
      const cx = (minLng + maxLng) / 2;
      const cy = (minLat + maxLat) / 2;
      if (!pointInAny(rings, { lat: cy, lng: cx })) continue;
      const acres = acresOfRect(minLng, minLat, maxLng, maxLat);
      if (acres < 0.05) continue;
      const frontageDistM = frontage
        ? distPointToSegmentM({ lat: cy, lng: cx }, frontage.a, frontage.b)
        : 0;
      const southness =
        box.maxLat === box.minLat
          ? 0.5
          : (box.maxLat - cy) / (box.maxLat - box.minLat);
      // Normalize cell position in bbox, project onto downhill unit (3DEP aspect).
      const nx = (cx - box.minLng) / lngSpan;
      const ny = (cy - box.minLat) / latSpan;
      const downhillness = terrain
        ? nx * downhill.dLng + ny * downhill.dLat
        : southness;
      cells.push({
        i,
        j,
        minLng,
        maxLng,
        minLat,
        maxLat,
        cx,
        cy,
        acres,
        frontageDistM,
        southness,
        downhillness,
        use: "empty",
      });
    }
  }

  if (cells.length === 0) {
    gaps.push("No centroid-in-parent grid cells — tract may be too narrow for target lot.");
  }

  const commercialAcresTarget = resolveCommercialAcres(
    parentAcres,
    goal,
    commercial,
  );
  const greenAcresTarget = parentAcres * greenFraction(priorities);
  let drainageAcresTarget = parentAcres * drainageFraction(priorities);
  // Slightly enlarge reservation when CN runoff depth is high — still not pond sizing.
  if (hydro.runoffDepthReady && hydro.runoffDepthIn != null && hydro.runoffDepthIn >= 3) {
    drainageAcresTarget = Math.min(
      parentAcres * 0.14,
      drainageAcresTarget * 1.15,
    );
    assumptions.push(
      "Drainage reservation fraction nudged up because Calculated NRCS runoff depth ≥ 3 in — still not a sized pond.",
    );
  }
  const roadAcresTarget = parentAcres * roadFraction(priorities);

  allocateCells(
    cells,
    goal,
    commercialAcresTarget,
    greenAcresTarget,
    drainageAcresTarget,
    roadAcresTarget,
    lotGoals.minAcres,
  );

  if (terrain) {
    assumptions.push(
      "3DEP bare-earth slope/relief/aspect used for planning notes and drainage bias — Mapped elevation, not a survey. Visual exaggeration never enters math.",
    );
    if (terrain.meanSlopePct >= 10) {
      gaps.push(
        `Mean slope ~${terrain.meanSlopePct.toFixed(1)}% — Polk planning snapshot flags grades >10% as needing County approval (Assumption pack; not Archie approval).`,
      );
    }
    gaps.push(
      "Full DEM flow-path / road-grade alignment not applied — aspect-biased drainage cells only.",
    );
  } else {
    gaps.push(
      "3DEP parcel terrain unavailable — follow-terrain uses southern-bbox proxy only.",
    );
  }
  gaps.push(
    "No PostGIS exact union — parent acres from Stage 3 topology Combined calculated when available.",
  );
  gaps.push(
    "Jurisdiction setbacks / min frontage not enforced — lot sketch is not a compliance check.",
  );
  for (const u of hydro.unresolved) {
    if (
      u.code === "time_of_concentration" ||
      u.code === "routing_storage" ||
      u.code === "offsite_catchment"
    ) {
      gaps.push(u.detail);
    } else if (!hydro.runoffDepthReady) {
      gaps.push(u.detail);
    }
  }

  void frontageHonesty;
  void FT_PER_DEG_LAT;

  const summary = summarize(
    cells,
    parentAcres,
    parentHonesty,
    frontage?.lengthM ?? null,
    rowWidthFt,
    hydro,
    terrain,
    roads,
  );

  const features: SubdivideConceptFeature[] = [
    ...buildParentFeatures(parcels, id, parentAcres, parentHonesty),
    ...cellsToFeatures(
      cells,
      id,
      frontage ? { a: frontage.a, b: frontage.b } : null,
    ),
  ];

  return {
    id,
    title,
    priorityEmphasis: emphasis,
    features,
    summary,
    explanation: buildExplanation(
      goal,
      summary,
      priorities,
      commercial,
      emphasis,
      terrain,
      roads,
      hydro,
    ),
    gaps,
    assumptions,
  };
}

export type GenerateSubdivideConceptsArgs = {
  parcels: SubdivideConceptParcelInput[];
  /** Combined calculated acres from topology; required for honest generate */
  parentAcres: number | null;
  parentHonesty: SubdivideHonestyTag;
  lotGoals: SubdivideLotGoals;
  goal: SubdivideDevGoal;
  commercial: SubdivideCommercialAllocation;
  priorities: SubdividePriorities;
  /** Planning Assumption — default 60 ft */
  rowWidthFt?: number;
  /** Stage 5 — terrain / TxDOT / hydro site inputs (optional). */
  site?: SubdivideConceptSiteInputs | null;
};

/**
 * Generate up to three deterministic concept alternatives.
 * Returns null when parent acres are unavailable (overlap Unresolved).
 */
export function generateSubdivideConcepts(
  args: GenerateSubdivideConceptsArgs,
): SubdivideConceptBundle | { error: string } {
  const parentAcres = args.parentAcres;
  if (parentAcres == null || !Number.isFinite(parentAcres) || parentAcres <= 0) {
    return {
      error:
        "Combined calculated acres unavailable (often Unresolved overlaps). Fix selection topology before generating a concept.",
    };
  }
  if (!args.parcels.length) {
    return { error: "Select at least one parcel." };
  }
  if (
    args.goal === "mixed" &&
    args.commercial.mode === "frontage" &&
    !args.commercial.frontage
  ) {
    return {
      error:
        "Frontage allocation selected — tap two points on the parent boundary to set the commercial frontage segment.",
    };
  }

  const rings: RingSet = [];
  for (const p of args.parcels) {
    rings.push(...exteriorRings(p.geometry));
  }

  const rowWidthFt = args.rowWidthFt ?? 60;

  const basePriorities = { ...args.priorities };

  const variants: Array<{
    id: string;
    title: string;
    emphasis: string;
    priorities: SubdividePriorities;
  }> = [
    {
      id: "alt-balanced",
      title: "Balanced",
      emphasis: "user priorities as set",
      priorities: basePriorities,
    },
    {
      id: "alt-yield",
      title: "More lots",
      emphasis: "more usable lots",
      priorities: {
        ...basePriorities,
        moreLots: true,
        moreGreen: false,
        lessRoad: false,
      },
    },
    {
      id: "alt-green",
      title: "Green + less road",
      emphasis: "more green space and less road",
      priorities: {
        ...basePriorities,
        moreGreen: true,
        lessRoad: true,
        moreLots: false,
      },
    },
  ];

  // If follow-terrain is on, keep it on all alts
  if (basePriorities.followTerrain) {
    for (const v of variants) v.priorities.followTerrain = true;
  }

  const alternatives = variants.map((v) =>
    buildAlternative({
      id: v.id,
      title: v.title,
      emphasis: v.emphasis,
      parcels: args.parcels,
      rings,
      parentAcres,
      parentHonesty: args.parentHonesty,
      lotGoals: args.lotGoals,
      goal: args.goal,
      commercial: args.commercial,
      priorities: v.priorities,
      rowWidthFt,
      site: args.site ?? null,
    }),
  );

  return {
    engine: SUBDIVIDE_CONCEPT_ENGINE,
    label: SUBDIVIDE_CONCEPT_LABEL,
    generatedAt: new Date().toISOString(),
    alternatives,
  };
}

export function conceptFeaturesToGeoJSON(
  features: SubdivideConceptFeature[],
  presentation: SubdivideConceptPresentation,
  highlightId: string | null,
): {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    geometry: SubdivideConceptFeature["geometry"];
    properties: SubdivideConceptFeatureProps & { highlighted: boolean };
  }>;
} {
  const allow = (kind: SubdivideConceptKind): boolean => {
    if (presentation === "overview") {
      return (
        kind === "parent" ||
        kind === "residential_lot" ||
        kind === "commercial_lot" ||
        kind === "green" ||
        kind === "drainage_reservation"
      );
    }
    if (presentation === "lots") {
      return (
        kind === "parent" ||
        kind === "residential_lot" ||
        kind === "commercial_lot" ||
        kind === "road" ||
        kind === "green" ||
        kind === "entrance"
      );
    }
    // constraints
    return (
      kind === "parent" ||
      kind === "drainage_reservation" ||
      kind === "green" ||
      kind === "entrance" ||
      kind === "road"
    );
  };

  const kindHighlight =
    highlightId != null && highlightId.startsWith("kind:")
      ? (highlightId.slice(5) as SubdivideConceptKind)
      : null;

  return {
    type: "FeatureCollection",
    features: features
      .filter((f) => allow(f.properties.kind))
      .map((f) => ({
        type: "Feature" as const,
        geometry: f.geometry,
        properties: {
          ...f.properties,
          highlighted:
            highlightId != null &&
            (f.properties.id === highlightId ||
              (kindHighlight != null && f.properties.kind === kindHighlight)),
        },
      })),
  };
}

export function formatConceptAcres(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 100) return n.toFixed(1);
  return n.toFixed(2);
}
