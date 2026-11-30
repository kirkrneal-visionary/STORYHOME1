/**
 * Subdivide Stage 5 — NRCS / SCS Curve Number runoff (hydro_cn_v1).
 *
 * Established planning path per hydro-methods dossier:
 * - Primary: NRCS CN → runoff depth for a design storm
 * - Never size ponds from acreage × slope alone
 * - Never claim detention volume without Tc + routing + offsite status
 * - If required inputs missing → preliminary reservation + unresolved list
 *
 * SCS temporal distribution Type III is marked Assumption until confirmed
 * for East Texas / Polk (Gulf/East Texas common practice — not verified here).
 */

import {
  SUBDIVIDE_ATTR,
  type SubdivideHonestyTag,
} from "@/lib/shi/subdivide-honesty";

export const SUBDIVIDE_HYDRO_ENGINE = "hydro_cn_v1" as const;

/** Assumption — confirm before treating as Observed for Polk/Gulf coast. */
export const SCS_STORM_DISTRIBUTION = {
  id: "SCS_Type_III",
  honesty: "Assumption" as SubdivideHonestyTag,
  detail:
    "SCS Type III temporal distribution is a planning Assumption for Gulf/East Texas until confirmed for the pilot — not a county-approved storm hydrograph.",
};

export const HYDRO_DEFAULT_ARI_YR = 10;
export const HYDRO_DEFAULT_DURATION = "24-hr";

/** TR-55 style cover → CN by hydrologic group (planning tables). */
export type HydroCoverKey =
  | "open_space"
  | "pasture"
  | "woods"
  | "brush"
  | "crops"
  | "residential"
  | "commercial"
  | "impervious"
  | "barren"
  | "wetland"
  | "water";

const CN_BY_COVER: Record<HydroCoverKey, Record<"A" | "B" | "C" | "D", number>> =
  {
    open_space: { A: 39, B: 61, C: 74, D: 80 },
    pasture: { A: 49, B: 69, C: 79, D: 84 },
    woods: { A: 36, B: 60, C: 73, D: 79 },
    brush: { A: 35, B: 56, C: 70, D: 77 },
    crops: { A: 67, B: 78, C: 85, D: 89 },
    residential: { A: 54, B: 70, C: 80, D: 85 },
    commercial: { A: 89, B: 92, C: 94, D: 95 },
    impervious: { A: 98, B: 98, C: 98, D: 98 },
    barren: { A: 77, B: 86, C: 91, D: 94 },
    wetland: { A: 77, B: 85, C: 90, D: 93 },
    water: { A: 100, B: 100, C: 100, D: 100 },
  };

export type HydroUnresolvedCode =
  | "hydgrp"
  | "cover_or_cn"
  | "atlas14_depth"
  | "contributing_area"
  | "offsite_catchment"
  | "time_of_concentration"
  | "routing_storage";

export type SubdivideHydroInputs = {
  /** SSURGO dominant hydrologic group letter (A–D). Observed when from soils API. */
  hydgrp: string | null;
  hydgrpHonesty: SubdivideHonestyTag | null;
  /** NLCD class code when known. */
  nlcdClass: number | null;
  /** NLCD impervious % 0–100 when known. */
  nlcdImperviousPct: number | null;
  nlcdHonesty: SubdivideHonestyTag | null;
  /** Atlas 14 depth inches for selected ARI/duration. */
  atlasDepthIn: number | null;
  atlasAriYr: number;
  atlasDuration: string;
  atlasHonesty: SubdivideHonestyTag | null;
  /** On-site contributing acres (parent calculated). */
  onsiteAcres: number | null;
  /**
   * Offsite inflow acres. Null = unknown → Unresolved (required for volume claims).
   * 0 = explicitly none (user/Assumption).
   */
  offsiteAcres: number | null;
  /** Optional user CN override (Assumption). */
  cnOverride: number | null;
};

export type SubdivideHydroResult = {
  engine: typeof SUBDIVIDE_HYDRO_ENGINE;
  method: "NRCS_CN";
  honesty: SubdivideHonestyTag;
  /** Human status for results panel / drainageStatus. */
  status: string;
  /** True only when runoff depth inches was computed from complete CN inputs. */
  runoffDepthReady: boolean;
  runoffDepthIn: number | null;
  cn: number | null;
  coverKey: HydroCoverKey | null;
  coverHonesty: SubdivideHonestyTag | null;
  precipIn: number | null;
  ariYr: number;
  duration: string;
  stormDistribution: typeof SCS_STORM_DISTRIBUTION;
  /** Always false in v1 — volume needs Tc + routing. */
  pondVolumeReady: boolean;
  pondVolumeAcFt: null;
  unresolved: Array<{ code: HydroUnresolvedCode; detail: string }>;
  assumptions: string[];
  attributions: string[];
  /** Keep showing a preliminary drainage reservation polygon. */
  usePreliminaryReservation: boolean;
};

function normalizeHydgrp(raw: string | null): "A" | "B" | "C" | "D" | null {
  if (!raw) return null;
  const u = raw.toUpperCase().trim();
  if (u.includes("D")) return "D";
  if (u.includes("C")) return "C";
  if (u.includes("B")) return "B";
  if (u.includes("A")) return "A";
  return null;
}

/** Map NLCD class → TR-55-ish cover key (planning). */
export function nlcdClassToCoverKey(code: number | null): HydroCoverKey | null {
  if (code == null || !Number.isFinite(code)) return null;
  if (code === 11) return "water";
  if (code === 12) return "barren";
  if (code === 21) return "open_space";
  if (code === 22) return "residential";
  if (code === 23 || code === 24) return "commercial";
  if (code === 31) return "barren";
  if (code === 41 || code === 42 || code === 43) return "woods";
  if (code === 52) return "brush";
  if (code === 71) return "pasture";
  if (code === 81) return "pasture";
  if (code === 82) return "crops";
  if (code === 90 || code === 95) return "wetland";
  return null;
}

export function curveNumberFor(
  cover: HydroCoverKey,
  hydgrp: "A" | "B" | "C" | "D",
): number {
  return CN_BY_COVER[cover][hydgrp];
}

/**
 * NRCS runoff depth (inches). P and CN in English units.
 * Q = 0 when P ≤ 0.2S.
 */
export function nrcsRunoffDepthIn(precipIn: number, cn: number): number {
  if (!Number.isFinite(precipIn) || !Number.isFinite(cn)) return 0;
  if (cn <= 0 || cn > 100) return 0;
  if (precipIn <= 0) return 0;
  const S = 1000 / cn - 10;
  const Ia = 0.2 * S;
  if (precipIn <= Ia) return 0;
  const Q = ((precipIn - Ia) ** 2) / (precipIn - Ia + S);
  return Math.max(0, Number(Q.toFixed(4)));
}

/**
 * Evaluate hydro for Subdivide Stage 5.
 * Returns runoff depth when CN inputs exist; never invents pond volume.
 */
export function evaluateSubdivideHydro(
  inputs: SubdivideHydroInputs,
): SubdivideHydroResult {
  const unresolved: SubdivideHydroResult["unresolved"] = [];
  const assumptions: string[] = [];
  const attributions: string[] = [];

  assumptions.push(SCS_STORM_DISTRIBUTION.detail);

  const hyd = normalizeHydgrp(inputs.hydgrp);
  if (!hyd) {
    unresolved.push({
      code: "hydgrp",
      detail: "SSURGO hydrologic group missing at pin — cannot set Curve Number.",
    });
  } else if (inputs.hydgrpHonesty === "Observed") {
    attributions.push(SUBDIVIDE_ATTR.ssurgo);
  }

  let coverKey = nlcdClassToCoverKey(inputs.nlcdClass);
  let coverHonesty: SubdivideHonestyTag | null =
    coverKey && inputs.nlcdHonesty ? inputs.nlcdHonesty : null;

  // High impervious can push toward impervious CN when class is developed.
  if (
    coverKey &&
    (coverKey === "residential" || coverKey === "commercial") &&
    inputs.nlcdImperviousPct != null &&
    inputs.nlcdImperviousPct >= 80
  ) {
    coverKey = "impervious";
  }

  let cn: number | null = null;
  if (inputs.cnOverride != null && Number.isFinite(inputs.cnOverride)) {
    cn = Math.max(1, Math.min(100, inputs.cnOverride));
    coverHonesty = "Assumption";
    assumptions.push(
      `Curve Number override ${cn} is a User Assumption — not derived from soils+cover tables.`,
    );
  } else if (hyd && coverKey) {
    cn = curveNumberFor(coverKey, hyd);
    if (inputs.nlcdHonesty === "Observed") {
      attributions.push(SUBDIVIDE_ATTR.nlcd);
    }
  } else if (!coverKey && inputs.cnOverride == null) {
    unresolved.push({
      code: "cover_or_cn",
      detail:
        "NLCD land cover (or CN override) missing — cannot set Curve Number from soils alone.",
    });
  }

  const precip =
    inputs.atlasDepthIn != null && Number.isFinite(inputs.atlasDepthIn)
      ? inputs.atlasDepthIn
      : null;
  if (precip == null) {
    unresolved.push({
      code: "atlas14_depth",
      detail: `Atlas 14 ${inputs.atlasDuration} ${inputs.atlasAriYr}-yr depth missing — no design-storm precip.`,
    });
  } else if (inputs.atlasHonesty === "Observed") {
    attributions.push(SUBDIVIDE_ATTR.atlas14);
  }

  if (inputs.onsiteAcres == null || !Number.isFinite(inputs.onsiteAcres)) {
    unresolved.push({
      code: "contributing_area",
      detail: "On-site contributing acres unavailable.",
    });
  }

  // Offsite always required for volume; unknown → Unresolved (depth may still compute for onsite-only note).
  if (inputs.offsiteAcres == null) {
    unresolved.push({
      code: "offsite_catchment",
      detail:
        "Offsite contributing catchment unknown — treat onsite-only runoff as incomplete for detention design.",
    });
  }

  // Volume always blocked in v1
  unresolved.push({
    code: "time_of_concentration",
    detail:
      "Time of concentration (Tc) not computed — required before any hydrograph / peak routing.",
  });
  unresolved.push({
    code: "routing_storage",
    detail:
      "Detention/retention routing not run — never size ponds from acreage and slope alone.",
  });

  const depthInputsOk = hyd != null && cn != null && precip != null;
  let runoffDepthIn: number | null = null;
  if (depthInputsOk && cn != null && precip != null) {
    runoffDepthIn = nrcsRunoffDepthIn(precip, cn);
  }

  const pondVolumeReady = false;
  const usePreliminaryReservation = true;

  let honesty: SubdivideHonestyTag;
  let status: string;

  if (runoffDepthIn != null) {
    honesty = "Calculated";
    status =
      `Runoff depth ${runoffDepthIn.toFixed(2)} in Calculated (NRCS CN ${cn}, ` +
      `Atlas 14 ${inputs.atlasDuration} ${inputs.atlasAriYr}-yr). ` +
      `Detention volume Unresolved — preliminary drainage reservation only; ` +
      `offsite/Tc/routing incomplete.`;
  } else {
    honesty = "Unresolved";
    const missing = unresolved
      .filter((u) =>
        ["hydgrp", "cover_or_cn", "atlas14_depth", "contributing_area"].includes(
          u.code,
        ),
      )
      .map((u) => u.code)
      .join(", ");
    status =
      `Preliminary drainage reservation — hydro inputs incomplete` +
      (missing ? ` (${missing})` : "") +
      `; not a sized pond.`;
  }

  return {
    engine: SUBDIVIDE_HYDRO_ENGINE,
    method: "NRCS_CN",
    honesty,
    status,
    runoffDepthReady: runoffDepthIn != null,
    runoffDepthIn,
    cn,
    coverKey,
    coverHonesty,
    precipIn: precip,
    ariYr: inputs.atlasAriYr,
    duration: inputs.atlasDuration,
    stormDistribution: SCS_STORM_DISTRIBUTION,
    pondVolumeReady,
    pondVolumeAcFt: null,
    unresolved,
    assumptions,
    attributions: [...new Set(attributions)],
    usePreliminaryReservation,
  };
}
