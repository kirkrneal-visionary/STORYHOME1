/**
 * Subdivide concept bundle — layout_v2 streets, cul-de-sacs, and hydro honesty.
 *
 * Generates editable GeoJSON (roads, lots, green, drainage) inside the parent.
 * Does NOT claim county compliance, legal access, or pond volumes from acreage×slope.
 * Label: "Development concept — estimated acreage."
 */

import { type LatLng } from "@/lib/geo";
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
import {
  SUBDIVIDE_LAYOUT_ENGINE,
  buildLayoutFeatures,
  type LayoutRingSet,
} from "@/lib/shi/subdivide-layout";

export const SUBDIVIDE_CONCEPT_ENGINE = SUBDIVIDE_LAYOUT_ENGINE;

export type SubdivideDevGoal = "residential" | "commercial" | "mixed";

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
  acres: number;
  percent: number;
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

/** Satellite = layout over imagery; Concept = layout with muted basemap. */
export type SubdivideConceptPresentation = "satellite" | "concept";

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

/**
 * Bare-earth elevation samples. Row 0 is the north edge.
 * Summary stats alone are not a grid. Relief exaggeration is not stored here.
 */
export type SubdivideElevationGrid = {
  elevationsM: number[];
  width: number;
  height: number;
  west: number;
  south: number;
  east: number;
  north: number;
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
  visualExaggerationUsed: false;
  /** Present only when a real elevation raster was sampled. */
  grid?: SubdivideElevationGrid | null;
};

export type SubdivideAdjoiningRoad = {
  routeId: string;
  accessClass: "highway" | "local" | "unknown";
  path: { lng: number; lat: number }[];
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
  /** Polylines of adjoining roads, when the map has them. */
  segments?: SubdivideAdjoiningRoad[];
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
    pts[0]!.lat === pts[pts.length - 1]!.lat &&
    pts[0]!.lng === pts[pts.length - 1]!.lng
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

function interiorRings(geom: SubdivideParcelGeometry): LatLng[][] {
  const out: LatLng[][] = [];
  const polys = geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
  for (const poly of polys) {
    for (let i = 1; i < poly.length; i++) {
      const ring = poly[i];
      if (ring && ring.length >= 4) out.push(ringToLatLng(ring));
    }
  }
  return out;
}

/** Parent outline only. An interior ring is excluded land, not a road loop. */
function exteriorGeometry(geom: SubdivideParcelGeometry): SubdivideParcelGeometry {
  if (geom.type === "Polygon") {
    const ring = geom.coordinates[0];
    return ring ? { type: "Polygon", coordinates: [ring] } : geom;
  }
  return {
    type: "MultiPolygon",
    coordinates: geom.coordinates
      .filter((poly) => poly[0] && poly[0].length >= 4)
      .map((poly) => [poly[0]!]),
  };
}

function buildParentFeatures(
  parcels: SubdivideConceptParcelInput[],
  altId: string,
  parentAcres: number,
  honesty: SubdivideHonestyTag,
): SubdivideConceptFeature[] {
  return parcels.map((p, idx) => ({
    type: "Feature" as const,
    geometry: exteriorGeometry(p.geometry),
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

/** Unit downhill vector from 3DEP aspect label (Calculated aspect summary). */
export function aspectToDownhillUnit(
  aspectSummary: string | null | undefined,
): { dLng: number; dLat: number } {
  const a = (aspectSummary ?? "south").toLowerCase();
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

function buildExplanation(
  goal: SubdivideDevGoal,
  summary: SubdivideConceptSummary,
  priorities: SubdividePriorities,
  commercial: SubdivideCommercialAllocation,
  emphasis: string,
  terrain: SubdivideTerrainContext | null,
  roads: SubdivideRoadsContext | null,
  hydro: SubdivideHydroResult | null,
  layoutTerrainAnalyzed: boolean,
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
      `Commercial: ${summary.commercialLotCount} lot(s), ${summary.commercialAcres.toFixed(2)} ac ${how}.`,
    );
  } else if (goal === "residential") {
    lines.push("No commercial allocation — residential goal.");
  }
  if (summary.residentialLotCount > 0) {
    lines.push(
      `Residential: ${summary.residentialLotCount} lot(s), ${summary.residentialAcres.toFixed(2)} ac total (avg ${summary.residentialAvgAcres?.toFixed(2) ?? "—"} ac) — each lot is a map polygon.`,
    );
  } else {
    lines.push(
      "Residential: no lots fit after roads and reservations — try a smaller target lot or less green.",
    );
  }
  lines.push(
    `Roads: ~${Math.round(summary.roadLengthFt).toLocaleString()} ft from road centerlines (${summary.roadRowAcres.toFixed(2)} ac ROW) — width is a planning Assumption.`,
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
  if (layoutTerrainAnalyzed) {
    lines.push(
      "Elevation grid read before roads. Steep ground is green. Concentrated flow is labeled Potential drainage area. Visual exaggeration does not change the drawing.",
    );
  } else {
    lines.push("basic layout without terrain analysis");
    if (terrain) {
      lines.push(
        `3DEP summary (mean slope ~${terrain.meanSlopePct.toFixed(1)}%, relief ~${Math.round(terrain.reliefFt)} ft) was not used to draw streets. Visual exaggeration never enters the math.`,
      );
    }
  }
  if (priorities.followTerrain && !terrain?.grid) {
    lines.push(
      "Follow terrain was requested, but there is no elevation grid — basic layout without terrain analysis.",
    );
  }
  if (priorities.lessRoad) {
    lines.push("Less-road priority shortened the spine and reduced cross streets.");
  }
  if (priorities.moreLots) {
    lines.push(
      "More-lots priority reduced effective target lot size and added cross streets.",
    );
  }
  if (summary.unallocatedAcres > 0.05) {
    lines.push(
      `Unallocated remainder: ${summary.unallocatedAcres.toFixed(2)} ac (edges, setbacks, and space between lots).`,
    );
  }
  return lines;
}

function buildAlternative(opts: {
  id: string;
  title: string;
  emphasis: string;
  parcels: SubdivideConceptParcelInput[];
  rings: LayoutRingSet;
  holes: LatLng[][];
  parentAcres: number;
  parentHonesty: SubdivideHonestyTag;
  lotGoals: SubdivideLotGoals;
  goal: SubdivideDevGoal;
  commercial: SubdivideCommercialAllocation;
  priorities: SubdividePriorities;
  rowWidthFt: number;
  site: SubdivideConceptSiteInputs | null;
  entrance: { lng: number; lat: number } | null;
}): SubdivideConceptAlternative {
  const {
    id,
    title,
    emphasis,
    parcels,
    rings,
    holes,
    parentAcres,
    parentHonesty,
    lotGoals,
    goal,
    commercial,
    priorities,
    rowWidthFt,
    site,
    entrance,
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

  const layout = buildLayoutFeatures({
    altId: id,
    rings,
    parentAcres,
    lotGoals,
    goal,
    commercial,
    priorities,
    rowWidthFt,
    terrain,
    entrancePoint: entrance,
    adjoiningRoads: roads?.segments,
    mappedRouteIds: roads?.roads.map((r) => r.routeId),
    holes,
  });

  const assumptions = [...layout.assumptions];
  const gaps = [...layout.gaps];
  for (const a of hydro.assumptions) assumptions.push(a);
  if (roads && roads.roads.length > 0) {
    assumptions.push(roads.note);
  } else if (goal === "mixed" || goal === "commercial") {
    gaps.push(
      "TxDOT/corridor mapped frontage not loaded — commercial road-class suitability Unresolved.",
    );
  }
  if (terrain?.grid && layout.terrainAnalyzed) {
    assumptions.push(
      "3DEP elevation grid used before streets and lots — mapped elevation, not a survey. Visual exaggeration never enters math.",
    );
  } else if (terrain) {
    assumptions.push(
      "3DEP summary stats are notes only. Without an elevation grid this is a basic layout. Visual exaggeration never enters math.",
    );
    if (terrain.meanSlopePct >= 10) {
      gaps.push(
        `Mean slope ~${terrain.meanSlopePct.toFixed(1)}% — Polk planning snapshot flags grades >10% as needing County approval (Assumption pack; not Archie approval).`,
      );
    }
  }
  gaps.push(
    "No PostGIS exact union — parent acres from Stage 3 topology Combined calculated when available.",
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

  const summary: SubdivideConceptSummary = {
    parentAcres,
    parentHonesty,
    residentialLotCount: layout.residentialLotCount,
    residentialAcres: layout.residentialAcres,
    residentialMinAcres: layout.residentialMinAcres,
    residentialAvgAcres: layout.residentialAvgAcres,
    residentialMaxAcres: layout.residentialMaxAcres,
    commercialLotCount: layout.commercialLotCount,
    commercialAcres: layout.commercialAcres,
    roadLengthFt: layout.roadLengthFt,
    roadRowAcres: layout.roadRowAcres,
    greenAcres: layout.greenAcres,
    drainageReserveAcres: layout.drainageReserveAcres,
    drainageStatus:
      hydro.status ??
      "Preliminary drainage reservation — hydro inputs incomplete; not a sized pond.",
    drainageHonesty: hydro.honesty ?? "Unresolved",
    runoffDepthIn: hydro.runoffDepthIn ?? null,
    hydroEngine: hydro.engine ?? null,
    terrainMeanSlopePct: terrain?.meanSlopePct ?? null,
    terrainReliefFt: terrain?.reliefFt ?? null,
    mappedRoadFrontageFt: roads != null ? roads.totalApproxFrontageFt : null,
    unallocatedAcres: layout.unallocatedAcres,
    commercialFrontageFt: layout.commercialFrontageFt,
  };

  const features: SubdivideConceptFeature[] = [
    ...buildParentFeatures(parcels, id, parentAcres, parentHonesty),
    ...layout.features,
  ];

  // Totals honesty: lot count must match residential polygons
  const resPolys = features.filter(
    (f) => f.properties.kind === "residential_lot",
  ).length;
  if (resPolys !== summary.residentialLotCount) {
    summary.residentialLotCount = resPolys;
  }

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
      layout.terrainAnalyzed,
    ),
    gaps,
    assumptions,
  };
}

export type GenerateSubdivideConceptsArgs = {
  parcels: SubdivideConceptParcelInput[];
  parentAcres: number | null;
  parentHonesty: SubdivideHonestyTag;
  lotGoals: SubdivideLotGoals;
  goal: SubdivideDevGoal;
  commercial: SubdivideCommercialAllocation;
  priorities: SubdividePriorities;
  rowWidthFt?: number;
  site?: SubdivideConceptSiteInputs | null;
  /** User-moved entrance. Changing it rebuilds internal streets. */
  entrance?: { lng: number; lat: number } | null;
};

/**
 * Generate up to three deterministic concept alternatives.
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

  const rings: LayoutRingSet = [];
  const holes: LatLng[][] = [];
  for (const p of args.parcels) {
    rings.push(...exteriorRings(p.geometry));
    holes.push(...interiorRings(p.geometry));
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
      holes,
      parentAcres,
      parentHonesty: args.parentHonesty,
      lotGoals: args.lotGoals,
      goal: args.goal,
      commercial: args.commercial,
      priorities: v.priorities,
      rowWidthFt,
      site: args.site ?? null,
      entrance: args.entrance ?? null,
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
  // Both Satellite and Concept show the full coordinated layout.
  void presentation;
  const kindHighlight =
    highlightId != null && highlightId.startsWith("kind:")
      ? (highlightId.slice(5) as SubdivideConceptKind)
      : null;

  return {
    type: "FeatureCollection",
    features: features.map((f) => ({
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

/** localStorage key for browser-local concept drafts (no server table yet). */
export const SUBDIVIDE_CONCEPT_DRAFT_KEY = "shi-subdivide-concept-draft-v1";

export type SubdivideConceptDraft = {
  parcelKeys: string[];
  parentAcres: number;
  bundle: SubdivideConceptBundle;
  activeAltId: string | null;
  savedAt: string;
};

export function saveSubdivideConceptDraft(
  draft: SubdivideConceptDraft,
): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(SUBDIVIDE_CONCEPT_DRAFT_KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function loadSubdivideConceptDraft(
  parcelKeys: string[],
): SubdivideConceptDraft | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(SUBDIVIDE_CONCEPT_DRAFT_KEY);
    if (!raw) return null;
    const draft = JSON.parse(raw) as SubdivideConceptDraft;
    if (!draft?.bundle || !Array.isArray(draft.parcelKeys)) return null;
    const want = [...parcelKeys].sort().join("|");
    const got = [...draft.parcelKeys].sort().join("|");
    if (want !== got) return null;
    return draft;
  } catch {
    return null;
  }
}
