/**
 * Research sheet destinations — phone / iOS Capacitor layout.
 * Presentation only. Parcel truth stays in PropertyIntelligenceView state.
 */

export const RESEARCH_DESTINATIONS = [
  "property",
  "area",
  "saved",
  "ask",
] as const;

export type ResearchDestination = (typeof RESEARCH_DESTINATIONS)[number];

export const RESEARCH_DESTINATION_LABEL: Record<ResearchDestination, string> = {
  property: "Property",
  area: "Area",
  saved: "Saved",
  ask: "Ask Archie",
};

/** Property drill-ins (summary rows → detail with Back). */
export const PROPERTY_DETAIL_ROWS = [
  "ownership",
  "values",
  "roads_traffic",
  "analysis",
  "sources",
] as const;

export type PropertyDetailRow = (typeof PROPERTY_DETAIL_ROWS)[number];

export const PROPERTY_DETAIL_LABEL: Record<PropertyDetailRow, string> = {
  ownership: "Ownership",
  values: "Values & tax history",
  roads_traffic: "Roads & traffic",
  analysis: "Analysis",
  sources: "Sources & updates",
};

export type MapChromePanel = "map" | "tools" | null;

export function defaultResearchDestination(opts: {
  hasProperty: boolean;
  hasFrame: boolean;
}): ResearchDestination {
  if (opts.hasProperty) return "property";
  if (opts.hasFrame) return "area";
  return "area";
}

export function askScopeLabel(opts: {
  hasProperty: boolean;
  hasFrame: boolean;
}): "property" | "area" {
  if (opts.hasProperty) return "property";
  return "area";
}

/** Hide Map/Tools/Locate when the sheet covers almost all of the map. */
export function mapChromeHiddenForSnap(
  snap: "collapsed" | "peek" | "expanded" | "full",
): boolean {
  return snap === "full";
}

export function toggleMapChromePanel(
  current: MapChromePanel,
  next: "map" | "tools",
): MapChromePanel {
  return current === next ? null : next;
}
