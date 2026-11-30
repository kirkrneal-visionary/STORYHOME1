/**
 * Stage 4 Subdivide concept allocator (concept_alloc_v1).
 *
 * Deterministic land-use sketch from parent geometry + user goals/priorities.
 * Does NOT claim county standards compliance, legal access, or hydro pond sizing.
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
  /** Normalized 0–1 southness for terrain-proxy drainage placement */
  southness: number;
  use: "empty" | "commercial" | "residential" | "green" | "drainage" | "road";
};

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
      "Preliminary drainage reservation — hydro inputs incomplete; not a sized pond.",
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
  lines.push(
    `Green space: ${summary.greenAcres.toFixed(2)} ac reserved${priorities.moreGreen ? " (more green priority)" : ""}.`,
  );
  lines.push(
    `Drainage: ${summary.drainageReserveAcres.toFixed(2)} ac preliminary reservation — not sized from Atlas 14 / soils / catchment.`,
  );
  if (priorities.followTerrain) {
    lines.push(
      "Follow-terrain priority biased the drainage reservation toward the southern side of the parent bbox (proxy only — DEM pathing not applied).",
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
  const sortedBySouth = [...cells].sort(
    (a, b) => b.southness - a.southness || b.frontageDistM - a.frontageDistM,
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

  take(sortedBySouth, drainageAcresTarget, "drainage");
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
  } = opts;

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
        drainageStatus: "No geometry",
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
      "Commercial frontage uses the longest parent edge (Assumption) — not a mapped road classification.",
    );
    gaps.push(
      "Road classification / TxDOT frontage suitability not evaluated in concept_alloc_v1.",
    );
  }

  if (!frontage) {
    gaps.push("Could not derive a frontage edge.");
  }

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
  const drainageAcresTarget = parentAcres * drainageFraction(priorities);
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

  gaps.push(
    "DEM road-grade / slope-band routing not applied — follow-terrain is a bbox proxy only.",
  );
  gaps.push(
    "No PostGIS exact union — parent acres from Stage 3 topology Combined calculated when available.",
  );
  gaps.push(
    "Jurisdiction setbacks / min frontage not enforced — lot sketch is not a compliance check.",
  );
  gaps.push(
    "Drainage reservation is not a hydro model (Atlas 14 / SSURGO / NLCD / catchments unused for volume).",
  );

  void frontageHonesty;
  void FT_PER_DEG_LAT;

  const summary = summarize(
    cells,
    parentAcres,
    parentHonesty,
    frontage?.lengthM ?? null,
    rowWidthFt,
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
