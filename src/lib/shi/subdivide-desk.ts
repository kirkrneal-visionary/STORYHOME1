/**
 * Stage 3 Subdivide Research-tool desk — selection honesty helpers (no Generate).
 */

import type { SubdivideTopologyResult } from "@/lib/shi/subdivide-topology";
import {
  SUBDIVIDE_CONCEPT_LABEL,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

export const SUBDIVIDE_SELECTION_LABEL =
  "Planning selection — not a survey or plat.";

export { SUBDIVIDE_CONCEPT_LABEL };

export const SUBDIVIDE_LOT_PRESETS = [1, 2, 5, 10] as const;

export const SUBDIVIDE_MAX_SELECTION = 40;

export type SubdivideLotSizeMode = "preset" | "custom";

export type SubdivideLotGoals = {
  /** Minimum lot size in acres (UI planning input). */
  minAcres: number;
  /** Target lot size in acres (UI planning input). */
  targetAcres: number;
  minMode: SubdivideLotSizeMode;
  targetMode: SubdivideLotSizeMode;
};

export const DEFAULT_SUBDIVIDE_LOT_GOALS: SubdivideLotGoals = {
  minAcres: 1,
  targetAcres: 1,
  minMode: "preset",
  targetMode: "preset",
};

export type SubdivideParcelGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

export type SubdivideSelectedParcel = {
  key: string;
  source: string;
  propId: string;
  countyFips: string | null;
  legalAcreage: number | null;
  centroidLat: number | null;
  centroidLng: number | null;
  geometry: SubdivideParcelGeometry;
  /** Observed situs for desk list — optional. */
  situsAddress: string | null;
};

/** Narrow CAD geojson to a discriminant-safe Polygon | MultiPolygon. */
export function asSubdivideGeometry(
  geo:
    | {
        type: "Polygon" | "MultiPolygon";
        coordinates: number[][][] | number[][][][];
      }
    | null
    | undefined,
): SubdivideParcelGeometry | null {
  if (!geo) return null;
  if (geo.type === "Polygon") {
    return {
      type: "Polygon",
      coordinates: geo.coordinates as number[][][],
    };
  }
  if (geo.type === "MultiPolygon") {
    return {
      type: "MultiPolygon",
      coordinates: geo.coordinates as number[][][][],
    };
  }
  return null;
}

export function subdivideParcelKey(source: string, propId: string): string {
  return `${source}::${propId}`;
}

export function formatSubdivideAcres(
  acres: number | null | undefined,
  digits = 2,
): string {
  if (acres == null || !Number.isFinite(acres)) return "—";
  if (Math.abs(acres) >= 100) return acres.toFixed(1);
  return acres.toFixed(digits);
}

export type SubdivideFlagRow = {
  id: string;
  label: string;
  tone: "ok" | "warn" | "info" | "unknown";
  honesty: SubdivideHonestyTag;
  detail?: string;
};

/**
 * Build honest connectivity / gap / overlap rows from topology result.
 * Gaps are Unresolved until PostGIS (topo_v1_js has no gap area).
 */
export function subdivideTopologyFlagRows(
  topo: SubdivideTopologyResult | null,
  parcelCount: number,
): SubdivideFlagRow[] {
  if (!topo || parcelCount === 0) {
    return [
      {
        id: "idle",
        label: "Select parcels to check assemblage",
        tone: "info",
        honesty: "Unknown",
      },
    ];
  }

  const rows: SubdivideFlagRow[] = [];

  if (topo.flags.invalidGeometry) {
    rows.push({
      id: "invalid",
      label: "Invalid geometry on one or more parcels",
      tone: "warn",
      honesty: "Calculated",
    });
  }

  if (topo.flags.overlapsDetected) {
    rows.push({
      id: "overlap",
      label: "Overlaps detected — union acres Unresolved",
      tone: "warn",
      honesty: "Unresolved",
      detail: topo.honestyDetail,
    });
  } else {
    rows.push({
      id: "overlap",
      label: "No area overlaps detected",
      tone: "ok",
      honesty: "Calculated",
    });
  }

  if (parcelCount <= 1) {
    rows.push({
      id: "connect",
      label: "Single parcel — connectivity N/A",
      tone: "info",
      honesty: "Calculated",
    });
  } else if (topo.flags.disconnected) {
    rows.push({
      id: "connect",
      label: `Disconnected — ${topo.flags.componentCount} components`,
      tone: "warn",
      honesty: "Calculated",
      detail: "Geometric touch only — not legal assemblage.",
    });
  } else {
    rows.push({
      id: "connect",
      label: "Connected (touches or near-touch)",
      tone: "ok",
      honesty: "Calculated",
      detail: "Geometric touch only — not legal assemblage.",
    });
  }

  rows.push({
    id: "gaps",
    label:
      parcelCount <= 1
        ? "Gaps — N/A (single parcel)"
        : "Gaps between tracts — not computed",
    tone: parcelCount <= 1 ? "info" : "unknown",
    honesty: "Unresolved",
    detail:
      parcelCount <= 1
        ? undefined
        : "Gap acreage needs PostGIS parent topology. Missing gaps ≠ clear title or continuous ownership.",
  });

  return rows;
}

export function parseCustomAcres(raw: string): number | null {
  const n = Number(String(raw).trim());
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n > 10_000) return null;
  return n;
}
