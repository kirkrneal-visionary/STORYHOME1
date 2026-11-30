/**
 * Shared honesty labels for Archie Subdivide wiring (backend).
 * Matches project evidence tiers — never invent completeness.
 */

export type SubdivideHonestyTag =
  | "Observed"
  | "Calculated"
  | "Assumption"
  | "Unknown"
  | "Unresolved";

export const SUBDIVIDE_CONCEPT_LABEL =
  "Development concept — estimated acreage.";

export const SUBDIVIDE_ENGINE = "subdivide-wiring-v1";

export const SUBDIVIDE_ATTR = {
  atlas14: "Precipitation frequency © NOAA Atlas 14",
  ssurgo: "Soil Survey © USDA NRCS (SSURGO)",
  nlcd: "Land cover © MRLC / NLCD",
  terrain: "Elevation © USGS 3DEP · Texas StratMap / TxGIO",
  roads: "Mapped roads / traffic © TxDOT (corridor approx)",
} as const;
