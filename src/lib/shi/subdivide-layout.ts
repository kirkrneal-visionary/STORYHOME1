/**
 * Subdivide layout entry — street generator (layout_v2).
 * Geometry lives in subdivide-streets.ts.
 */

export {
  SUBDIVIDE_LAYOUT_ENGINE,
  buildLayoutFeatures,
  classifyRoadAccess,
} from "@/lib/shi/subdivide-streets";
export type {
  LayoutBuildArgs,
  LayoutBuildResult,
  LayoutRingSet,
} from "@/lib/shi/subdivide-streets";
