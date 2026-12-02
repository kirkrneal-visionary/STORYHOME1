"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Loader2, Search } from "lucide-react";
import { useStorySoundOptional } from "@/components/sound/SoundProvider";
import {
  ShiResearchAccessDesk,
  type ResearchAccessDeskTab,
} from "@/components/broker/intelligence/ShiResearchAccessDesk";
import { ShiResearchPanelHost } from "@/components/broker/intelligence/ShiResearchDesktopDrawer";
import { ShiWorkspaceBar } from "@/components/broker/intelligence/ShiWorkspaceBar";
import { ShiParcelRecordBody } from "@/components/broker/intelligence/ShiParcelRecordBody";
import { ShiCountyChangeFeed } from "@/components/broker/intelligence/ShiCountyChangeFeed";
import { ShiMarketFramesPanel } from "@/components/broker/intelligence/ShiMarketFramesPanel";
import { ShiResearchDestinationNav } from "@/components/broker/intelligence/ShiResearchDestinationNav";
import { ShiResearchSavedPanel } from "@/components/broker/intelligence/ShiResearchSavedPanel";
import { ShiCorridorsAskPanel } from "@/components/broker/intelligence/ShiCorridorsAskPanel";
import {
  ShiResearchMap,
  type ShiMapHandle,
  type ShiMapSelect,
} from "@/components/broker/intelligence/ShiResearchMap";
import {
  ShiSubdivideDesk,
  type ShiSubdivideDeskProps,
  type SubdivideMapAction,
  type SubdivideSheetSection,
} from "@/components/broker/intelligence/ShiSubdivideDesk";
import { formatSubdivideAcres } from "@/lib/shi/subdivide-desk";

const SUBDIVIDE_MAP_ACTION_HEADER: Record<
  Exclude<SubdivideMapAction, null>,
  string
> = {
  select: "Select parcels on map",
  frontage: "Choose frontage on map",
  entrance: "Set the entrance on the map",
  edit: "Edit layout on map",
};
import {
  askScopeLabel,
  defaultResearchDestination,
  mapChromeHiddenForSnap,
  type PropertyDetailRow,
  type ResearchDestination,
} from "@/lib/shi/research-destinations";
import {
  CAD_SEARCH_FIELDS,
  cadSearchPlaceholder,
  type CadSearchField,
} from "@/lib/cad-layers";
import type { DrawnBoundary } from "@/lib/geo";
import { track } from "@/lib/analytics";
import { makeShiAcronym } from "@/lib/shi/acronym";
import {
  analysisForDisplay,
  attachAnalyzeContext,
  boundaryFingerprint,
  canSaveCurrentAnalysis,
  nextAnalyzeGeneration,
  shouldApplyAnalysis,
} from "@/lib/shi/analyze-context";
import { validateBoundaryCaps } from "@/lib/shi/boundary-caps";
import { SHI_CAPS } from "@/lib/shi/caps";
import { nextFrameColor } from "@/lib/shi/frame-colors";
import { fitThumbnailDataUrl } from "@/lib/shi/thumbnail";
import { AVAILABLE_COUNTIES } from "@/lib/supabase/parcels";
import {
  consumeOpenSavedFrame,
  shiAddProspect,
  shiGetFarm,
  shiAnalyzeArea,
  shiWorthALook,
  shiCreateFarm,
  shiCreateFolder,
  shiFreshness,
  shiGetFrame,
  shiGetProperty,
  shiFloodAtPoint,
  shiUtilitiesAtPoint,
  shiEnvironmentAtPoint,
  shiDeedsForParcel,
  shiCorridorsTraffic,
  shiCorridorsParcelLocation,
  shiAttachPositionToRankedSites,
  shiCorridorsAsk,
  shiCorridorsStrongestSites,
  shiMultifamilyParcel,
  shiMultifamilyReview,
  shiResearchCompareSites,
  shiResearchModeReview,
  shiResearchPick,
  shiParcelNeighbors,
  shiListFolders,
  shiOwnerMatches,
  shiSaveFrame,
  shiSearch,
} from "@/lib/shi/client";
import { isLaunchCorridorFips } from "@/lib/shi/corridors";
import type {
  TrafficCorridorSegment,
  TrafficStation,
} from "@/lib/shi/corridors";
import type { ParcelLocationIntel } from "@/lib/shi/corridor-frontage";
import type { ParcelNeighborsResult } from "@/lib/shi/parcel-neighbors";
import type { CorridorAskAnswer } from "@/lib/shi/corridor-ask";
import type { WorthALookItem } from "@/lib/shi/parcel-position-area";
import type { ParcelPositionRecord } from "@/lib/shi/parcel-position";
import type { ParcelPositionProfile } from "@/lib/shi/parcel-position-profile";
import type { ParcelPositionContext } from "@/lib/shi/parcel-position-context";
import type {
  LookCandidate,
  PositionObjective,
} from "@/lib/shi/parcel-position-objective";
import type { RankedSite } from "@/lib/shi/corridor-exposure";
import {
  RESEARCH_MODES,
  researchModeFromSaved,
  type ResearchModeChip,
  type ResearchModeId,
} from "@/lib/shi/research-modes";
import type { ModeReviewResult } from "@/lib/shi/research-mode-reason";
import type { MultifamilyRead } from "@/lib/shi/multifamily-read";
import type { MultifamilyReviewResult } from "@/lib/shi/multifamily-review";
import {
  toggleCompareSite,
  type PropertyCompareResult,
} from "@/lib/shi/corridor-property-compare";
import type { CorridorParcelPick } from "@/lib/shi/corridor-parcel-traffic";
import { formatShiVaultError } from "@/lib/shi/vault-errors";
import {
  buildFarmHandoffFrame,
  farmHandoffHasLiveParcels,
  isFarmHandoffId,
} from "@/lib/shi/farm-map-memory";
import {
  RESEARCH_WORKSPACE_VERSION,
  WORKSPACE_COPY,
  drawerWidthPx,
  readWorkspaceSnapshot,
  workspaceContext,
  workspaceLayout,
  writeWorkspaceSnapshot,
  sheetSnapAfterSelect,
  sheetSnapAfterDraw,
  type WorkspaceLayout,
  type WorkspaceSheetSnap,
} from "@/lib/shi/research-workspace";
import type {
  ShiAreaAnalysis,
  ShiCountyFreshness,
  ShiDiscoverPin,
  ShiLocalFrame,
  ShiOwnerMatch,
  ShiPropertyDetail,
  ShiPropertySummary,
  ShiSavedFrame,
  ShiStudyFolder,
} from "@/lib/shi/types";
import type { FloodFact } from "@/lib/shi/flood-fema";
import type { UtilitiesFact } from "@/lib/shi/utilities-ccn";
import type { EnvironmentDesk } from "@/lib/shi/environment-desk";
import type { DeedsFact } from "@/lib/shi/deeds-clerk";
import { cn } from "@/lib/utils";

function money(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

const EMPTY_WORTH: WorthALookItem[] = [];

function acres(n: number | null | undefined) {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ac`;
}

type ResearchProps = {
  researchMode?: ResearchModeId;
  onChangeResearchMode?: () => void;
  onRestoreResearchMode?: (mode: ResearchModeId) => void;
  onOpenMarketStudy?: () => void;
  /** @deprecated Use onOpenMarketStudy */
  onOpenVault?: () => void;
  /** @deprecated Use onOpenMarketStudy */
  onOpenFarms?: () => void;
};

/**
 * Archie's Research — map room + Research card. Market Frames live in the card.
 * Market Study is its own tile (not crammed here).
 */
export function PropertyIntelligenceView({
  researchMode = "general",
  onChangeResearchMode,
  onRestoreResearchMode,
  onOpenMarketStudy,
  onOpenVault,
  onOpenFarms,
}: ResearchProps = {}) {
  const openMarketStudy =
    onOpenMarketStudy ?? onOpenVault ?? onOpenFarms;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const sound = useStorySoundOptional();
  const [query, setQuery] = useState("");
  const [field, setField] = useState<CadSearchField>("all");
  const [source, setSource] = useState(() => readWorkspaceSnapshot()?.source ?? "");
  const [results, setResults] = useState<ShiPropertySummary[]>([]);
  const [indexNote, setIndexNote] = useState<string | null>(null);
  const [selected, setSelected] = useState<ShiPropertyDetail | null>(null);
  const [floodFact, setFloodFact] = useState<FloodFact | null>(null);
  const [utilitiesFact, setUtilitiesFact] = useState<UtilitiesFact | null>(
    null,
  );
  const [parcelSection, setParcelSection] = useState<PropertyDetailRow | null>(
    null,
  );
  const [destination, setDestination] = useState<ResearchDestination>(() =>
    defaultResearchDestination({ hasProperty: false, hasFrame: false }),
  );
  const [askScopeLocked, setAskScopeLocked] = useState<"property" | "area" | null>(
    null,
  );
  const [environmentDesk, setEnvironmentDesk] =
    useState<EnvironmentDesk | null>(null);
  const [deedsFact, setDeedsFact] = useState<DeedsFact | null>(null);
  const [accessIntel, setAccessIntel] = useState<ParcelLocationIntel | null>(
    null,
  );
  const [positionProfile, setPositionProfile] =
    useState<ParcelPositionProfile | null>(null);
  const [positionContext, setPositionContext] =
    useState<ParcelPositionContext | null>(null);
  const [parcelNeighbors, setParcelNeighbors] =
    useState<ParcelNeighborsResult | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessTrafficOn, setAccessTrafficOn] = useState(false);
  const [accessTrafficLoading, setAccessTrafficLoading] = useState(false);
  const [accessSegments, setAccessSegments] = useState<TrafficCorridorSegment[]>(
    [],
  );
  const [accessStations, setAccessStations] = useState<TrafficStation[]>([]);
  const [accessDeskTab, setAccessDeskTab] = useState<ResearchAccessDeskTab>("ask");
  const [askAnswer, setAskAnswer] = useState<CorridorAskAnswer | null>(null);
  const [rankedSites, setRankedSites] = useState<RankedSite[]>([]);
  const [strongestLoading, setStrongestLoading] = useState(false);
  const [strongestNote, setStrongestNote] = useState("");
  const [comparePicks, setComparePicks] = useState<CorridorParcelPick[]>([]);
  const [propertyCompare, setPropertyCompare] =
    useState<PropertyCompareResult | null>(null);
  const [compareIntelById, setCompareIntelById] = useState<
    Record<string, ParcelLocationIntel | null>
  >({});
  const [comparePositionById, setComparePositionById] = useState<
    Record<string, ParcelPositionRecord | null>
  >({});
  const [modeReview, setModeReview] = useState<ModeReviewResult | null>(null);
  const [mfReview, setMfReview] = useState<MultifamilyReviewResult | null>(null);
  const [mfRead, setMfRead] = useState<MultifamilyRead | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [workspaceMenu, setWorkspaceMenu] = useState(false);
  const [sheetSnap, setSheetSnap] = useState<WorkspaceSheetSnap>(() => {
    const snap = readWorkspaceSnapshot()?.sheetSnap ?? "peek";
    if (
      typeof window !== "undefined" &&
      workspaceLayout(window.innerWidth) === "sheet" &&
      (snap === "expanded" || snap === "full")
    ) {
      return "peek";
    }
    return snap;
  });
  /** Subdivide desk hosted in this Research sheet (replaces Property while active). */
  const [subdivideDesk, setSubdivideDesk] =
    useState<ShiSubdivideDeskProps | null>(null);
  const [subdivideSection, setSubdivideSection] =
    useState<SubdivideSheetSection>("land");
  const [subdivideMapAction, setSubdivideMapAction] =
    useState<SubdivideMapAction>(null);
  const subdivideWasActiveRef = useRef(false);
  const sheetSnapBeforeSubdivideRef = useRef<WorkspaceSheetSnap | null>(null);
  const [expandedMap, setExpandedMap] = useState(
    () => readWorkspaceSnapshot()?.expandedMap !== false,
  );
  const [drawerOpen, setDrawerOpen] = useState(
    () => readWorkspaceSnapshot()?.drawerOpen !== false,
  );
  const [layout, setLayout] = useState<WorkspaceLayout>("sheet");
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const [drawerW, setDrawerW] = useState(380);
  const [matches, setMatches] = useState<ShiOwnerMatch[]>([]);
  const [matchNote, setMatchNote] = useState("");
  const [exactCount, setExactCount] = useState(0);
  const [possibleCount, setPossibleCount] = useState(0);
  const [frames, setFrames] = useState<ShiLocalFrame[]>([]);
  const [activeFrameId, setActiveFrameId] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ShiAreaAnalysis | null>(null);
  const [areaError, setAreaError] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const analyzeGenRef = useRef(0);
  const [analyzeGen, setAnalyzeGen] = useState(0);
  const [folders, setFolders] = useState<ShiStudyFolder[]>([]);
  const [saving, setSaving] = useState(false);
  const [freshness, setFreshness] = useState<ShiCountyFreshness[]>([]);
  const [error, setError] = useState("");
  const [searching, startSearch] = useTransition();
  const [loadingProperty, setLoadingProperty] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [savingProspect, setSavingProspect] = useState(false);
  const [prospectMsg, setProspectMsg] = useState("");
  const [discoverPins, setDiscoverPins] = useState<ShiDiscoverPin[]>([]);
  const [worthALook, setWorthALook] = useState<WorthALookItem[] | null>(null);
  const [lookCandidates, setLookCandidates] = useState<LookCandidate[]>([]);
  const [lookObjective, setLookObjective] =
    useState<PositionObjective>("road_position");
  const lookObjectiveRef = useRef<PositionObjective>("road_position");
  lookObjectiveRef.current = lookObjective;
  const [worthLoading, setWorthLoading] = useState(false);
  const mapRef = useRef<ShiMapHandle | null>(null);
  const persistViewTimer = useRef(0);
  const savedMapView = useMemo(() => {
    const snap = readWorkspaceSnapshot();
    if (
      snap?.mapCenterLat == null ||
      snap?.mapCenterLng == null ||
      snap?.mapZoom == null
    ) {
      return null;
    }
    return {
      centerLat: snap.mapCenterLat,
      centerLng: snap.mapCenterLng,
      zoom: snap.mapZoom,
    };
  }, []);
  const persistMapView = useCallback(
    (view: { centerLat: number; centerLng: number; zoom: number }) => {
      window.clearTimeout(persistViewTimer.current);
      persistViewTimer.current = window.setTimeout(() => {
        writeWorkspaceSnapshot({
          mapCenterLat: view.centerLat,
          mapCenterLng: view.centerLng,
          mapZoom: view.zoom,
        });
      }, 400);
    },
    [],
  );
  const openedPropRef = useRef<string | null>(null);
  const ownerPortfolioRef = useRef<HTMLDivElement | null>(null);
  const countyLockRef = useRef<{ selectedSource?: string; filterSource: string }>(
    { filterSource: "" },
  );
  const frameSeq = useRef(1);
  const openedFrameRef = useRef<string | null>(null);

  const countyName =
    AVAILABLE_COUNTIES.find((c) => c.source === source)?.name ?? "";

  useEffect(() => {
    countyLockRef.current = {
      selectedSource: selected?.source,
      filterSource: source,
    };
  }, [selected?.source, source]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await shiFreshness();
        if (!cancelled) setFreshness(rows);
      } catch {
        /* optional */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const sync = () => {
      const w = window.innerWidth;
      setLayout(workspaceLayout(w));
      setDrawerW(drawerWidthPx(w));
    };
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (expandedMap) root.dataset.mapExpanded = "true";
    else delete root.dataset.mapExpanded;
    root.dataset.workspaceLayout = layout;
    return () => {
      delete root.dataset.mapExpanded;
      delete root.dataset.workspaceLayout;
    };
  }, [expandedMap, layout]);

  useEffect(() => {
    writeWorkspaceSnapshot({
      expandedMap,
      drawerOpen,
      sheetSnap,
    });
  }, [expandedMap, drawerOpen, sheetSnap]);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => mapRef.current?.resize());
    return () => window.cancelAnimationFrame(id);
  }, [layout, drawerOpen, drawerW, expandedMap]);

  const loadMatches = useCallback(async (property: ShiPropertyDetail) => {
    try {
      const res = await shiOwnerMatches({
        source: property.source,
        propId: property.propId,
        cadOwnerId: property.cadOwnerId,
        ownerName: property.ownerName,
      });
      setMatches(res.matches);
      setMatchNote(res.note);
      setExactCount(res.exactCount);
      setPossibleCount(res.possibleCount);
    } catch {
      setMatches([]);
      setMatchNote("Could not load owner relationships.");
      setExactCount(0);
      setPossibleCount(0);
    }
  }, []);

  const refreshFolders = useCallback(async (countySource: string) => {
    if (!countySource) {
      setFolders([]);
      return;
    }
    try {
      setFolders(await shiListFolders(countySource));
    } catch (e) {
      setFolders([]);
      setAreaError(formatShiVaultError(e));
    }
  }, []);

  const openProperty = useCallback(
    async (opts: {
      propId: string;
      source?: string;
      countyFips?: string;
      preferredSource?: string;
      nearLat?: number;
      nearLng?: number;
    }) => {
      setLoadingProperty(true);
      setError("");
      const lock = countyLockRef.current;
      try {
        const property = await shiGetProperty({
          ...opts,
          // Stay in the county the agent is researching when prop_ids collide.
          preferredSource:
            opts.preferredSource ||
            opts.source ||
            lock.selectedSource ||
            lock.filterSource ||
            undefined,
        });
        if (!property) {
          setError("Property not found");
          setSelected(null);
          setFloodFact(null);
          setUtilitiesFact(null);
          setMfRead(null);
          setEnvironmentDesk(null);
          setDeedsFact(null);
          setAccessIntel(null);
          setPositionProfile(null);
          setPositionContext(null);
          setMatches([]);
          setParcelNeighbors(null);
          setDiscoverPins([]);
          return;
        }
        setSelected(property);
        setParcelSection(null);
        setSearchOpen(false);
        setDestination((d) => (d === "ask" ? d : "property"));
        setSheetSnap((s) => sheetSnapAfterSelect(layoutRef.current, s));
        setFloodFact(null);
        setUtilitiesFact(null);
        setMfRead(null);
        setEnvironmentDesk(null);
        setDeedsFact(null);
        setAccessIntel(null);
        setPositionProfile(null);
        setPositionContext(null);
        setParcelNeighbors(null);
        setDiscoverPins([]);
        if (property.countyFips) {
          track("archie_parcel_opened", { county_fips: property.countyFips });
        }
        // Keep search / frames county aligned with the opened parcel.
        if (property.source && property.source !== countyLockRef.current.filterSource) {
          setSource(property.source);
          void refreshFolders(property.source);
        }
        void loadMatches(property);
        /* DC-1…5 — flood · utilities · environment · deeds dark; retract when userReveal false. */
        if (
          property.countyFips &&
          property.centroidLat != null &&
          property.centroidLng != null
        ) {
          const fips = property.countyFips;
          const lat = property.centroidLat;
          const lng = property.centroidLng;
          void shiFloodAtPoint({ countyFips: fips, lat, lng })
            .then((body) => {
              setFloodFact(body.flood?.userReveal ? body.flood : null);
            })
            .catch(() => {
              setFloodFact(null);
            });
          void shiUtilitiesAtPoint({ countyFips: fips, lat, lng })
            .then((body) => {
              setUtilitiesFact(
                body.utilities?.userReveal ? body.utilities : null,
              );
            })
            .catch(() => {
              setUtilitiesFact(null);
            });
          if (researchMode === "multifamily") {
            void shiMultifamilyParcel({
              propId: property.propId,
              source: property.source,
              countyFips: fips,
              lat,
              lng,
              acres: property.legalAcreage,
              address: property.situsAddress,
              ownerName: property.ownerName,
            })
              .then((body) => setMfRead(body.read))
              .catch(() => setMfRead(null));
          }
          void shiEnvironmentAtPoint({ countyFips: fips, lat, lng })
            .then((body) => {
              setEnvironmentDesk(body.environment ?? null);
            })
            .catch(() => {
              setEnvironmentDesk(null);
            });
          void shiDeedsForParcel({
            countyFips: fips,
            propId: property.propId,
            lat,
            lng,
          })
            .then((body) => {
              setDeedsFact(body.deeds?.userReveal ? body.deeds : null);
            })
            .catch(() => {
              setDeedsFact(null);
            });
          /* R1 — Access desk facts inside Research (same APIs as Corridors). */
          if (isLaunchCorridorFips(fips)) {
            setAccessLoading(true);
            void shiCorridorsParcelLocation({
              propId: property.propId,
              source: property.source,
              countyFips: fips,
              lat,
              lng,
            })
              .then((body) => {
                setAccessIntel(body.intel ?? null);
                setPositionProfile(body.profile ?? null);
                setPositionContext(body.context ?? null);
              })
              .catch(() => {
                setAccessIntel(null);
                setPositionProfile(null);
                setPositionContext(null);
              })
              .finally(() => {
                setAccessLoading(false);
              });
            /* N1 — CAD polygon neighbors (soft-fail empty). */
            void shiParcelNeighbors({
              propId: property.propId,
              source: property.source,
              countyFips: fips,
              cadOwnerId: property.cadOwnerId,
            })
              .then((body) => {
                setParcelNeighbors(body.neighbors ?? null);
              })
              .catch(() => {
                setParcelNeighbors(null);
              });
          } else {
            setAccessIntel(null);
            setPositionProfile(null);
            setPositionContext(null);
            setParcelNeighbors(null);
            setAccessLoading(false);
          }
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not load property");
      } finally {
        setLoadingProperty(false);
      }
    },
    [loadMatches, refreshFolders, researchMode],
  );

  const openFromMap = useCallback(
    (sel: ShiMapSelect) => {
      const lock = countyLockRef.current;
      void openProperty({
        propId: sel.propId,
        source: sel.source,
        countyFips: sel.countyFips,
        preferredSource:
          sel.preferredSource || lock.selectedSource || lock.filterSource,
        nearLat: sel.lat,
        nearLng: sel.lng,
      });
    },
    [openProperty],
  );

  function runSearch(e?: React.FormEvent) {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setError("Enter at least 2 characters");
      return;
    }
    setError("");
    startSearch(async () => {
      try {
        const { results: rows, indexNote: note } = await shiSearch({
          q,
          field,
          source: source || undefined,
          limit: 30,
        });
        setResults(rows);
        setIndexNote(note);
        if (rows.length === 1) {
          void openProperty({
            propId: rows[0].propId,
            source: rows[0].source,
            countyFips: rows[0].countyFips ?? undefined,
          });
        }
      } catch (err) {
        setResults([]);
        setError(err instanceof Error ? err.message : "Search failed");
      }
    });
  }

  function onCountyChange(next: string) {
    setSource(next);
    writeWorkspaceSnapshot({ source: next });
    void refreshFolders(next);
  }

  function createFrame(boundary: DrawnBoundary): boolean {
    if (frames.length >= SHI_CAPS.maxFramesOnMap) {
      setAreaError(
        `Map frame limit (${SHI_CAPS.maxFramesOnMap}). Remove a frame first.`,
      );
      return false;
    }
    if (!source) {
      setAreaError("Pick a county before drawing market frames");
      return false;
    }
    const cap = validateBoundaryCaps(boundary);
    if (!cap.ok) {
      setAreaError(cap.error);
      return false;
    }
    const n = frameSeq.current++;
    const name = `Frame ${n}`;
    const localId =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `frame-${n}-${Date.now()}`;
    const frame: ShiLocalFrame = {
      localId,
      countySource: source,
      name,
      acronym: makeShiAcronym(name),
      color: nextFrameColor(frames.length),
      boundary,
      analysis: null,
    };
    setFrames((prev) => [...prev, frame]);
    setActiveFrameId(localId);
    setAnalysis(null);
    setAreaError("");
    setSheetSnap(sheetSnapAfterDraw(layoutRef.current));
    setDestination((d) => (d === "ask" ? d : "area"));
    return true;
  }

  function onFramesChange(next: ShiLocalFrame[]) {
    setFrames(next);
    const stillActive =
      activeFrameId != null && next.some((f) => f.localId === activeFrameId);
    if (!stillActive) {
      setActiveFrameId(null);
      setAnalysis(null);
      setAreaError("");
    }
    // Allow Vault → Research reopen of the same memory after remove.
    if (
      openedFrameRef.current &&
      !next.some(
        (f) =>
          f.savedId === openedFrameRef.current ||
          f.localId === openedFrameRef.current,
      )
    ) {
      openedFrameRef.current = null;
    }
  }

  async function runAreaAnalyze() {
    const active = frames.find((f) => f.localId === activeFrameId);
    if (!active) {
      setAreaError("Select or draw a market frame first");
      return;
    }
    const frameCounty = active.countySource || source;
    if (!frameCounty) {
      setAreaError("Pick a county before analyzing");
      return;
    }
    // Keep the search selector aligned with the frame's locked county.
    if (frameCounty !== source) {
      setSource(frameCounty);
      void refreshFolders(frameCounty);
    }
    const requestId = analyzeGenRef.current;
    const resultFingerprint = boundaryFingerprint(active.boundary, frameCounty);
    setAnalyzing(true);
    setAreaError("");
    setWorthALook(null);
    setLookCandidates([]);
    try {
      const raw = await shiAnalyzeArea({
        boundary: active.boundary,
        source: frameCounty,
      });
      const result = attachAnalyzeContext(raw, {
        requestId,
        countySource: frameCounty,
        boundary: active.boundary,
      });
      const stillCurrent = shouldApplyAnalysis({
        currentId: analyzeGenRef.current,
        resultId: requestId,
        currentFingerprint: resultFingerprint,
        resultFingerprint,
      });
      if (!stillCurrent) return;
      setAnalysis(result);
      setFrames((prev) =>
        prev.map((f) =>
          f.localId === active.localId
            ? { ...f, countySource: frameCounty, analysis: result }
            : f,
        ),
      );
      const fips =
        AVAILABLE_COUNTIES.find((c) => c.source === frameCounty)?.fips || "";
      if (
        fips &&
        isLaunchCorridorFips(fips) &&
        result.parcels.length > 0
      ) {
        setWorthLoading(true);
        try {
          const look = await shiWorthALook({
            countyFips: fips,
            parcels: result.parcels.slice(0, 48).map((p) => ({
              propId: p.propId,
              lat: p.centroidLat,
              lng: p.centroidLng,
              acres: p.legalAcreage,
            })),
            objective: lookObjectiveRef.current,
          });
          if (analyzeGenRef.current !== requestId) return;
          setLookCandidates(look.candidates ?? []);
          setWorthALook(look.worthALook);
        } catch {
          if (analyzeGenRef.current !== requestId) return;
          setWorthALook(null);
          setLookCandidates([]);
        } finally {
          if (analyzeGenRef.current === requestId) setWorthLoading(false);
        }
      }
    } catch (e) {
      if (analyzeGenRef.current !== requestId) return;
      setAnalysis(null);
      setWorthALook(null);
      setLookCandidates([]);
      setAreaError(e instanceof Error ? e.message : "Area analysis failed");
    } finally {
      if (analyzeGenRef.current === requestId) setAnalyzing(false);
    }
  }

  async function createFolder(
    name: string,
    countyForFolder?: string,
  ): Promise<ShiStudyFolder> {
    const county = countyForFolder || source;
    if (!county) throw new Error("Pick a county first");
    const folder = await shiCreateFolder({ name, countySource: county });
    await refreshFolders(county);
    if (county !== source) {
      setSource(county);
    }
    return folder;
  }

  async function saveActiveAsFarm(name: string) {
    const active = frames.find((f) => f.localId === activeFrameId);
    if (!active) throw new Error("Select a market frame first");
    const county = active.countySource || source;
    if (!county) throw new Error("Pick a county before saving a farm");
    const fp = boundaryFingerprint(active.boundary, county);
    const gate = canSaveCurrentAnalysis({
      analyzing,
      analysis: active.analysis ?? analysis,
      currentFingerprint: fp,
      currentCounty: county,
    });
    if (!gate.ok) throw new Error("Analyze this frame before saving");
    setSaving(true);
    setAreaError("");
    try {
      const view = mapRef.current?.getView();
      const countyLabel =
        AVAILABLE_COUNTIES.find((c) => c.source === county)?.name ?? countyName;
      let thumb: string | null = null;
      try {
        thumb =
          (await mapRef.current?.captureMapMemory(active.boundary)) ??
          mapRef.current?.captureThumbnail() ??
          null;
      } catch {
        try {
          thumb = mapRef.current?.captureThumbnail() ?? null;
        } catch {
          thumb = null;
        }
      }
      if (thumb) {
        try {
          thumb = await fitThumbnailDataUrl(thumb);
        } catch {
          /* keep original snap */
        }
      }
      await shiCreateFarm({
        name,
        countySource: county,
        countyName: countyLabel,
        boundary: active.boundary,
        mapCenterLat: view?.centerLat,
        mapCenterLng: view?.centerLng,
        mapZoom: view?.zoom,
        thumbnailDataUrl: thumb,
        claimedCounty: county,
        claimedFingerprint: fp,
      });
      track("farm_created", { source_surface: "research" });
    } finally {
      setSaving(false);
    }
  }

  async function saveActiveFrame(name: string, folderId: string) {
    const active = frames.find((f) => f.localId === activeFrameId);
    if (!active) throw new Error("Select a market frame first");
    const folder = folders.find((f) => f.id === folderId);
    const county = folder?.countySource || active.countySource || source;
    const fp = boundaryFingerprint(active.boundary, county);
    const gate = canSaveCurrentAnalysis({
      analyzing,
      analysis: active.analysis ?? analysis,
      currentFingerprint: fp,
      currentCounty: county,
    });
    if (!gate.ok) throw new Error("Analyze this frame before saving");
    setSaving(true);
    setAreaError("");
    try {
      // Map Memory: fit frame → snap → downscale. Snap failure must not cancel save.
      let thumb: string | null = null;
      try {
        thumb =
          (await mapRef.current?.captureMapMemory(active.boundary)) ??
          mapRef.current?.captureThumbnail() ??
          null;
      } catch {
        try {
          thumb = mapRef.current?.captureThumbnail() ?? null;
        } catch {
          thumb = null;
        }
      }
      if (thumb) {
        try {
          thumb = await fitThumbnailDataUrl(thumb);
        } catch {
          /* keep original snap */
        }
      }
      const view = mapRef.current?.getView();
      const saved = await shiSaveFrame({
        folderId,
        name,
        color: active.color,
        boundary: active.boundary,
        analysis: active.analysis ?? undefined,
        mapCenterLat: view?.centerLat,
        mapCenterLng: view?.centerLng,
        mapZoom: view?.zoom,
        thumbnailDataUrl: thumb,
        frameId: active.savedId,
        researchMode,
        claimedCounty: county,
        claimedFingerprint: fp,
      });
      track("study_saved", { source_surface: "research" });
      const savedCounty =
        saved.snapshot?.metrics?.countySource || active.countySource;
      setFrames((prev) =>
        prev.map((f) =>
          f.localId === active.localId
            ? {
                ...f,
                savedId: saved.id,
                folderId: saved.folderId,
                countySource: savedCounty,
                name: saved.name,
                acronym: saved.acronym,
                analysis: saved.snapshot
                  ? ({
                      ...saved.snapshot.metrics,
                      parcels: saved.snapshot.metrics.parcels ?? [],
                    } as ShiAreaAnalysis)
                  : f.analysis,
              }
            : f,
        ),
      );
      if (saved.snapshot?.metrics) {
        const savedCountySource = savedCounty || county;
        setAnalysis({
          ...(saved.snapshot.metrics as ShiAreaAnalysis),
          parcels: saved.snapshot.metrics.parcels ?? [],
          countySource: savedCountySource,
          boundaryFingerprint: boundaryFingerprint(
            active.boundary,
            savedCountySource,
          ),
        });
      }
      await refreshFolders(savedCounty || source);
    } catch (e) {
      setAreaError(formatShiVaultError(e));
      throw e;
    } finally {
      setSaving(false);
    }
  }

  function loadSavedFrame(frame: ShiSavedFrame) {
    const localId = frame.id;
    const countyFromSnap = frame.snapshot?.metrics?.countySource || "";
    const existing = frames.find(
      (f) => f.savedId === frame.id || f.localId === frame.id,
    );
    if (existing) {
      setActiveFrameId(existing.localId);
      if (countyFromSnap && countyFromSnap !== source) {
        setSource(countyFromSnap);
        void refreshFolders(countyFromSnap);
      }
    } else {
      if (frames.length >= SHI_CAPS.maxFramesOnMap) {
        setAreaError(`Map frame limit (${SHI_CAPS.maxFramesOnMap}).`);
        return;
      }
      const useSnap =
        Boolean(frame.snapshot?.metrics) &&
        (!isFarmHandoffId(frame.id) || farmHandoffHasLiveParcels(frame));
      const local: ShiLocalFrame = {
        localId,
        savedId: frame.id,
        folderId: frame.folderId,
        countySource: countyFromSnap || source,
        name: frame.name,
        acronym: frame.acronym,
        color: frame.color,
        boundary: frame.boundary,
        analysis:
          useSnap && frame.snapshot
            ? ({
                ...frame.snapshot.metrics,
                parcels: frame.snapshot.metrics.parcels ?? [],
                countySource: countyFromSnap || source,
                boundaryFingerprint: boundaryFingerprint(
                  frame.boundary,
                  countyFromSnap || source,
                ),
              } as ShiAreaAnalysis)
            : null,
      };
      setFrames((prev) => [...prev, local]);
      setActiveFrameId(localId);
      if (local.countySource && local.countySource !== source) {
        setSource(local.countySource);
        void refreshFolders(local.countySource);
      }
    }
    const useSnap =
      Boolean(frame.snapshot?.metrics) &&
      (!isFarmHandoffId(frame.id) || farmHandoffHasLiveParcels(frame));
    if (useSnap && frame.snapshot?.metrics) {
      const snapCounty = countyFromSnap || source;
      setAnalysis({
        ...(frame.snapshot.metrics as ShiAreaAnalysis),
        parcels: frame.snapshot.metrics.parcels ?? [],
        countySource: snapCounty,
        boundaryFingerprint: boundaryFingerprint(frame.boundary, snapCounty),
      });
    }
    mapRef.current?.fitBoundary(frame.boundary);
  }

  function clearOpenFrameParams() {
    const params = new URLSearchParams(searchParams.toString());
    if (
      !params.has("openFrame") &&
      !params.has("openFarm") &&
      !params.has("folderId") &&
      !params.has("handoff") &&
      !params.has("t")
    ) {
      return;
    }
    params.delete("openFrame");
    params.delete("openFarm");
    params.delete("folderId");
    params.delete("handoff");
    params.delete("t");
    const q = params.toString();
    const base = pathname?.includes("/intelligence")
      ? "/portal/intelligence"
      : "/portal/intelligence";
    router.replace(q ? `${base}?${q}` : base, { scroll: false });
  }

  // Prospects → Research hand-off via ?propId=&source= (& optional focus=discover)
  useEffect(() => {
    const propId = searchParams.get("propId")?.trim() || "";
    const src = searchParams.get("source")?.trim() || "";
    const countyFips = searchParams.get("countyFips")?.trim() || "";
    const focus = searchParams.get("focus")?.trim() || "";
    if (!propId) return;
    const key = `${src}:${propId}:${focus}`;
    if (openedPropRef.current === key) return;
    openedPropRef.current = key;
    void openProperty({
      propId,
      source: src || undefined,
      countyFips: countyFips || undefined,
    }).finally(() => {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("propId");
      params.delete("source");
      params.delete("countyFips");
      params.delete("focus");
      // Keep section= out of research URL
      params.delete("section");
      const q = params.toString();
      router.replace(
        q ? `/portal/intelligence?${q}` : "/portal/intelligence",
        { scroll: false },
      );
      if (focus === "discover") {
        window.setTimeout(() => {
          document
            .getElementById("archie-discover")
            ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 120);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Study Vault / Corridors → Research hand-off: sessionStorage + ?openFrame= / ?handoff=
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;

    const applyFrame = (frame: ShiSavedFrame) => {
      if (cancelled) return;
      // Sticky only while that memory is still on the map.
      if (
        openedFrameRef.current === frame.id &&
        frames.some(
          (f) => f.savedId === frame.id || f.localId === frame.id,
        )
      ) {
        setReopening(false);
        return;
      }
      openedFrameRef.current = frame.id;
      onRestoreResearchMode?.(
        researchModeFromSaved(frame.snapshot?.metrics?.researchMode),
      );
      const fromMetrics = frame.snapshot?.metrics?.countySource;
      if (fromMetrics) {
        setSource(fromMetrics);
        void refreshFolders(fromMetrics);
      }
      timer = window.setTimeout(() => {
        if (!cancelled) {
          loadSavedFrame(frame);
          setReopening(false);
        }
      }, 120);
    };

    const queued = consumeOpenSavedFrame();
    if (queued?.boundary) {
      setReopening(true);
      applyFrame(queued);
      clearOpenFrameParams();
      // Drop Corridors handoff query noise after consume.
      const params = new URLSearchParams(searchParams.toString());
      if (params.has("handoff") || params.has("t")) {
        params.delete("handoff");
        params.delete("t");
        const q = params.toString();
        router.replace(q ? `/portal/intelligence?${q}` : "/portal/intelligence", {
          scroll: false,
        });
      }
      return () => {
        cancelled = true;
        if (timer) window.clearTimeout(timer);
      };
    }

    const openFarm = searchParams.get("openFarm")?.trim() || "";
    if (openFarm) {
      setReopening(true);
      void (async () => {
        try {
          const farm = await shiGetFarm(openFarm);
          if (cancelled || !farm?.boundary) {
            if (!cancelled) setReopening(false);
            return;
          }
          applyFrame(buildFarmHandoffFrame(farm, farm.live));
        } catch (e) {
          if (!cancelled) {
            setReopening(false);
            setAreaError(
              e instanceof Error ? e.message : "Could not reopen farm on the map",
            );
          }
        } finally {
          if (!cancelled) clearOpenFrameParams();
        }
      })();
      return () => {
        cancelled = true;
        if (timer) window.clearTimeout(timer);
      };
    }

    const openFrame = searchParams.get("openFrame")?.trim() || "";
    if (!openFrame) return;

    setReopening(true);
    void (async () => {
      try {
        const frame = await shiGetFrame(openFrame);
        if (cancelled || !frame?.boundary) {
          if (!cancelled) setReopening(false);
          return;
        }
        applyFrame(frame);
      } catch (e) {
        if (!cancelled) {
          setReopening(false);
          setAreaError(
            e instanceof Error ? e.message : "Could not reopen saved frame",
          );
        }
      } finally {
        if (!cancelled) clearOpenFrameParams();
      }
    })();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const selectedFresh =
    selected &&
    freshness.find(
      (c) =>
        c.countyFips === selected.countyFips ||
        c.countyName === selected.countyName,
    );

  const activeFrame = frames.find((f) => f.localId === activeFrameId) ?? null;
  const analyzeCounty = activeFrame?.countySource || source;
  const currentFingerprint = activeFrame
    ? boundaryFingerprint(activeFrame.boundary, analyzeCounty)
    : "";
  const analyzeContextKey = `${activeFrameId ?? ""}:${currentFingerprint}`;

  useEffect(() => {
    const next = nextAnalyzeGeneration(analyzeGenRef.current);
    analyzeGenRef.current = next;
    setAnalyzeGen(next);
  }, [analyzeContextKey]);

  const displayAnalysis = analysisForDisplay({
    analysis,
    currentFingerprint,
    currentCounty: analyzeCounty,
  });
  const saveGate = canSaveCurrentAnalysis({
    analyzing,
    analysis,
    currentFingerprint,
    currentCounty: analyzeCounty,
  });

  const launchFips =
    selected?.countyFips ||
    AVAILABLE_COUNTIES.find((c) => c.source === source)?.fips ||
    "";

  const ensureAccessStations = useCallback(async () => {
    if (!launchFips || !isLaunchCorridorFips(launchFips)) return;
    if (accessStations.length > 0) return;
    try {
      const body = await shiCorridorsTraffic(launchFips);
      setAccessSegments(body.segments ?? []);
      setAccessStations(body.stations ?? []);
    } catch {
      /* Ask still works with empty stations */
    }
  }, [launchFips, accessStations.length]);

  useEffect(() => {
    const mode = searchParams.get("mode");
    const tab = searchParams.get("accessTab");
    if (mode === "access") {
      void ensureAccessStations();
      if (tab === "sites" || tab === "compare" || tab === "ask") {
        setAccessDeskTab(tab);
      }
    }
  }, [searchParams, ensureAccessStations]);

  /* P2 — load planning stations for Archie spatial brief when a launch-county parcel is open */
  useEffect(() => {
    if (!selected) return;
    if (!launchFips || !isLaunchCorridorFips(launchFips)) return;
    void ensureAccessStations();
  }, [selected?.propId, launchFips, ensureAccessStations, selected]);

  useEffect(() => {
    if (comparePicks.length < 2) {
      setPropertyCompare(null);
      return;
    }
    let cancelled = false;
    void shiResearchCompareSites({
      sites: comparePicks.map((pick) => ({
        pick,
        intel: compareIntelById[pick.propId] ?? null,
        position: comparePositionById[pick.propId] ?? null,
      })),
      stations: accessStations,
      mode: researchMode,
    })
      .then((body) => {
        if (!cancelled) setPropertyCompare(body.compare);
      })
      .catch(() => {
        if (!cancelled) setPropertyCompare(null);
      });
    return () => {
      cancelled = true;
    };
  }, [comparePicks, compareIntelById, comparePositionById, accessStations, researchMode]);

  const runAsk = useCallback(
    (q: string) => {
      void ensureAccessStations();
      const scope = askScopeLabel({
        hasProperty: Boolean(selected),
        hasFrame: Boolean(activeFrame?.boundary),
      });
      setAskScopeLocked((prev) => prev ?? scope);
      setDestination("ask");
      const pick: CorridorParcelPick | null =
        selected &&
        selected.centroidLat != null &&
        selected.centroidLng != null
          ? {
              propId: selected.propId,
              source: selected.source,
              countyFips: selected.countyFips ?? undefined,
              situsAddress: selected.situsAddress,
              ownerName: selected.ownerName,
              legalAcreage: selected.legalAcreage,
              marketValue: selected.marketValue,
              lat: selected.centroidLat,
              lng: selected.centroidLng,
              geojson: null,
            }
          : null;
      void shiCorridorsAsk({
        q,
        context: {
          countyName:
            selected?.countyName ||
            AVAILABLE_COUNTIES.find((c) => c.source === source)?.name ||
            "County",
          stations: accessStations,
          watchAreas: [],
          selectedParcel: pick,
          selectedStation: null,
          parcelIntel: accessIntel,
          rankedSites,
          hasAnalysisBoundary: Boolean(activeFrame?.boundary),
          compareCount: comparePicks.length,
          flood: floodFact,
          utilities: utilitiesFact,
          environment: environmentDesk,
        },
      }).then(({ answer }) => {
        setAskAnswer(answer);
        if (answer.hint === "run_strongest") {
          setAccessDeskTab("sites");
          setDestination("area");
        }
        if (answer.hint === "open_compare") {
          setAccessDeskTab("compare");
          setDestination("area");
        }
      });
    },
    [
      ensureAccessStations,
      selected,
      source,
      accessStations,
      accessIntel,
      rankedSites,
      activeFrame?.boundary,
      comparePicks.length,
      floodFact,
      utilitiesFact,
      environmentDesk,
      askScopeLocked,
    ],
  );

  const findStrongestSites = useCallback(async () => {
    if (!activeFrame?.boundary) {
      setStrongestNote("Select or draw a market frame first.");
      return;
    }
    if (!launchFips || !isLaunchCorridorFips(launchFips)) {
      setStrongestNote("Strongest Sites works in the launch 7 counties.");
      return;
    }
    setStrongestLoading(true);
    setStrongestNote(`Reviewing this study area for ${RESEARCH_MODES[researchMode].displayName}…`);
    try {
      const body = await shiCorridorsStrongestSites({
        countyFips: launchFips,
        boundary: activeFrame.boundary,
        limit: 24,
        lens: "mode",
      });
      const sites = body.sites.length
        ? await shiAttachPositionToRankedSites(body.sites, launchFips)
        : body.sites;
      const { review } = await shiResearchModeReview({
        mode: researchMode,
        sites,
        parcelCount: body.parcelCount,
        totalAcres: activeFrame.analysis?.totalAcres ?? null,
        medianAcres: activeFrame.analysis?.medianAcres ?? null,
      });
      const ordered = review.items
        .map((item) => sites.find((s) => s.propId === item.propId))
        .filter((s): s is RankedSite => Boolean(s));
      setRankedSites(ordered);
      setModeReview(review);
      if (researchMode === "multifamily" && activeFrame?.boundary) {
        try {
          const mf = await shiMultifamilyReview({
            countyFips: launchFips,
            boundary: activeFrame.boundary,
          });
          setMfReview(mf.review);
          setStrongestNote(
            `${mf.review.parcelsReviewed.toLocaleString("en-US")} parcels reviewed. ${mf.review.closerStudyCount.toLocaleString("en-US")} have enough land and evidence for closer study.`,
          );
        } catch {
          setMfReview(null);
          setStrongestNote(
            ordered.length
              ? review.excludedWhy ||
                  review.tieNote ||
                  `${review.reviewLabel}: ${ordered.length} of ${body.parcelCount.toLocaleString("en-US")} parcels have enough evidence for this question.`
              : review.excludedWhy || "Not enough evidence to review sites in this outline.",
          );
        }
      } else {
        setMfReview(null);
        setStrongestNote(
          ordered.length
            ? review.excludedWhy ||
                review.tieNote ||
                `${review.reviewLabel}: ${ordered.length} of ${body.parcelCount.toLocaleString("en-US")} parcels have enough evidence for this question.`
            : review.excludedWhy || "Not enough evidence to review sites in this outline.",
        );
      }
      setAccessDeskTab("sites");
      void ensureAccessStations();
    } catch (e) {
      setRankedSites([]);
      setModeReview(null);
      setStrongestNote(
        e instanceof Error
          ? e.message
          : "Could not review sites for this area.",
      );
    } finally {
      setStrongestLoading(false);
    }
  }, [activeFrame?.boundary, activeFrame?.analysis, launchFips, ensureAccessStations, researchMode]);

  const onToggleCompareFromSite = useCallback(
    (site: RankedSite) => {
      const pick: CorridorParcelPick = {
        propId: site.propId,
        source: site.source,
        lat: site.lat,
        lng: site.lng,
        situsAddress: site.situsAddress,
        ownerName: site.ownerName,
        legalAcreage: site.legalAcreage,
        marketValue: site.marketValue,
      };
      setComparePicks((prev) => {
        const next = toggleCompareSite(prev, pick);
        const added =
          next.some((p) => p.propId === pick.propId) &&
          !prev.some((p) => p.propId === pick.propId);
        const removed =
          prev.some((p) => p.propId === pick.propId) &&
          !next.some((p) => p.propId === pick.propId);
        if (removed) {
          setCompareIntelById((map) => {
            const { [pick.propId]: _drop, ...rest } = map;
            return rest;
          });
          setComparePositionById((map) => {
            const { [pick.propId]: _drop, ...rest } = map;
            return rest;
          });
        }
        if (added) {
          if (site.intel) {
            setCompareIntelById((map) => ({
              ...map,
              [pick.propId]: site.intel ?? null,
            }));
          }
          if (site.position) {
            setComparePositionById((map) => ({
              ...map,
              [pick.propId]: site.position ?? null,
            }));
          } else if (launchFips) {
            void shiCorridorsParcelLocation({
              propId: pick.propId,
              source: pick.source,
              countyFips: launchFips,
              lat: pick.lat,
              lng: pick.lng,
            })
              .then((body) => {
                setCompareIntelById((map) => ({
                  ...map,
                  [pick.propId]: body.intel ?? null,
                }));
                setComparePositionById((map) => ({
                  ...map,
                  [pick.propId]: body.position ?? null,
                }));
              })
              .catch(() => {
                /* Soft-fail — acres still compare. */
              });
          }
        }
        return next;
      });
    },
    [launchFips],
  );

  useEffect(() => {
    if (rankedSites.length === 0) return;
    let cancelled = false;
    void shiResearchModeReview({
      mode: researchMode,
      sites: rankedSites,
      parcelCount: analysis?.parcelCount,
      totalAcres: analysis?.totalAcres ?? null,
      medianAcres: analysis?.medianAcres ?? null,
    }).then(({ review }) => {
      if (cancelled) return;
      const ordered = review.items
        .map((item) => rankedSites.find((s) => s.propId === item.propId))
        .filter((s): s is RankedSite => Boolean(s));
      setModeReview(review);
      if (researchMode !== "multifamily") setMfReview(null);
      if (
        ordered.length &&
        ordered.map((s) => s.propId).join() !== rankedSites.map((s) => s.propId).join()
      ) {
        setRankedSites(ordered);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [researchMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const onModeChip = useCallback(
    (chip: ResearchModeChip) => {
      if (chip.action === "site_review") {
        setAccessDeskTab("sites");
        void findStrongestSites();
        return;
      }
      if (chip.action === "compare") {
        setAccessDeskTab("compare");
        return;
      }
      if (chip.action === "similar") {
        document.getElementById("archie-discover")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
        return;
      }
      if (chip.action === "owner") {
        setDestination("property");
        setParcelSection("ownership");
        setSheetSnap((s) =>
          s === "collapsed" || s === "peek" ? "expanded" : s,
        );
        return;
      }
      if (chip.ask) runAsk(chip.ask);
    },
    [findStrongestSites, runAsk],
  );

  const sheetCtx = workspaceContext({
    hasProperty: Boolean(selected),
    hasFrame: Boolean(activeFrame?.boundary),
    hasAnalysis: Boolean(displayAnalysis || mfReview || modeReview),
    askOpen: destination === "ask",
  });

  const sheetCompact =
    layout === "sheet" &&
    (sheetSnap === "peek" || sheetSnap === "collapsed");

  const subdivideActive = subdivideDesk != null;

  useEffect(() => {
    if (subdivideActive && !subdivideWasActiveRef.current) {
      sheetSnapBeforeSubdivideRef.current = sheetSnap;
      setSheetSnap((s) => (s === "collapsed" || s === "full" ? "peek" : s));
      setDestination("property");
      setParcelSection(null);
    }
    if (!subdivideActive && subdivideWasActiveRef.current) {
      const prior = sheetSnapBeforeSubdivideRef.current;
      if (prior) setSheetSnap(prior);
      sheetSnapBeforeSubdivideRef.current = null;
      setSubdivideSection("land");
      setSubdivideMapAction(null);
    }
    subdivideWasActiveRef.current = subdivideActive;
    // sheetSnap intentionally read once on enter only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subdivideActive]);

  useEffect(() => {
    if (!subdivideActive) return;
    if (subdivideMapAction) {
      // Peek (not collapsed): map stays primary, Done/Cancel stay usable.
      setSheetSnap("peek");
      return;
    }
    setSheetSnap((s) => (s === "collapsed" ? "peek" : s));
  }, [subdivideActive, subdivideMapAction]);

  const askScope =
    askScopeLocked ??
    askScopeLabel({
      hasProperty: Boolean(selected),
      hasFrame: Boolean(activeFrame?.boundary),
    });

  const researchSearch = (
        <section data-workspace-search className="space-y-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
            <Search className="h-4 w-4 text-gold" />
            Search
          </h3>
          <form onSubmit={runSearch} className="space-y-2">
            <label className="block text-[11px] font-semibold text-[var(--muted)]">
              County
              <select
                value={source}
                onChange={(e) => onCountyChange(e.target.value)}
                className="field-input mt-1 h-auto py-2"
              >
                <option value="">Select county (required for frames)</option>
                {AVAILABLE_COUNTIES.map((c) => (
                  <option key={c.source} value={c.source}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-semibold text-[var(--muted)]">
              Field
              <select
                value={field}
                onChange={(e) => setField(e.target.value as CadSearchField)}
                className="field-input mt-1 h-auto py-2"
              >
                {CAD_SEARCH_FIELDS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-[11px] font-semibold text-[var(--muted)]">
              Query
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={cadSearchPlaceholder(field)}
                className="field-input mt-1 h-auto py-2"
              />
            </label>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-navy text-sm font-bold text-gold disabled:opacity-60"
            >
              {searching ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Search className="h-4 w-4" />
              )}
              Search properties
            </button>
          </form>

          {error ? (
            <p className="mt-2 text-xs font-semibold text-red-700">{error}</p>
          ) : null}
          {indexNote ? (
            <p className="mt-2 text-[11px] text-[var(--muted)]">{indexNote}</p>
          ) : null}

          <ul className="mt-2 space-y-1">
            {results.length === 0 && !searching ? (
              <li className="py-2 text-center text-xs text-[var(--muted)]">
                Results appear here. Or tap a parcel on the map.
              </li>
            ) : null}
            {results.map((r) => {
              const active =
                selected?.propId === r.propId && selected?.source === r.source;
              return (
                <li key={`${r.source}:${r.propId}`}>
                  <button
                    type="button"
                    onClick={() =>
                      void openProperty({
                        propId: r.propId,
                        source: r.source,
                        countyFips: r.countyFips ?? undefined,
                      })
                    }
                    className={cn(
                      "w-full rounded-xl border px-3 py-2.5 text-left transition-colors",
                      active
                        ? "border-gold bg-gold/10"
                        : "border-hairline hover:border-gold/50 hover:bg-[var(--background)]",
                    )}
                  >
                    <p className="truncate text-sm font-bold text-ink">
                      {r.situsAddress ||
                        r.legalDescription ||
                        `Parcel ${r.propId}`}
                    </p>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {r.ownerName || "Owner unknown"}
                    </p>
                    <p className="mt-0.5 font-mono text-[10px] text-[var(--muted)]">
                      {r.countyName} · ID {r.propId}
                      {r.legalAcreage != null
                        ? ` · ${acres(r.legalAcreage)}`
                        : ""}
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
  );

  const researchHeader = (
    <div className="min-w-0 space-y-2">
      <div className="min-w-0">
        <p className="truncate font-serif text-base font-bold text-ink">
          {subdivideActive
            ? "Subdivide"
            : destination === "property"
              ? "Property"
              : destination === "area"
                ? activeFrame?.boundary
                  ? "Market Frame"
                  : "Area"
                : destination === "saved"
                  ? "Saved"
                  : "Ask Archie"}
        </p>
        <p className="truncate text-[15px] text-[color-mix(in_srgb,var(--paper)_82%,transparent)]">
          {subdivideActive && subdivideDesk
            ? subdivideMapAction
              ? SUBDIVIDE_MAP_ACTION_HEADER[subdivideMapAction]
              : `${subdivideDesk.parcels.length} parcel${subdivideDesk.parcels.length === 1 ? "" : "s"} · ${formatSubdivideAcres(subdivideDesk.topology?.combinedCalculatedAcres ?? null)} ac`
            : destination === "property"
              ? selected
                ? selected.situsAddress ||
                  selected.legalDescription ||
                  `CAD #${selected.propId}`
                : WORKSPACE_COPY.idleTitle
              : destination === "area"
                ? activeFrame?.name ||
                  countyName ||
                  "County or Market Frame"
                : destination === "saved"
                  ? "Frames, Farms, and studies"
                  : askScope === "property"
                    ? "Scope: selected property"
                    : "Scope: area"}
        </p>
      </div>
      {sheetCompact || subdivideActive ? null : (
        <ShiResearchDestinationNav
          active={destination}
          onChange={(id) => {
            setDestination(id);
            if (id !== "property") setParcelSection(null);
            if (id === "ask" && !askScopeLocked) {
              setAskScopeLocked(
                askScopeLabel({
                  hasProperty: Boolean(selected),
                  hasFrame: Boolean(activeFrame?.boundary),
                }),
              );
            }
          }}
        />
      )}
    </div>
  );

  return (
    <div
      data-research-workspace={RESEARCH_WORKSPACE_VERSION}
      data-workspace-layout={layout}
      data-sheet-snap={layout === "sheet" ? sheetSnap : undefined}
      data-map-expanded={expandedMap ? "true" : "false"}
    >
      <div data-workspace-stage>
      <div data-map-pane>
      <ShiWorkspaceBar
        mode={researchMode}
        searchOpen={searchOpen}
        expandedMap={expandedMap}
        showExpand={layout === "drawer"}
        onToggleExpandedMap={() => setExpandedMap((v) => !v)}
        onExit={() => {
          setExpandedMap(false);
          onChangeResearchMode?.();
        }}
        onSearch={() => {
          setSearchOpen((v) => !v);
          setSheetSnap((s) => (s === "collapsed" ? "peek" : s));
        }}
        onMenu={() => setWorkspaceMenu((v) => !v)}
      />
      {workspaceMenu ? (
        <div
          data-workspace-menu-panel
          className="pointer-events-auto absolute right-2 z-40 w-56 space-y-1 rounded-xl story-glass p-2"
        >
          <button
            type="button"
            className="w-full rounded-lg px-3 py-2 text-left text-[12px] text-ink hover:bg-white/5"
            onClick={() => {
              setWorkspaceMenu(false);
              openMarketStudy?.();
            }}
          >
            Market Study
          </button>
        </div>
      ) : null}
        <ShiResearchMap
          ref={mapRef}
          researchMode={researchMode}
          selected={selected}
          related={matches}
          initialView={savedMapView}
          onViewChange={persistMapView}
          discoverPins={discoverPins}
          lookPins={worthALook ?? EMPTY_WORTH}
          frames={frames}
          activeFrameId={activeFrameId}
          canDrawFrames={Boolean(source)}
          onFramesChange={onFramesChange}
          onActiveFrameIdChange={setActiveFrameId}
          onCreateFrame={createFrame}
          onSelectParcel={openFromMap}
          accessTrafficOn={accessTrafficOn}
          accessTrafficLoading={accessTrafficLoading}
          accessSegments={accessSegments}
          accessStations={accessStations}
          onAccessTrafficToggle={() => {
            const next = !accessTrafficOn;
            setAccessTrafficOn(next);
            if (!next) return;
            const fips =
              selected?.countyFips ||
              AVAILABLE_COUNTIES.find((c) => c.source === source)?.fips ||
              "";
            if (!fips || !isLaunchCorridorFips(fips)) {
              setAreaError(
                "Traffic overlay works in the launch 7 counties — pick a launch county parcel first.",
              );
              setAccessTrafficOn(false);
              return;
            }
            if (accessSegments.length > 0) return;
            setAccessTrafficLoading(true);
            void shiCorridorsTraffic(fips)
              .then((body) => {
                setAccessSegments(body.segments ?? []);
                setAccessStations(body.stations ?? []);
              })
              .catch(() => {
                setAccessSegments([]);
                setAccessStations([]);
                setAreaError("Could not load traffic overlay for this county.");
                setAccessTrafficOn(false);
              })
              .finally(() => {
                setAccessTrafficLoading(false);
              });
          }}
          chromeHidden={
            layout === "sheet" && mapChromeHiddenForSnap(sheetSnap)
          }
          onSubdivideDeskChange={setSubdivideDesk}
          subdivideSection={subdivideSection}
          onSubdivideSectionChange={setSubdivideSection}
          subdivideMapAction={subdivideMapAction}
          onSubdivideMapActionChange={setSubdivideMapAction}
          onSubdivideRevealSheet={() => {
            setSubdivideSection("results");
            setSheetSnap((snap) =>
              snap === "collapsed" || snap === "peek" ? "expanded" : snap,
            );
          }}
          className="absolute inset-0 h-full w-full min-h-0"
        />

      {activeFrame?.boundary && !displayAnalysis ? (
        <div
          data-workspace-frame-toast
          className="pointer-events-auto absolute top-[4.75rem] left-2 z-20 max-w-[18rem] rounded-xl story-glass px-3 py-2"
        >
          <p className="font-mono text-[10px] font-bold tracking-wide text-gold uppercase">
            {analyzing
              ? WORKSPACE_COPY.analyzePending
              : analysis
                ? WORKSPACE_COPY.analyzeStale
                : WORKSPACE_COPY.frameReady}
          </p>
          <p className="mt-0.5 text-[12px] text-ink">{activeFrame.name}</p>
          <button
            type="button"
            onClick={() => void runAreaAnalyze()}
            disabled={analyzing}
            className="mt-2 inline-flex h-8 items-center rounded-lg bg-navy px-3 text-[11px] font-bold text-gold disabled:opacity-50"
          >
            {analyzing ? WORKSPACE_COPY.analyzePending : WORKSPACE_COPY.analyzeCta}
          </button>
        </div>
      ) : null}

      </div>
      <ShiResearchPanelHost
        layout={layout}
        snap={sheetSnap}
        onSnap={setSheetSnap}
        drawerOpen={drawerOpen}
        onDrawerOpenChange={setDrawerOpen}
        drawerWidthPx={drawerW}
        context={sheetCtx}
        header={researchHeader}
      >
          {searchOpen ? researchSearch : null}
          {subdivideActive && subdivideDesk ? (
            layout === "sheet" &&
            sheetSnap === "collapsed" &&
            !subdivideMapAction ? (
              <ShiSubdivideDesk {...subdivideDesk} compact />
            ) : (
              <div data-sheet-detail data-research-subdivide-panel className="space-y-3">
                <ShiSubdivideDesk
                  {...subdivideDesk}
                  compact={false}
                  section={subdivideSection}
                  onSectionChange={setSubdivideSection}
                  mapAction={subdivideMapAction}
                  onMapActionChange={setSubdivideMapAction}
                />
              </div>
            )
          ) : sheetCompact ? (
            <div data-sheet-compact-preview className="space-y-1">
              {destination === "property" && selected ? (
                <>
                  <p className="truncate text-sm font-semibold text-[var(--paper)]">
                    {selected.ownerName || "Owner not listed"}
                  </p>
                  <p className="truncate text-[11px] text-[var(--muted)]">
                    {[
                      acres(selected.legalAcreage),
                      selected.countyName,
                    ]
                      .filter((part) => part && part !== "—")
                      .join(" · ")}
                  </p>
                </>
              ) : (
                <p className="text-[12px] text-[var(--muted)]">
                  Drag up for{" "}
                  {destination === "ask"
                    ? "Ask Archie"
                    : destination === "saved"
                      ? "Saved"
                      : destination === "area"
                        ? "Area"
                        : "Property"}
                </p>
              )}
            </div>
          ) : (
            <div
              data-sheet-detail
              data-research-destination-panel={destination}
              className="space-y-4"
            >
              {destination === "property" ? (
                loadingProperty ? (
                  <div className="mt-8 flex justify-center text-[var(--muted)]">
                    <Loader2 className="h-5 w-5 animate-spin" />
                  </div>
                ) : !selected ? (
                  <div data-workspace-idle className="space-y-3">
                    <p className="text-sm text-[var(--muted)]">
                      {WORKSPACE_COPY.idleBody}
                    </p>
                  </div>
                ) : (
                  <div className="mt-1 space-y-4">
                    {!parcelSection ? (
                      <div data-property-identity>
                        <p className="text-sm font-semibold text-[var(--paper)]">
                          {selected.ownerName || "Owner not listed"}
                        </p>
                        <p className="mt-0.5 text-[12px] text-[var(--muted)]">
                          {[
                            acres(selected.legalAcreage),
                            selected.countyName,
                            selected.propertyCategory,
                          ]
                            .filter((part) => part && part !== "—")
                            .join(" · ")}
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          <Chip
                            stale={selected.freshness.stale}
                            label={selected.freshness.label}
                          />
                          {selectedFresh ? (
                            <Chip
                              stale={selectedFresh.stale}
                              label={`County ${selectedFresh.stale ? "stale" : "fresh"}`}
                            />
                          ) : null}
                          {selected.absentAt ? (
                            <Chip stale label="Missing from latest full pull" />
                          ) : null}
                        </div>
                        {selected.absentAt ? (
                          <p className="mt-2 text-[10px] leading-relaxed text-[var(--muted)]">
                            Archie marked this parcel absent on a full-county CAD
                            pull (not a deed or sale). Cleared automatically when
                            seen again.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                    <ShiParcelRecordBody
                      selected={selected}
                      exactCount={exactCount}
                      possibleCount={possibleCount}
                      matches={matches}
                      matchNote={matchNote}
                      accessIntel={accessIntel}
                      accessLoading={accessLoading}
                      accessStations={accessStations}
                      positionProfile={positionProfile}
                      positionContext={positionContext}
                      parcelNeighbors={parcelNeighbors}
                      floodFact={floodFact}
                      utilitiesFact={utilitiesFact}
                      environmentDesk={environmentDesk}
                      deedsFact={deedsFact}
                      displayAnalysis={displayAnalysis}
                      researchMode={researchMode}
                      mfRead={mfRead}
                      parcelSection={parcelSection}
                      onParcelSection={setParcelSection}
                      ownerPortfolioRef={ownerPortfolioRef}
                      onFocusAskAccess={() => {
                        setDestination("ask");
                        setAccessDeskTab("ask");
                        if (!askScopeLocked) {
                          setAskScopeLocked(
                            askScopeLabel({
                              hasProperty: true,
                              hasFrame: Boolean(activeFrame?.boundary),
                            }),
                          );
                        }
                      }}
                      onOpenProperty={(opts) => void openProperty(opts)}
                      onDiscoverPinsChange={setDiscoverPins}
                      onPortfolioRelated={setMatches}
                      onOpenFarms={openMarketStudy}
                      savingProspect={savingProspect}
                      prospectMsg={prospectMsg}
                      onSaveProspect={() => {
                        setSavingProspect(true);
                        setProspectMsg("");
                        void shiAddProspect({
                          source: selected.source,
                          propId: selected.propId,
                          countyFips: selected.countyFips,
                          countyName: selected.countyName,
                          label:
                            selected.situsAddress ||
                            selected.legalDescription ||
                            `Property ${selected.propId}`,
                          ownerName: selected.ownerName,
                          situsAddress: selected.situsAddress,
                          situsCity: selected.situsCity,
                          legalAcreage: selected.legalAcreage,
                          marketValue: selected.marketValue,
                          centroidLat: selected.centroidLat,
                          centroidLng: selected.centroidLng,
                        })
                          .then((res) => {
                            if (res.created) {
                              track("prospect_created", {
                                county_fips: selected.countyFips || undefined,
                                source_surface: "research",
                                created: true,
                              });
                            }
                            setProspectMsg(
                              res.created
                                ? "Saved to Prospects."
                                : "Already in Prospects — opened existing.",
                            );
                            sound?.play("success", "study");
                          })
                          .catch((e) =>
                            setProspectMsg(
                              e instanceof Error
                                ? e.message
                                : "Could not save prospect",
                            ),
                          )
                          .finally(() => setSavingProspect(false));
                      }}
                      onOpenProspects={() =>
                        router.replace(
                          "/portal/intelligence?section=prospects",
                          { scroll: false },
                        )
                      }
                    />
                  </div>
                )
              ) : null}

              {destination === "area" ? (
                <div data-research-area className="space-y-4">
                  <div>
                    <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-gold uppercase">
                      {activeFrame?.boundary ? "Market Frame" : "County-wide"}
                    </p>
                    <p className="mt-1 text-sm font-semibold text-[var(--paper)]">
                      {activeFrame?.name ||
                        countyName ||
                        "Pick a county or draw a frame"}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--muted)]">
                      Area tools stay here. Selected parcel owner details live
                      under Property.
                    </p>
                  </div>
                  {reopening ? (
                    <div className="flex items-center gap-2 story-well px-3 py-2 text-xs font-semibold text-navy">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Opening Map Memory from Study Vault…
                    </div>
                  ) : null}
                  <ShiMarketFramesPanel
                    countySource={source}
                    countyName={countyName}
                    frames={frames}
                    activeFrameId={activeFrameId}
                    onSelectFrame={(id) => {
                      setActiveFrameId(id);
                      const f = frames.find((x) => x.localId === id);
                      setAnalysis(f?.analysis ?? null);
                      setWorthALook(null);
                      setLookCandidates([]);
                      setAreaError("");
                      if (f?.boundary) mapRef.current?.fitBoundary(f.boundary);
                    }}
                    analysis={displayAnalysis}
                    analyzing={analyzing}
                    canSave={saveGate.ok}
                    analyzeError={areaError}
                    onAnalyze={() => void runAreaAnalyze()}
                    worthALook={worthALook}
                    worthLoading={worthLoading}
                    lookObjective={lookObjective}
                    onLookObjective={(next) => {
                      setLookObjective(next);
                      if (lookCandidates.length > 0) {
                        void shiResearchPick({
                          candidates: lookCandidates,
                          objective: next,
                        }).then((body) => setWorthALook(body.worthALook));
                      }
                    }}
                    onOpenProperty={(opts) => {
                      setDestination("property");
                      void openProperty({
                        propId: opts.propId,
                        source: opts.source,
                        nearLat: opts.lat ?? undefined,
                        nearLng: opts.lng ?? undefined,
                      });
                    }}
                    folders={folders}
                    onCreateFolder={createFolder}
                    onSaveActive={saveActiveFrame}
                    saving={saving}
                    onOpenMarketStudy={() => openMarketStudy?.()}
                  />
                  {launchFips && isLaunchCorridorFips(launchFips) ? (
                    <ShiResearchAccessDesk
                      tab={
                        accessDeskTab === "ask" ? "sites" : accessDeskTab
                      }
                      onTabChange={(tab) => {
                        if (tab === "ask") {
                          setDestination("ask");
                          setAccessDeskTab("ask");
                          return;
                        }
                        setAccessDeskTab(tab);
                      }}
                      askAnswer={askAnswer}
                      onAsk={runAsk}
                      hasActiveFrame={Boolean(activeFrame?.boundary)}
                      strongestLoading={strongestLoading}
                      strongestNote={strongestNote}
                      rankedSites={rankedSites}
                      onFindStrongest={() => void findStrongestSites()}
                      onToggleCompareSite={onToggleCompareFromSite}
                      comparePropIds={
                        new Set(comparePicks.map((p) => p.propId))
                      }
                      compare={propertyCompare}
                      onClearCompare={() => {
                        setComparePicks([]);
                        setCompareIntelById({});
                        setComparePositionById({});
                      }}
                      researchMode={researchMode}
                      modeReview={modeReview}
                      mfReview={mfReview}
                      onChip={onModeChip}
                    />
                  ) : null}
                  <ShiCountyChangeFeed
                    source={source}
                    onOpenProperty={(opts) => {
                      setDestination("property");
                      void openProperty(opts);
                    }}
                  />
                </div>
              ) : null}

              {destination === "saved" ? (
                <ShiResearchSavedPanel
                  frames={frames}
                  activeFrameId={activeFrameId}
                  onSelectFrame={(id) => {
                    setActiveFrameId(id);
                    const f = frames.find((x) => x.localId === id);
                    setAnalysis(f?.analysis ?? null);
                    setWorthALook(null);
                    setLookCandidates([]);
                    setAreaError("");
                    if (f?.boundary) mapRef.current?.fitBoundary(f.boundary);
                    setDestination("area");
                  }}
                  onOpenMarketStudy={() => openMarketStudy?.()}
                />
              ) : null}

              {destination === "ask" ? (
                <div data-research-ask className="space-y-3">
                  <p
                    data-ask-scope={askScope}
                    className="rounded-lg bg-[var(--background)] px-3 py-2 text-[11px] text-[var(--muted)]"
                  >
                    Answering for{" "}
                    <span className="font-semibold text-[var(--paper)]">
                      {askScope === "property"
                        ? "the selected property"
                        : "this area"}
                    </span>
                    . Switching parcels does not clear this conversation.
                  </p>
                  <ShiCorridorsAskPanel
                    answer={askAnswer}
                    onAsk={runAsk}
                    chips={RESEARCH_MODES[researchMode].chips}
                    onChip={onModeChip}
                  />
                </div>
              ) : null}
            </div>
          )}
      </ShiResearchPanelHost>
      </div>
    </div>
  );
}


function Chip({ label, stale }: { label: string; stale: boolean }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase",
        stale
          ? "bg-gold/20 text-gold"
          : "bg-[color-mix(in_srgb,var(--paper)_12%,transparent)] text-[color-mix(in_srgb,var(--paper)_88%,transparent)]",
      )}
    >
      {label}
    </span>
  );
}
