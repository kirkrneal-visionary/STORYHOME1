import type { CadSearchField } from "@/lib/cad-layers";
import type { DrawnBoundary } from "@/lib/geo";
import type { ShiProspectStatus } from "@/lib/shi/prospect-statuses";
import type { SimilarCriteria } from "@/lib/shi/similar";
import type {
  ShiAreaAnalysis,
  ShiCountyFreshness,
  ShiFarm,
  ShiFarmDetail,
  ShiOwnerMatch,
  ShiOwnerPortfolio,
  ShiProspect,
  ShiProspectDetail,
  ShiProspectNote,
  ShiPropertyDetail,
  ShiPropertySummary,
  ShiSavedFrame,
  ShiSimilarResult,
  ShiStudyFolder,
} from "@/lib/shi/types";

async function shiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin", ...init });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : `Request failed (${res.status})`,
    );
  }
  return body as T;
}

export async function shiSearch(opts: {
  q: string;
  source?: string;
  field?: CadSearchField;
  limit?: number;
}): Promise<{ results: ShiPropertySummary[]; indexNote: string | null }> {
  const params = new URLSearchParams();
  params.set("q", opts.q);
  if (opts.source) params.set("source", opts.source);
  if (opts.field) params.set("field", opts.field);
  if (opts.limit) params.set("limit", String(opts.limit));
  return shiFetch(`/api/shi/search?${params.toString()}`);
}

export async function shiGetProperty(opts: {
  propId: string;
  source?: string;
  countyFips?: string;
  preferredSource?: string;
  nearLat?: number;
  nearLng?: number;
}): Promise<ShiPropertyDetail | null> {
  const params = new URLSearchParams();
  params.set("propId", opts.propId);
  if (opts.source) params.set("source", opts.source);
  if (opts.countyFips) params.set("countyFips", opts.countyFips);
  if (opts.preferredSource) params.set("preferredSource", opts.preferredSource);
  if (opts.nearLat != null) params.set("nearLat", String(opts.nearLat));
  if (opts.nearLng != null) params.set("nearLng", String(opts.nearLng));
  const body = await shiFetch<{ property: ShiPropertyDetail | null }>(
    `/api/shi/property?${params.toString()}`,
  );
  return body.property;
}

export async function shiFreshness(): Promise<ShiCountyFreshness[]> {
  const body = await shiFetch<{ counties: ShiCountyFreshness[] }>(
    "/api/shi/freshness",
  );
  return body.counties ?? [];
}

export async function shiCountyChanges(opts: {
  source: string;
  limit?: number;
  since?: string;
  field?: string;
}): Promise<{
  changes: import("@/lib/shi/county-changes").CountyChangeEvent[];
  note: string;
  readiness?: import("@/lib/shi/observation-readiness").ObservationReadiness;
}> {
  const params = new URLSearchParams();
  params.set("source", opts.source);
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.since) params.set("since", opts.since);
  if (opts.field) params.set("field", opts.field);
  return shiFetch(`/api/shi/changes?${params.toString()}`);
}

export async function shiOwnerMatches(opts: {
  source: string;
  propId: string;
  cadOwnerId?: string | null;
  ownerName?: string | null;
}): Promise<{
  matches: ShiOwnerMatch[];
  exactCount: number;
  possibleCount: number;
  note: string;
}> {
  const params = new URLSearchParams();
  params.set("source", opts.source);
  params.set("propId", opts.propId);
  if (opts.cadOwnerId) params.set("cadOwnerId", opts.cadOwnerId);
  if (opts.ownerName) params.set("ownerName", opts.ownerName);
  return shiFetch(`/api/shi/owner-matches?${params.toString()}`);
}

export async function shiAnalyzeArea(opts: {
  boundary: DrawnBoundary;
  source: string;
}): Promise<ShiAreaAnalysis> {
  const body = await shiFetch<{
    analysis: ShiAreaAnalysis;
    context?: { countySource: string; boundaryFingerprint: string };
  }>("/api/shi/area", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      boundary: opts.boundary,
      source: opts.source,
    }),
  });
  return {
    ...body.analysis,
    countySource: body.context?.countySource ?? body.analysis.countySource,
    boundaryFingerprint:
      body.context?.boundaryFingerprint ?? body.analysis.boundaryFingerprint,
  };
}

/** Phase 4/5 — short "worth a look" list after Analyze (not a score). */
export async function shiWorthALook(opts: {
  countyFips: string;
  parcels: Array<{
    propId: string;
    lat?: number | null;
    lng?: number | null;
    acres?: number | null;
  }>;
  objective?: import("@/lib/shi/parcel-position-objective").PositionObjective;
}) {
  return shiFetch<{
    engine: "parcel-position-area-v1";
    pickEngine: "parcel-position-objective-v1";
    objective: import("@/lib/shi/parcel-position-objective").PositionObjective;
    scanned: number;
    worthALook: import("@/lib/shi/parcel-position-area").WorthALookItem[];
    candidates: import("@/lib/shi/parcel-position-objective").LookCandidate[];
    frame: import("@/lib/shi/parcel-position-profile").AreaPositionSnapshot;
    disclaimer: string;
  }>("/api/shi/research/worth-a-look", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiListFolders(countySource?: string) {
  const params = new URLSearchParams();
  if (countySource) params.set("countySource", countySource);
  const q = params.toString();
  const body = await shiFetch<{ folders: ShiStudyFolder[] }>(
    `/api/shi/studies/folders${q ? `?${q}` : ""}`,
  );
  return body.folders ?? [];
}

export async function shiCreateFolder(opts: {
  name: string;
  countySource: string;
}) {
  const body = await shiFetch<{ folder: ShiStudyFolder }>(
    "/api/shi/studies/folders",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    },
  );
  return body.folder;
}

export async function shiRenameFolder(opts: {
  folderId: string;
  name: string;
}) {
  const body = await shiFetch<{ folder: ShiStudyFolder }>(
    "/api/shi/studies/folders",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    },
  );
  return body.folder;
}

export async function shiDeleteFolder(folderId: string) {
  await shiFetch<{ ok: boolean }>(
    `/api/shi/studies/folders?folderId=${encodeURIComponent(folderId)}`,
    { method: "DELETE" },
  );
}

export async function shiListFrames(folderId: string) {
  const body = await shiFetch<{ frames: ShiSavedFrame[] }>(
    `/api/shi/studies/frames?folderId=${encodeURIComponent(folderId)}`,
  );
  return body.frames ?? [];
}

/** Load one saved frame (durable Vault → Research reopen). */
export async function shiGetFrame(frameId: string) {
  const body = await shiFetch<{ frame: ShiSavedFrame }>(
    `/api/shi/studies/frames?frameId=${encodeURIComponent(frameId)}`,
  );
  return body.frame;
}

export async function shiSaveFrame(opts: {
  folderId: string;
  name: string;
  color: string;
  boundary: DrawnBoundary;
  /** Optional — server recomputes; kept for backward-compatible clients. */
  analysis?: ShiAreaAnalysis;
  researchMode?: string;
  mapCenterLat?: number;
  mapCenterLng?: number;
  mapZoom?: number;
  thumbnailDataUrl?: string | null;
  frameId?: string;
  claimedCounty?: string | null;
  claimedFingerprint?: string | null;
}) {
  const body = await shiFetch<{ frame: ShiSavedFrame }>(
    "/api/shi/studies/frames",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    },
  );
  return body.frame;
}

export async function shiRenameFrame(opts: { frameId: string; name: string }) {
  const body = await shiFetch<{ frame: ShiSavedFrame }>(
    "/api/shi/studies/frames",
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    },
  );
  return body.frame;
}

export async function shiDeleteFrame(frameId: string) {
  await shiFetch<{ ok: boolean }>(
    `/api/shi/studies/frames?frameId=${encodeURIComponent(frameId)}`,
    { method: "DELETE" },
  );
}

export async function shiThumbnailUrl(thumbnailPath: string) {
  const body = await shiFetch<{ url: string | null }>(
    `/api/shi/studies/frames?thumbnailPath=${encodeURIComponent(thumbnailPath)}`,
  );
  return body.url;
}

/** Hand-off a saved frame from Study Vault → Research cockpit. */
export const SHI_OPEN_FRAME_KEY = "shi:openSavedFrame";

export function queueOpenSavedFrame(frame: ShiSavedFrame) {
  try {
    sessionStorage.setItem(SHI_OPEN_FRAME_KEY, JSON.stringify(frame));
  } catch {
    /* private mode */
  }
}

export function consumeOpenSavedFrame(): ShiSavedFrame | null {
  try {
    const raw = sessionStorage.getItem(SHI_OPEN_FRAME_KEY);
    if (!raw) return null;
    sessionStorage.removeItem(SHI_OPEN_FRAME_KEY);
    return JSON.parse(raw) as ShiSavedFrame;
  } catch {
    return null;
  }
}

/* ----------------------------- Prospects (SHI-3) ----------------------------- */

export async function shiListProspects(opts?: {
  status?: string;
  q?: string;
}): Promise<{
  prospects: ShiProspect[];
  summary: {
    total: number;
    byStatus: Partial<Record<ShiProspectStatus, number>>;
  };
}> {
  const params = new URLSearchParams();
  if (opts?.status) params.set("status", opts.status);
  if (opts?.q) params.set("q", opts.q);
  const q = params.toString();
  return shiFetch(`/api/shi/prospects${q ? `?${q}` : ""}`);
}

export async function shiAddProspect(input: {
  source: string;
  propId: string;
  countyFips?: string | null;
  countyName: string;
  label?: string | null;
  ownerName?: string | null;
  situsAddress?: string | null;
  situsCity?: string | null;
  legalAcreage?: number | null;
  marketValue?: number | null;
  centroidLat?: number | null;
  centroidLng?: number | null;
  status?: ShiProspectStatus;
}): Promise<{ prospect: ShiProspect; created: boolean }> {
  return shiFetch("/api/shi/prospects", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function shiGetProspect(
  id: string,
): Promise<ShiProspectDetail | null> {
  const body = await shiFetch<{ prospect: ShiProspectDetail }>(
    `/api/shi/prospects/${encodeURIComponent(id)}`,
  );
  return body.prospect ?? null;
}

export async function shiUpdateProspectStatus(
  id: string,
  status: ShiProspectStatus,
): Promise<ShiProspect> {
  const body = await shiFetch<{ prospect: ShiProspect }>(
    `/api/shi/prospects/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    },
  );
  return body.prospect;
}

export async function shiUpdateProspectTags(
  id: string,
  tags: string[],
): Promise<ShiProspect> {
  const body = await shiFetch<{ prospect: ShiProspect }>(
    `/api/shi/prospects/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    },
  );
  return body.prospect;
}

export async function shiAddProspectNote(
  id: string,
  noteBody: string,
): Promise<ShiProspectNote> {
  const body = await shiFetch<{ note: ShiProspectNote }>(
    `/api/shi/prospects/${encodeURIComponent(id)}/notes`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: noteBody }),
    },
  );
  return body.note;
}

export async function shiConvertProspectToSellerLead(id: string): Promise<{
  prospect: ShiProspect;
  sellerClientId: string;
}> {
  return shiFetch(`/api/shi/prospects/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ convertToSellerLead: true }),
  });
}

/* ------------------------------- Farms (SHI-4) ------------------------------- */

export async function shiListFarms(): Promise<ShiFarm[]> {
  const body = await shiFetch<{ farms: ShiFarm[] }>("/api/shi/farms");
  return body.farms ?? [];
}

export async function shiCreateFarm(input: {
  name: string;
  countySource: string;
  countyName?: string;
  boundary: DrawnBoundary;
  mapCenterLat?: number | null;
  mapCenterLng?: number | null;
  mapZoom?: number | null;
  thumbnailDataUrl?: string | null;
  claimedCounty?: string | null;
  claimedFingerprint?: string | null;
}): Promise<ShiFarmDetail> {
  const body = await shiFetch<{ farm: ShiFarmDetail }>("/api/shi/farms", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return body.farm;
}

export async function shiGetFarm(id: string): Promise<ShiFarmDetail> {
  const body = await shiFetch<{ farm: ShiFarmDetail }>(
    `/api/shi/farms/${encodeURIComponent(id)}`,
  );
  return body.farm;
}

export async function shiMarkFarmReviewed(id: string): Promise<ShiFarmDetail> {
  const body = await shiFetch<{ farm: ShiFarmDetail }>(
    `/api/shi/farms/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markReviewed: true }),
    },
  );
  return body.farm;
}

export async function shiDeleteFarm(id: string): Promise<void> {
  await shiFetch<{ ok: boolean }>(
    `/api/shi/farms/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );
}

/* --------------------- Find Similar · Portfolio (SHI-5) --------------------- */

export async function shiFindSimilar(input: {
  source: string;
  propId: string;
  criteria?: Partial<SimilarCriteria>;
  limit?: number;
}): Promise<ShiSimilarResult> {
  return shiFetch("/api/shi/similar", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export async function shiOwnerPortfolio(opts: {
  source: string;
  propId: string;
  cadOwnerId?: string | null;
  ownerName?: string | null;
}): Promise<ShiOwnerPortfolio> {
  const params = new URLSearchParams();
  params.set("source", opts.source);
  params.set("propId", opts.propId);
  if (opts.cadOwnerId) params.set("cadOwnerId", opts.cadOwnerId);
  if (opts.ownerName) params.set("ownerName", opts.ownerName);
  const body = await shiFetch<{ portfolio: ShiOwnerPortfolio }>(
    `/api/shi/portfolio?${params.toString()}`,
  );
  return body.portfolio;
}

/* --------------------- Data Coverage · Flood (DC-1) --------------------- */

export async function shiFloodAtPoint(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}): Promise<{
  flood: import("@/lib/shi/flood-fema").FloodFact;
  coverageReady: boolean;
}> {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch(`/api/shi/flood?${params.toString()}`);
}

/* --------------------- Data Coverage · Utilities (DC-2) --------------------- */

export async function shiUtilitiesAtPoint(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}): Promise<{
  utilities: import("@/lib/shi/utilities-ccn").UtilitiesFact;
  coverageReady: boolean;
}> {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch(`/api/shi/utilities?${params.toString()}`);
}

/* --------------------- Data Coverage · Environment (DC-3) --------------------- */

export async function shiEnvironmentAtPoint(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}): Promise<{
  environment: import("@/lib/shi/environment-desk").EnvironmentDesk;
}> {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch(`/api/shi/environment?${params.toString()}`);
}

/* --------------------- Data Coverage · Deeds dark store (DC-5) --------------------- */

export async function shiDeedsForParcel(opts: {
  countyFips: string;
  propId?: string | null;
  lat?: number | null;
  lng?: number | null;
}): Promise<{
  deeds: import("@/lib/shi/deeds-clerk").DeedsFact;
  coverageReady: boolean;
  dark: boolean;
}> {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  if (opts.propId) params.set("propId", opts.propId);
  if (opts.lat != null && Number.isFinite(opts.lat)) {
    params.set("lat", String(opts.lat));
  }
  if (opts.lng != null && Number.isFinite(opts.lng)) {
    params.set("lng", String(opts.lng));
  }
  return shiFetch(`/api/shi/deeds?${params.toString()}`);
}

/* --------------------- Neighbors · CAD polygon (N1) --------------------- */

export async function shiParcelNeighbors(opts: {
  propId: string;
  source: string;
  countyFips: string;
  cadOwnerId?: string | null;
  bufferM?: number;
}): Promise<{
  version: string;
  neighbors: import("@/lib/shi/parcel-neighbors").ParcelNeighborsResult;
  county: { fips: string; name: string };
}> {
  const params = new URLSearchParams();
  params.set("propId", opts.propId);
  params.set("source", opts.source);
  params.set("countyFips", opts.countyFips);
  if (opts.cadOwnerId) params.set("cadOwnerId", opts.cadOwnerId);
  if (opts.bufferM != null && Number.isFinite(opts.bufferM)) {
    params.set("bufferM", String(opts.bufferM));
  }
  return shiFetch(`/api/shi/neighbors?${params.toString()}`);
}

/* --------------------- Corridors · Traffic (Wave 1) --------------------- */

export async function shiCorridorsTraffic(countyFips: string) {
  const params = new URLSearchParams();
  params.set("countyFips", countyFips);
  return shiFetch<import("@/lib/shi/corridors").CorridorsTrafficPayload>(
    `/api/shi/corridors/traffic?${params.toString()}`,
  );
}

/** C2.0-C — approx frontage + dual-road + data confidence for a parcel. */
export async function shiCorridorsParcelLocation(opts: {
  propId: string;
  source?: string;
  countyFips: string;
  lat?: number;
  lng?: number;
}) {
  const params = new URLSearchParams();
  params.set("propId", opts.propId);
  params.set("countyFips", opts.countyFips);
  if (opts.source) params.set("source", opts.source);
  if (opts.lat != null) params.set("lat", String(opts.lat));
  if (opts.lng != null) params.set("lng", String(opts.lng));
  return shiFetch<{
    intel: import("@/lib/shi/corridor-frontage").ParcelLocationIntel;
    position: import("@/lib/shi/parcel-position").ParcelPositionRecord;
    profile: import("@/lib/shi/parcel-position-profile").ParcelPositionProfile;
    context: import("@/lib/shi/parcel-position-context").ParcelPositionContext;
    commercial: import("@/lib/shi/corridor-exposure").CommercialExposureScore;
    trafficAssoc: import("@/lib/shi/corridor-parcel-traffic").ParcelTrafficAssociation;
    trafficSummary: ReturnType<
      typeof import("@/lib/shi/corridor-parcel-traffic").parcelTrafficSummary
    >;
    honesty: { frontageLabel: string; surveyed: boolean; note: string };
    cacheNote: string | null;
  }>(`/api/shi/corridors/parcel-location?${params.toString()}`);
}

export async function shiCorridorsAsk(opts: {
  q: string;
  context: import("@/lib/shi/corridor-ask").CorridorAskContext;
}) {
  return shiFetch<{
    answer: import("@/lib/shi/corridor-ask").CorridorAskAnswer;
  }>("/api/shi/corridors/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiArchieBrief(opts: {
  property: ShiPropertyDetail;
  exactOwnerCount: number;
  possibleOwnerCount: number;
  matches: ShiOwnerMatch[];
  accessIntel?: import("@/lib/shi/corridor-frontage").ParcelLocationIntel | null;
  stations?: import("@/lib/shi/corridors").TrafficStation[];
  parcelNeighbors?: import("@/lib/shi/parcel-neighbors").ParcelNeighborsResult | null;
}) {
  return shiFetch<{
    brief: import("@/lib/shi/archie-phase1").ArchiePropertyBrief;
  }>("/api/shi/archie/brief", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiCorridorsCompare(opts: {
  left: import("@/lib/shi/corridor-analysis").CorridorAnalysisResult;
  right: import("@/lib/shi/corridor-analysis").CorridorAnalysisResult;
  labels?: { left?: string; right?: string };
}) {
  return shiFetch<{
    compare: import("@/lib/shi/corridor-compare").CorridorCompareResult;
  }>("/api/shi/corridors/compare", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiGrowthScenario(opts: {
  countyName: string;
  assumptions: import("@/lib/shi/growth-scenarios").ScenarioAssumptions;
  watch: import("@/lib/shi/growth-watch").GrowthWatchArea | null;
  station: import("@/lib/shi/corridors").TrafficStation | null;
  countyStations: import("@/lib/shi/corridors").TrafficStation[];
}) {
  return shiFetch<{
    result: import("@/lib/shi/growth-scenarios").GrowthScenarioResult;
  }>("/api/shi/corridors/growth-scenario", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiIntelligenceScenario(opts: {
  subjectCadValue: number | null | undefined;
  taxYearCount: number;
  lookalike: import("@/lib/shi/cad-evidence").CadLookalikeBand | null;
  assumptions: import("@/lib/shi/intelligence-scenarios").IntelligenceScenarioAssumptions;
}) {
  return shiFetch<{
    result: import("@/lib/shi/intelligence-scenarios").IntelligenceScenarioResult;
  }>("/api/shi/intelligence/scenario", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

/** After ranking — load THIS parcel's position so Sites/Compare can differ. */
export async function shiAttachPositionToRankedSites(
  sites: import("@/lib/shi/corridor-exposure").RankedSite[],
  countyFips: string,
): Promise<import("@/lib/shi/corridor-exposure").RankedSite[]> {
  return Promise.all(
    sites.map(async (site) => {
      try {
        const body = await shiCorridorsParcelLocation({
          propId: site.propId,
          source: site.source,
          countyFips,
          lat: site.lat,
          lng: site.lng,
        });
        return {
          ...site,
          position: body.position ?? null,
          intel: body.intel ?? null,
        };
      } catch {
        return site;
      }
    }),
  );
}

/** C2.0-D — Find Strongest Sites in a drawn area (commercial-exposure-v1). */
export async function shiCorridorsStrongestSites(opts: {
  countyFips: string;
  boundary: import("@/lib/geo").DrawnBoundary;
  limit?: number;
  lens?: "mode" | "commercial";
}) {
  return shiFetch<{
    sites: import("@/lib/shi/corridor-exposure").RankedSite[];
    parcelCount: number;
    capped: boolean;
    honesty: string;
  }>("/api/shi/corridors/strongest-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiCorridorsProjects(opts: {
  countyFips: string;
  bbox?: readonly [number, number, number, number];
}) {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  if (opts.bbox) params.set("bbox", opts.bbox.join(","));
  return shiFetch<import("@/lib/shi/txdot-projects").TxdotProjectsPayload>(
    `/api/shi/corridors/projects?${params.toString()}`,
  );
}

/** Corridors V.1 — draw an area → development intelligence (server compose). */
export async function shiCorridorsAnalyze(opts: {
  boundary: import("@/lib/geo").DrawnBoundary;
  countyFips: string;
}) {
  const body = await shiFetch<{
    analysis: import("@/lib/shi/corridor-analysis").CorridorAnalysisResult;
  }>("/api/shi/corridors/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
  return body.analysis;
}

export async function shiMultifamilyParcel(opts: {
  propId: string;
  source: string;
  countyFips: string;
  lat: number;
  lng: number;
  acres?: number | null;
  address?: string | null;
  ownerName?: string | null;
  frontageFt?: number | null;
  primaryRoad?: string | null;
  secondaryRoad?: string | null;
}): Promise<{ read: import("@/lib/shi/multifamily-read").MultifamilyRead }> {
  const params = new URLSearchParams();
  params.set("propId", opts.propId);
  params.set("source", opts.source);
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  if (opts.acres != null) params.set("acres", String(opts.acres));
  if (opts.address) params.set("address", opts.address);
  if (opts.ownerName) params.set("ownerName", opts.ownerName);
  if (opts.frontageFt != null) params.set("frontageFt", String(opts.frontageFt));
  if (opts.primaryRoad) params.set("primaryRoad", opts.primaryRoad);
  if (opts.secondaryRoad) params.set("secondaryRoad", opts.secondaryRoad);
  return shiFetch(`/api/shi/multifamily/parcel?${params.toString()}`);
}

export async function shiMultifamilyReview(opts: {
  countyFips: string;
  boundary: import("@/lib/geo").DrawnBoundary;
}): Promise<{
  review: import("@/lib/shi/multifamily-review").MultifamilyReviewResult;
}> {
  return shiFetch("/api/shi/multifamily/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiResearchPick(opts: {
  candidates: import("@/lib/shi/parcel-position-objective").LookCandidate[];
  objective?: import("@/lib/shi/parcel-position-objective").PositionObjective;
}) {
  return shiFetch<{
    worthALook: import("@/lib/shi/parcel-position-area").WorthALookItem[];
  }>("/api/shi/research/pick", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiResearchModeReview(opts: {
  mode: import("@/lib/shi/research-modes").ResearchModeId;
  sites: import("@/lib/shi/corridor-exposure").RankedSite[];
  parcelCount?: number;
  totalAcres?: number | null;
  medianAcres?: number | null;
}) {
  return shiFetch<{
    review: import("@/lib/shi/research-mode-reason").ModeReviewResult;
  }>("/api/shi/research/mode-review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

export async function shiResearchCompareSites(opts: {
  sites: import("@/lib/shi/corridor-property-compare").PropertyCompareSite[];
  stations: import("@/lib/shi/corridors").TrafficStation[];
  mode?: import("@/lib/shi/research-modes").ResearchModeId;
}) {
  return shiFetch<{
    compare: import("@/lib/shi/corridor-property-compare").PropertyCompareResult;
  }>("/api/shi/research/compare-sites", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts),
  });
}

/* --------------------- Subdivide Stage 3 (selection / sources) --------------------- */

export async function shiSubdivideTopology(opts: {
  parcels: import("@/lib/shi/subdivide-topology").SubdivideParcelInput[];
}): Promise<{
  topology: import("@/lib/shi/subdivide-topology").SubdivideTopologyResult;
}> {
  return shiFetch("/api/shi/subdivide/topology", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ parcels: opts.parcels }),
  });
}

export async function shiSubdivideSoils(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}) {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch<{
    soils: Awaited<
      ReturnType<typeof import("@/lib/shi/subdivide-ssurgo").fetchSsurgoAtPoint>
    >;
    county: { fips: string; name: string };
  }>(`/api/shi/subdivide/soils?${params.toString()}`);
}

export async function shiSubdivideAtlas14(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}) {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch<{
    atlas14: Awaited<
      ReturnType<
        typeof import("@/lib/shi/subdivide-atlas14").fetchAtlas14AtPoint
      >
    >;
    county: { fips: string; name: string };
  }>(`/api/shi/subdivide/atlas14?${params.toString()}`);
}

export async function shiSubdivideNlcd(opts: {
  countyFips: string;
  lat: number;
  lng: number;
}) {
  const params = new URLSearchParams();
  params.set("countyFips", opts.countyFips);
  params.set("lat", String(opts.lat));
  params.set("lng", String(opts.lng));
  return shiFetch<{
    nlcd: Awaited<
      ReturnType<typeof import("@/lib/shi/subdivide-nlcd").fetchNlcdAtPoint>
    >;
    county: { fips: string; name: string };
  }>(`/api/shi/subdivide/nlcd?${params.toString()}`);
}
