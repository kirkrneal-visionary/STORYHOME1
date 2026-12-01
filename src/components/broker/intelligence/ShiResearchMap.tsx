"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import maplibregl from "maplibre-gl";
import type { FeatureCollection, Geometry } from "geojson";
import {
  Combine,
  Grid3x3,
  Hand,
  Layers,
  LocateFixed,
  Mountain,
  PenTool,
  Redo2,
  Route,
  Ruler,
  Undo2,
  Wrench,
  X,
} from "lucide-react";
import {
  type ShiSubdivideDeskProps,
  type SubdivideMapAction,
  type SubdivideSheetSection,
  type SubdivideSiteContext,
} from "@/components/broker/intelligence/ShiSubdivideDesk";
import {
  shiCorridorsParcelLocation,
  shiEnvironmentAtPoint,
  shiFloodAtPoint,
  shiGetProperty,
  shiSubdivideAtlas14,
  shiSubdivideNlcd,
  shiSubdivideSoils,
  shiSubdivideTopology,
} from "@/lib/shi/client";
import type { FloodFact } from "@/lib/shi/flood-fema";
import type { EnvironmentDesk } from "@/lib/shi/environment-desk";
import type { SubdivideTopologyResult } from "@/lib/shi/subdivide-topology";
import {
  DEFAULT_SUBDIVIDE_LOT_GOALS,
  SUBDIVIDE_MAX_SELECTION,
  asSubdivideGeometry,
  subdivideParcelKey,
  type SubdivideLotGoals,
  type SubdivideSelectedParcel,
} from "@/lib/shi/subdivide-desk";
import {
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
  conceptFeaturesToGeoJSON,
  generateSubdivideConcepts,
  loadSubdivideConceptDraft,
  saveSubdivideConceptDraft,
  type SubdivideCommercialAllocation,
  type SubdivideConceptBundle,
  type SubdivideConceptPresentation,
  type SubdivideConceptSiteInputs,
  type SubdivideDevGoal,
  type SubdivideAdjoiningRoad,
  type SubdividePriorities,
} from "@/lib/shi/subdivide-concept";
import { classifyRoadAccess } from "@/lib/shi/subdivide-layout";
import type { SubdivideHonestyTag } from "@/lib/shi/subdivide-honesty";
import {
  EAST_TEXAS_CENTER,
  EAST_TEXAS_DEFAULT_ZOOM,
  formatAreaIn,
  formatDistanceIn,
  pathLengthMeters,
  polygonAreaSqMeters,
  usableLngLatRing,
  type AreaUnit,
  type DistanceUnit,
  type DrawnBoundary,
  type LatLng,
} from "@/lib/geo";
import { prefetchLaunch7ImageryGen } from "@/lib/shi/launch7-imagery-gen-client";
import {
  buildStoryMapStyle,
  MAP_GOLD,
  MAP_NAVY,
  MAP_PAPER,
  MAP_SOVEREIGNTY_VERSION,
  MAP_TEAL,
  researchDemSourceSpec,
  setBaseLayerVisibility,
  setParcelOverlayVisibility,
  syncAdminBoundaryForBase,
  type MapBaseLayer,
} from "@/lib/map-style";
import {
  MAP_PARCEL_SOURCE_MAX_ZOOM,
  PARCEL_LINE_WIDTH_EXPR,
  absolutizeMapTileTemplate,
} from "@/lib/map-precision";
import { validateBoundaryCaps } from "@/lib/shi/boundary-caps";
import { SHI_CAPS } from "@/lib/shi/caps";
import { buildBoxDraftGeoJSON } from "@/lib/map-draw/box-draft";
import { buildFreehandGeoJSON } from "@/lib/map-draw/freehand-geojson";
import {
  emptyFreehandSession,
  freehandForceSeal,
  freehandPointerDown,
  freehandPointerMove,
  freehandSealPoints,
  type FreehandSession,
} from "@/lib/map-draw/freehand-session";
import {
  FREEHAND_SNAP_PX,
  FREEHAND_VERTEX_RADIUS_PX,
} from "@/lib/shi/freehand";
import type {
  ShiDiscoverPin,
  ShiLocalFrame,
  ShiOwnerMatch,
  ShiPropertyDetail,
} from "@/lib/shi/types";
import type {
  TrafficCorridorSegment,
  TrafficStation,
} from "@/lib/shi/corridors";
import { cn } from "@/lib/utils";
import {
  RESEARCH_LIDAR_CONTOURS_LAYER_ID,
  RESEARCH_LIDAR_COPY,
  RESEARCH_LIDAR_DEM_SOURCE_ID,
  RESEARCH_LIDAR_ELEV_DEFAULT,
  RESEARCH_LIDAR_ELEV_MAX,
  RESEARCH_LIDAR_ELEV_MIN,
  RESEARCH_LIDAR_LAYER_ID,
  RESEARCH_LIDAR_PIN_LAYER_ID,
  RESEARCH_LIDAR_PIN_SOURCE_ID,
  RESEARCH_LIDAR_READS,
  RESEARCH_LIDAR_READ_LAYER_ID,
  RESEARCH_LIDAR_READ_SOURCE_ID,
  RESEARCH_LIDAR_STRENGTH_DEFAULT,
  researchLidarCanvasBase,
  researchLidarTileTemplate,
  type ResearchLidarReadId,
} from "@/lib/shi/research-lidar";
import {
  RESEARCH_TERRAIN_CAMERA_MS,
  RESEARCH_TERRAIN_COPY,
  RESEARCH_TERRAIN_SKY_OFF,
  researchTerrainSkyForPitch,
  RESEARCH_VIEW_HEIGHT_DEFAULT,
  RESEARCH_VIEW_SKINS,
  cameraPitchForPreset,
  formatSlopeBandPct,
  isPhotoSkin,
  reliefCapForTier,
  researchDeviceTier,
  researchTerrainLandDefault,
  storyCameraEase,
  type ResearchParcelTerrainStats,
} from "@/lib/shi/research-terrain";
import { createResearchMap } from "@/lib/shi/create-research-map";
import {
  RESEARCH_MAPBOX_GL_VERSION,
  RESEARCH_MAPLIBRE_GL_VERSION,
  collectResearchMapQualityReport,
  logResearchMapQuality,
  researchMapDebugEnabled,
} from "@/lib/shi/research-map-quality";
import { researchRenderPixelRatio } from "@/lib/shi/research-imagery";
import {
  applyResearchAtmosphere,
  researchMapEngine,
  type ResearchMapEngine,
} from "@/lib/shi/research-map-engine";
import {
  RESEARCH_DEM_WAIT_MS,
  RESEARCH_LAND_LOADING_COPY,
  RESEARCH_LAND_WAIT_MS,
  RESEARCH_PAPER,
  RESEARCH_RESIZE_TICKS_MS,
  mapPaneHasSize,
  reliefFor3dApply,
} from "@/lib/shi/research-map-paint";
import type { ResearchModeId } from "@/lib/shi/research-modes";
import "maplibre-gl/dist/maplibre-gl.css";
import "mapbox-gl/dist/mapbox-gl.css";

const EMPTY_FC: FeatureCollection = { type: "FeatureCollection", features: [] };

const RESEARCH_MEASURE_SOURCE_ID = "shi-measure";
const RESEARCH_MEASURE_LINE_ID = "shi-measure-line";
const RESEARCH_MEASURE_POINTS_ID = "shi-measure-points";
const RESEARCH_MEASURE_ENDS_ID = "shi-measure-ends";
const RESEARCH_MEASURE_CORE_ID = "shi-measure-core";

const SUBDIVIDE_CONCEPT_SOURCE_ID = "shi-subdivide-concept";
const SUBDIVIDE_CONCEPT_FILL_ID = "shi-subdivide-concept-fill";
const SUBDIVIDE_CONCEPT_LINE_ID = "shi-subdivide-concept-line";
const SUBDIVIDE_CONCEPT_LABEL_ID = "shi-subdivide-concept-label";
const SUBDIVIDE_CONCEPT_POINT_ID = "shi-subdivide-concept-point";
const SUBDIVIDE_FRONTAGE_SOURCE_ID = "shi-subdivide-frontage";
const SUBDIVIDE_FRONTAGE_LINE_ID = "shi-subdivide-frontage-line";
const SUBDIVIDE_FRONTAGE_POINT_ID = "shi-subdivide-frontage-point";

/** Research ruler distance picks — linear feet = ft. */
const RESEARCH_DIST_UNITS: { id: DistanceUnit; label: string }[] = [
  { id: "in", label: "in" },
  { id: "ft", label: "ft" },
  { id: "yd", label: "yd" },
  { id: "mi", label: "mi" },
];

/** Research ruler area picks. */
const RESEARCH_AREA_UNITS: { id: AreaUnit; label: string }[] = [
  { id: "sqft", label: "sq ft" },
  { id: "acres", label: "acres" },
];

function measureLineAndVertices(
  points: LatLng[],
  tip?: LatLng | null,
): FeatureCollection {
  const coords = points.map((p) => [p.lng, p.lat] as [number, number]);
  const features: FeatureCollection["features"] = [];
  const lineCoords =
    tip && coords.length >= 1
      ? [...coords, [tip.lng, tip.lat] as [number, number]]
      : coords;
  if (lineCoords.length >= 2) {
    features.push({
      type: "Feature",
      geometry: { type: "LineString", coordinates: lineCoords },
      properties: { kind: tip ? "preview" : "solid" },
    });
  }
  coords.forEach((c, i) => {
    const end = coords.length === 1 || i === 0 || i === coords.length - 1;
    features.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: c },
      properties: { role: end ? "end" : "vertex", index: i },
    });
  });
  return { type: "FeatureCollection", features };
}

function scheduleResearchMapResizes(
  map: { resize: () => void },
  container: HTMLElement,
): () => void {
  const kick = () => {
    if (!mapPaneHasSize(container.clientWidth, container.clientHeight)) return;
    map.resize();
  };
  const ro = new ResizeObserver(() => kick());
  ro.observe(container);
  const host = container.parentElement;
  if (host && host !== container) ro.observe(host);
  const pane = container.closest("[data-map-pane]");
  if (pane instanceof HTMLElement) ro.observe(pane);

  const vv = window.visualViewport;
  vv?.addEventListener("resize", kick);
  vv?.addEventListener("scroll", kick);
  window.addEventListener("orientationchange", kick);

  const timers = RESEARCH_RESIZE_TICKS_MS.map((ms) =>
    window.setTimeout(kick, ms),
  );
  requestAnimationFrame(kick);

  return () => {
    ro.disconnect();
    vv?.removeEventListener("resize", kick);
    vv?.removeEventListener("scroll", kick);
    window.removeEventListener("orientationchange", kick);
    for (const t of timers) window.clearTimeout(t);
  };
}

type DrawTool =
  | "pan"
  | "radius"
  | "rectangle"
  | "freehand"
  | "measure"
  | "subdivide";
type DrawFamilyTool = "radius" | "rectangle" | "freehand";

function isDrawFamily(tool: DrawTool): tool is DrawFamilyTool {
  return tool === "radius" || tool === "rectangle" || tool === "freehand";
}

function isSelectTool(tool: DrawTool): boolean {
  return tool === "pan" || tool === "subdivide";
}

export type ShiMapSelect = {
  propId: string;
  source?: string;
  countyFips?: string;
  lat: number;
  lng: number;
  preferredSource?: string;
};

export type ShiMapHandle = {
  captureThumbnail: () => string | null;
  /**
   * Fit the drawn frame at a readable distance, snap a Map Memory JPEG,
   * then restore the previous camera. Used by Study Vault save.
   */
  captureMapMemory: (boundary: DrawnBoundary) => Promise<string | null>;
  getView: () => {
    centerLat: number;
    centerLng: number;
    zoom: number;
  } | null;
  fitBoundary: (boundary: DrawnBoundary) => void;
  resize: () => void;
};

type ShiResearchMapProps = {
  selected: ShiPropertyDetail | null;
  related: ShiOwnerMatch[];
  /** SHI-5.2 Discover centroid pins (similar / portfolio). */
  discoverPins?: ShiDiscoverPin[];
  /** P4 — worth-a-look pins. Separate layer — do not reuse Discover `similar`. */
  lookPins?: Array<{
    propId: string;
    source?: string | null;
    lat: number | null;
    lng: number | null;
  }>;
  frames: ShiLocalFrame[];
  activeFrameId: string | null;
  /** County must be picked before market frames can be committed. */
  canDrawFrames?: boolean;
  onFramesChange: (frames: ShiLocalFrame[]) => void;
  onActiveFrameIdChange: (id: string | null) => void;
  /** Return false to keep the in-progress draft (county / caps / limit). */
  onCreateFrame: (boundary: DrawnBoundary) => boolean;
  onSelectParcel: (sel: ShiMapSelect) => void;
  /** Restore camera from the last Research session. */
  initialView?: {
    centerLat: number;
    centerLng: number;
    zoom: number;
  } | null;
  /** Persist camera after pan / zoom. */
  onViewChange?: (view: {
    centerLat: number;
    centerLng: number;
    zoom: number;
  }) => void;
  className?: string;
  /** R1 — Access / traffic overlay (launch-7 planning AADT). */
  accessTrafficOn?: boolean;
  onAccessTrafficToggle?: () => void;
  accessSegments?: TrafficCorridorSegment[];
  accessStations?: TrafficStation[];
  accessTrafficLoading?: boolean;
  researchMode?: ResearchModeId;
  /** Hide Map/Tools/Locate when the research sheet is fully expanded. */
  chromeHidden?: boolean;
  /**
   * Subdivide desk lives in the Research bottom sheet (not a floating map form).
   * Parent renders ShiSubdivideDesk when this is non-null.
   */
  onSubdivideDeskChange?: (desk: ShiSubdivideDeskProps | null) => void;
  /** Sheet section + map-action chrome owned by the parent sheet host. */
  subdivideSection?: SubdivideSheetSection;
  onSubdivideSectionChange?: (section: SubdivideSheetSection) => void;
  subdivideMapAction?: SubdivideMapAction;
  onSubdivideMapActionChange?: (action: SubdivideMapAction) => void;
  /** Open the sheet on the lot the user tapped. */
  onSubdivideRevealSheet?: () => void;
};

function circleRing(center: LatLng, radiusMiles: number, steps = 64): number[][] {
  const latR = radiusMiles / 69;
  const lngR = radiusMiles / (69 * Math.cos((center.lat * Math.PI) / 180));
  const ring: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (2 * Math.PI * i) / steps;
    ring.push([
      center.lng + lngR * Math.cos(t),
      center.lat + latR * Math.sin(t),
    ]);
  }
  return ring;
}

function boundaryRing(boundary: DrawnBoundary): number[][] | null {
  if (boundary.type === "circle") {
    return circleRing(boundary.center, boundary.radiusMiles);
  }
  if (boundary.type === "polygon") {
    const ring = boundary.points.map((p) => [p.lng, p.lat]);
    if (ring.length) ring.push(ring[0]!);
    return ring;
  }
  const b = boundary.bounds;
  return [
    [b.west, b.north],
    [b.east, b.north],
    [b.east, b.south],
    [b.west, b.south],
    [b.west, b.north],
  ];
}

function framesToFc(
  frames: ShiLocalFrame[],
  activeFrameId: string | null,
): FeatureCollection {
  const features: FeatureCollection["features"] = [];
  for (const f of frames) {
    const ring = boundaryRing(f.boundary);
    if (!ring) continue;
    features.push({
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [ring] },
      properties: {
        id: f.localId,
        color: f.color,
        active: f.localId === activeFrameId ? 1 : 0,
        acronym: f.acronym,
      },
    });
  }
  return { type: "FeatureCollection", features };
}

/**
 * SHI research map — multi Market Frames, parcels, owner tracts.
 */
function adjoiningRoadsNearParcels(
  parcels: SubdivideSelectedParcel[],
  segments: TrafficCorridorSegment[],
): SubdivideAdjoiningRoad[] {
  let west = Infinity;
  let east = -Infinity;
  let south = Infinity;
  let north = -Infinity;
  for (const parcel of parcels) {
    const polys =
      parcel.geometry.type === "Polygon"
        ? [parcel.geometry.coordinates]
        : parcel.geometry.coordinates;
    for (const poly of polys) {
      for (const ring of poly) {
        for (const c of ring) {
          const lng = c[0];
          const lat = c[1];
          if (lng == null || lat == null) continue;
          if (lng < west) west = lng;
          if (lng > east) east = lng;
          if (lat < south) south = lat;
          if (lat > north) north = lat;
        }
      }
    }
  }
  if (!Number.isFinite(west)) return [];
  const pad = 0.0012;
  west -= pad;
  east += pad;
  south -= pad;
  north += pad;
  const out: SubdivideAdjoiningRoad[] = [];
  for (const segment of segments) {
    const lines =
      segment.geometry.type === "LineString"
        ? [segment.geometry.coordinates]
        : segment.geometry.coordinates;
    for (const line of lines) {
      let near = false;
      const path: { lng: number; lat: number }[] = [];
      for (const c of line) {
        const lng = c[0];
        const lat = c[1];
        if (lng == null || lat == null) continue;
        path.push({ lng, lat });
        if (lng >= west && lng <= east && lat >= south && lat <= north) {
          near = true;
        }
      }
      if (!near || path.length < 2) continue;
      out.push({
        routeId: segment.routeId,
        accessClass: classifyRoadAccess(segment.routeId),
        path,
      });
      if (out.length >= 24) return out;
    }
  }
  return out;
}

export const ShiResearchMap = forwardRef<ShiMapHandle, ShiResearchMapProps>(
  function ShiResearchMap(
    {
      selected,
      related,
      discoverPins = [],
      lookPins = [],
      frames,
      activeFrameId,
      canDrawFrames = true,
      onFramesChange,
      onActiveFrameIdChange,
      onCreateFrame,
      onSelectParcel,
      initialView = null,
      onViewChange,
      className,
      accessTrafficOn = false,
      onAccessTrafficToggle,
      accessSegments = [],
      accessStations = [],
      accessTrafficLoading = false,
      researchMode = "general",
      chromeHidden = false,
      onSubdivideDeskChange,
      subdivideSection = "land",
      onSubdivideSectionChange,
      subdivideMapAction = null,
      onSubdivideMapActionChange,
      onSubdivideRevealSheet,
    },
    ref,
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const mapRef = useRef<maplibregl.Map | null>(null);
    const onSelectRef = useRef(onSelectParcel);
    const onCreateRef = useRef(onCreateFrame);
    const onViewChangeRef = useRef(onViewChange);
    const initialViewRef = useRef(initialView);
    const onActiveRef = useRef(onActiveFrameIdChange);
    const preferredSourceRef = useRef<string | undefined>(undefined);
    const canDrawRef = useRef(canDrawFrames);
    const toolRef = useRef<DrawTool>("pan");
    const draftRef = useRef<LatLng[]>([]);
    const freehandRef = useRef<FreehandSession>(emptyFreehandSession());
    const [ready, setReady] = useState(false);
    const [paneReady, setPaneReady] = useState(false);
    const [landPainted, setLandPainted] = useState(false);
    const landPaintedRef = useRef(false);
    const [mapFailed, setMapFailed] = useState<string | null>(null);
    const [engine, setEngine] = useState<ResearchMapEngine>(() =>
      researchMapEngine(),
    );
    const engineRef = useRef<ResearchMapEngine>(engine);
    const [base, setBase] = useState<MapBaseLayer>(() =>
      researchTerrainLandDefault(researchMode),
    );
    const baseRef = useRef(base);
    baseRef.current = base;
    const [showParcels, setShowParcels] = useState(true);
    const [chromePanel, setChromePanel] = useState<"map" | "tools" | null>(
      null,
    );
    const [terrainExpanded, setTerrainExpanded] = useState(false);
    const [viewHeight, setViewHeight] = useState(RESEARCH_VIEW_HEIGHT_DEFAULT);
    const [parcelTerrain, setParcelTerrain] =
      useState<ResearchParcelTerrainStats | null>(null);
    const viewHeightRef = useRef(viewHeight);
    viewHeightRef.current = viewHeight;
    const [lidarOn, setLidarOn] = useState(false);
    const [lidarContours, setLidarContours] = useState(true);
    const [lidarRead, setLidarRead] = useState<ResearchLidarReadId | null>(
      null,
    );
    const [lidarElevFt, setLidarElevFt] = useState<number | null>(null);
    const [lidarPinFt, setLidarPinFt] = useState<number | null>(null);
    const [lidarStrength, setLidarStrength] = useState(
      RESEARCH_LIDAR_STRENGTH_DEFAULT,
    );
    const [lidarHybrid, setLidarHybrid] = useState(false);
    const [lidar3d, setLidar3d] = useState(false);
    const lidar3dPrevRef = useRef<boolean | null>(null);
    const [lidarElev, setLidarElev] = useState(RESEARCH_LIDAR_ELEV_DEFAULT);
    const baseBeforeLidarRef = useRef<MapBaseLayer | null>(null);
    const [tool, setTool] = useState<DrawTool>("pan");
    const [radiusMiles, setRadiusMiles] = useState(1);
    const [measurePoints, setMeasurePoints] = useState<LatLng[]>([]);
    const [measureRedoStack, setMeasureRedoStack] = useState<LatLng[]>([]);
    const [measureTip, setMeasureTip] = useState<LatLng | null>(null);
    const [distUnit, setDistUnit] = useState<DistanceUnit>("ft");
    const [areaUnit, setAreaUnit] = useState<AreaUnit>("acres");
    const [freehandHint, setFreehandHint] = useState<
      "idle" | "drawing" | "closeable"
    >("idle");
    const [drawWarn, setDrawWarn] = useState("");
    const [boxDraftActive, setBoxDraftActive] = useState(false);
    const [subdivideParcels, setSubdivideParcels] = useState<
      SubdivideSelectedParcel[]
    >([]);
    const [subdivideTopology, setSubdivideTopology] =
      useState<SubdivideTopologyResult | null>(null);
    const [subdivideTopoLoading, setSubdivideTopoLoading] = useState(false);
    const [subdivideTopoError, setSubdivideTopoError] = useState<string | null>(
      null,
    );
    const [subdivideLotGoals, setSubdivideLotGoals] =
      useState<SubdivideLotGoals>(DEFAULT_SUBDIVIDE_LOT_GOALS);
    const [subdivideGoal, setSubdivideGoal] =
      useState<SubdivideDevGoal>("residential");
    const [subdivideCommercial, setSubdivideCommercial] =
      useState<SubdivideCommercialAllocation>(DEFAULT_SUBDIVIDE_COMMERCIAL);
    const [subdividePriorities, setSubdividePriorities] =
      useState<SubdividePriorities>(DEFAULT_SUBDIVIDE_PRIORITIES);
    const [subdivideFrontagePick, setSubdivideFrontagePick] = useState(false);
    const [subdivideFrontageDraft, setSubdivideFrontageDraft] = useState<{
      lng: number;
      lat: number;
    } | null>(null);
    const [subdivideConcept, setSubdivideConcept] =
      useState<SubdivideConceptBundle | null>(null);
    const [subdivideConceptError, setSubdivideConceptError] = useState<
      string | null
    >(null);
    const [subdivideConceptFingerprint, setSubdivideConceptFingerprint] =
      useState<string | null>(null);
    const onSubdivideDeskChangeRef = useRef(onSubdivideDeskChange);
    onSubdivideDeskChangeRef.current = onSubdivideDeskChange;
    const onSubdivideSectionChangeRef = useRef(onSubdivideSectionChange);
    onSubdivideSectionChangeRef.current = onSubdivideSectionChange;
    const onSubdivideMapActionChangeRef = useRef(onSubdivideMapActionChange);
    onSubdivideMapActionChangeRef.current = onSubdivideMapActionChange;
    const onSubdivideRevealSheetRef = useRef(onSubdivideRevealSheet);
    onSubdivideRevealSheetRef.current = onSubdivideRevealSheet;
    const subdivideMapActionRef = useRef(subdivideMapAction);
    subdivideMapActionRef.current = subdivideMapAction;
    const [subdivideEntrance, setSubdivideEntrance] = useState<{
      lng: number;
      lat: number;
    } | null>(null);
    const [subdivideActiveAltId, setSubdivideActiveAltId] = useState<
      string | null
    >(null);
    const [subdividePresentation, setSubdividePresentation] =
      useState<SubdivideConceptPresentation>("satellite");
    const [subdivideOverlayOpacity, setSubdivideOverlayOpacity] = useState(0.62);
    const [subdivideHighlightId, setSubdivideHighlightId] = useState<
      string | null
    >(null);
    const [subdivideFlood, setSubdivideFlood] = useState<FloodFact | null>(
      null,
    );
    const [subdivideEnvironment, setSubdivideEnvironment] =
      useState<EnvironmentDesk | null>(null);
    const [subdivideSiteContext, setSubdivideSiteContext] =
      useState<SubdivideSiteContext | null>(null);
    const [subdividePin, setSubdividePin] = useState<{
      lat: number;
      lng: number;
      countyFips: string;
    } | null>(null);
    const subdivideFrontagePickRef = useRef(false);
    subdivideFrontagePickRef.current = subdivideFrontagePick;
    const subdivideToggleRef = useRef<
      (sel: {
        propId: string;
        source?: string;
        countyFips?: string;
        lat: number;
        lng: number;
      }) => void
    >(() => {});
    const subdivideFrontageClickRef = useRef<
      (pt: { lng: number; lat: number }) => void
    >(() => {});

    useEffect(() => {
      onSelectRef.current = onSelectParcel;
    }, [onSelectParcel]);
    useEffect(() => {
      onViewChangeRef.current = onViewChange;
    }, [onViewChange]);
    useEffect(() => {
      onCreateRef.current = onCreateFrame;
    }, [onCreateFrame]);
    useEffect(() => {
      onActiveRef.current = onActiveFrameIdChange;
    }, [onActiveFrameIdChange]);
    useEffect(() => {
      toolRef.current = tool;
    }, [tool]);
    useEffect(() => {
      canDrawRef.current = canDrawFrames;
    }, [canDrawFrames]);

    useEffect(() => {
      preferredSourceRef.current = selected?.source || undefined;
    }, [selected?.source]);

    useEffect(() => {
      if (!canDrawFrames && isDrawFamily(tool)) {
        clearFreehandDraft();
        clearBoxDraft();
        setTool("pan");
        setDrawWarn("Pick a county before drawing market frames");
      } else if (
        canDrawFrames &&
        drawWarn === "Pick a county before drawing market frames"
      ) {
        setDrawWarn("");
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [canDrawFrames]);

    useEffect(() => {
      if (tool !== "radius") return;
      const probe: DrawnBoundary = {
        type: "circle",
        center: { lat: 30.1, lng: -95.0 },
        radiusMiles,
      };
      const cap = validateBoundaryCaps(probe);
      setDrawWarn(cap.ok ? "" : cap.error);
    }, [tool, radiusMiles]);

    useImperativeHandle(ref, () => ({
      captureThumbnail: () => {
        const map = mapRef.current;
        if (!map) return null;
        try {
          return map.getCanvas().toDataURL("image/jpeg", 0.78);
        } catch {
          return null;
        }
      },
      captureMapMemory: (boundary: DrawnBoundary) => {
        const map = mapRef.current;
        if (!map) return Promise.resolve(null);
        const ring = usableLngLatRing(boundaryRing(boundary));
        const snapNow = () => {
          try {
            const url = map.getCanvas().toDataURL("image/jpeg", 0.8);
            return url.startsWith("data:image") && url.length > 64 ? url : null;
          } catch {
            return null;
          }
        };
        if (ring.length < 2) return Promise.resolve(snapNow());

        const bounds = new maplibregl.LngLatBounds();
        try {
          for (const c of ring) {
            bounds.extend(c);
          }
        } catch {
          return Promise.resolve(snapNow());
        }
        if (bounds.isEmpty()) return Promise.resolve(snapNow());

        let prevCenter: { lng: number; lat: number };
        let prevZoom: number;
        try {
          prevCenter = map.getCenter();
          prevZoom = map.getZoom();
        } catch {
          return Promise.resolve(snapNow());
        }

        return new Promise<string | null>((resolve) => {
          let settled = false;
          const finish = (dataUrl: string | null) => {
            if (settled) return;
            settled = true;
            try {
              map.jumpTo({ center: prevCenter, zoom: prevZoom });
            } catch {
              /* ignore */
            }
            resolve(dataUrl);
          };

          const snap = () => {
            try {
              map.triggerRepaint();
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  finish(snapNow());
                });
              });
            } catch {
              finish(null);
            }
          };

          const timer = window.setTimeout(() => {
            map.off("idle", onIdle);
            snap();
          }, 2200);

          const onIdle = () => {
            window.clearTimeout(timer);
            window.setTimeout(snap, 140);
          };

          try {
            map.once("idle", onIdle);
            map.fitBounds(bounds, {
              padding: { top: 72, bottom: 88, left: 72, right: 72 },
              maxZoom: 15,
              duration: 0,
              pitch: map.getPitch(),
              bearing: map.getBearing(),
            });
          } catch {
            window.clearTimeout(timer);
            map.off("idle", onIdle);
            finish(snapNow());
          }
        });
      },
      getView: () => {
        const map = mapRef.current;
        if (!map) return null;
        const c = map.getCenter();
        return { centerLat: c.lat, centerLng: c.lng, zoom: map.getZoom() };
      },
      resize: () => {
        mapRef.current?.resize();
      },
      fitBoundary: (boundary: DrawnBoundary) => {
        const map = mapRef.current;
        if (!map) return;
        const ring = usableLngLatRing(boundaryRing(boundary));
        if (ring.length < 2) return;
        try {
          const bounds = new maplibregl.LngLatBounds();
          for (const c of ring) {
            bounds.extend(c);
          }
          if (bounds.isEmpty()) return;
          map.fitBounds(bounds, {
            padding: { top: 72, bottom: 88, left: 72, right: 72 },
            maxZoom: 17,
            duration: 500,
            pitch: map.getPitch(),
            bearing: map.getBearing(),
          });
          map.once("idle", () => {
            map.triggerRepaint();
          });
        } catch {
          /* never leak camera errors into the Research card */
        }
      },
    }));

    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const check = () => {
        if (mapPaneHasSize(el.clientWidth, el.clientHeight)) {
          setPaneReady(true);
        }
      };
      check();
      const ro = new ResizeObserver(check);
      ro.observe(el);
      const pane = el.closest("[data-map-pane]");
      if (pane instanceof HTMLElement) ro.observe(pane);
      return () => ro.disconnect();
    }, []);

    useEffect(() => {
      if (!paneReady || !containerRef.current) return;
      setMapFailed(null);
      let cancelled = false;
      let map!: maplibregl.Map;
      let stopResize = () => {};
      let landTimer = 0;
      void prefetchLaunch7ImageryGen().then((imageryGen) => {
        if (cancelled || !containerRef.current) return;
      try {
        const created = createResearchMap({
          container: containerRef.current,
          style: buildStoryMapStyle({
            deferDem: true,
            initialBase: baseRef.current,
            imageryGen,
          }),
          center: initialViewRef.current
            ? [
                initialViewRef.current.centerLng,
                initialViewRef.current.centerLat,
              ]
            : [EAST_TEXAS_CENTER.lng, EAST_TEXAS_CENTER.lat],
          zoom: initialViewRef.current?.zoom ?? EAST_TEXAS_DEFAULT_ZOOM,
          pixelRatio: researchRenderPixelRatio(
            typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
            typeof window !== "undefined" ? window.innerWidth : 1200,
          ),
        });
        map = created.map;
        engineRef.current = created.engine;
        setEngine(created.engine);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Map could not start in this browser.";
        setMapFailed(msg);
        setReady(false);
        return;
      }
      mapRef.current = map;
      map.dragRotate.disable();
      map.touchPitch.disable();

      map.on("moveend", () => {
        const c = map.getCenter();
        onViewChangeRef.current?.({
          centerLat: c.lat,
          centerLng: c.lng,
          zoom: map.getZoom(),
        });
      });

      map.on("error", (e) => {
        const raw = e?.error?.message || e?.error?.toString?.() || "";
        if (/webgl|context/i.test(raw)) {
          setMapFailed(raw || "WebGL unavailable — map paused.");
          setReady(false);
        }
      });

      stopResize = scheduleResearchMapResizes(
        map,
        containerRef.current,
      );

      map.on("load", () => {
        map.resize();
        map.addSource("shi-frames", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-frames-fill",
          type: "fill",
          source: "shi-frames",
          paint: {
            "fill-color": ["get", "color"],
            "fill-opacity": [
              "case",
              ["==", ["get", "active"], 1],
              0.22,
              0.1,
            ],
          },
        });
        map.addLayer({
          id: "shi-frames-line",
          type: "line",
          source: "shi-frames",
          paint: {
            "line-color": ["get", "color"],
            "line-width": [
              "case",
              ["==", ["get", "active"], 1],
              3,
              1.5,
            ],
          },
        });

        map.addSource("shi-related", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-related-fill",
          type: "fill",
          source: "shi-related",
          paint: {
            "fill-color": [
              "match",
              ["get", "tier"],
              "EXACT",
              MAP_GOLD,
              MAP_TEAL,
            ],
            "fill-opacity": 0.2,
          },
        });
        map.addLayer({
          id: "shi-related-line",
          type: "line",
          source: "shi-related",
          paint: {
            "line-color": [
              "match",
              ["get", "tier"],
              "EXACT",
              MAP_NAVY,
              MAP_TEAL,
            ],
            "line-width": 2,
          },
        });

        map.addSource("shi-discover", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-discover-circle",
          type: "circle",
          source: "shi-discover",
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "selected"], 1],
              9,
              6.5,
            ],
            "circle-color": [
              "match",
              ["get", "kind"],
              "similar",
              MAP_GOLD,
              "exact",
              MAP_NAVY,
              MAP_TEAL,
            ],
            "circle-opacity": 0.92,
            "circle-stroke-width": [
              "case",
              ["==", ["get", "selected"], 1],
              2.5,
              1.5,
            ],
            "circle-stroke-color": "#ffffff",
          },
        });

        map.addSource("shi-selected", { type: "geojson", data: EMPTY_FC });
        // Premium selection: near-clear fill + dual-stroke border (no yellow wash).
        map.addLayer({
          id: "shi-selected-fill",
          type: "fill",
          source: "shi-selected",
          paint: { "fill-color": MAP_PAPER, "fill-opacity": 0.04 },
        });
        map.addLayer({
          id: "shi-selected-casing",
          type: "line",
          source: "shi-selected",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": MAP_PAPER,
            "line-opacity": 0.95,
            "line-width": 5.5,
          },
        });
        map.addLayer({
          id: "shi-selected-line",
          type: "line",
          source: "shi-selected",
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": MAP_NAVY,
            "line-opacity": 1,
            "line-width": 2.35,
          },
        });

        map.addSource("parcels", {
          type: "vector",
          tiles: [`${window.location.origin}/api/parcels/{z}/{x}/{y}`],
          minzoom: 13,
          maxzoom: MAP_PARCEL_SOURCE_MAX_ZOOM,
        });
        map.addLayer({
          id: "parcels-fill",
          type: "fill",
          source: "parcels",
          "source-layer": "parcels",
          minzoom: 13,
          paint: { "fill-color": MAP_GOLD, "fill-opacity": 0.05 },
        });
        map.addLayer({
          id: "parcels-line",
          type: "line",
          source: "parcels",
          "source-layer": "parcels",
          minzoom: 13,
          paint: {
            "line-color": MAP_GOLD,
            "line-opacity": 0.85,
            "line-width": PARCEL_LINE_WIDTH_EXPR,
          },
        });

        /* R1 — Access traffic overlay (planning AADT; toggled from toolbar) */
        map.addSource("research-access-segments", {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: "research-access-segments-line",
          type: "line",
          source: "research-access-segments",
          layout: { visibility: "none" },
          paint: {
            "line-color": [
              "step",
              ["coalesce", ["get", "aadt"], 0],
              "#5a7a8a",
              5000,
              "#2a9d8f",
              15000,
              "#c9a227",
              30000,
              "#c0392b",
            ],
            "line-width": 2.5,
            "line-opacity": 0.85,
          },
        });
        map.addSource("research-access-stations", {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: "research-access-stations-circle",
          type: "circle",
          source: "research-access-stations",
          layout: { visibility: "none" },
          paint: {
            "circle-radius": 5,
            "circle-color": [
              "step",
              ["coalesce", ["get", "aadt"], 0],
              "#5a7a8a",
              5000,
              "#2a9d8f",
              15000,
              "#c9a227",
              30000,
              "#c0392b",
            ],
            "circle-stroke-width": 1.5,
            "circle-stroke-color": "#f7f4ec",
          },
        });

        map.addSource("shi-box-draft", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-box-draft-fill",
          type: "fill",
          source: "shi-box-draft",
          filter: ["==", ["get", "kind"], "poly"],
          paint: {
            "fill-color": MAP_GOLD,
            "fill-opacity": 0.12,
          },
        });
        map.addLayer({
          id: "shi-box-draft-line",
          type: "line",
          source: "shi-box-draft",
          filter: ["==", ["get", "kind"], "poly"],
          paint: {
            "line-color": MAP_GOLD,
            "line-width": 2,
            "line-dasharray": [2, 1.5],
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "shi-box-draft-points",
          type: "circle",
          source: "shi-box-draft",
          filter: [
            "any",
            ["==", ["get", "kind"], "corner"],
            ["==", ["get", "kind"], "tip"],
          ],
          paint: {
            "circle-radius": 4.5,
            "circle-color": MAP_GOLD,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 1.5,
          },
        });

        map.addSource("shi-freehand", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-freehand-fill",
          type: "fill",
          source: "shi-freehand",
          filter: ["==", ["get", "kind"], "poly"],
          paint: {
            "fill-color": MAP_TEAL,
            "fill-opacity": [
              "case",
              ["==", ["get", "closeable"], 1],
              0.18,
              0.06,
            ],
          },
        });
        map.addLayer({
          id: "shi-freehand-line",
          type: "line",
          source: "shi-freehand",
          filter: ["==", ["get", "kind"], "path"],
          paint: {
            "line-color": MAP_NAVY,
            "line-width": 2.25,
            "line-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "shi-freehand-vertices",
          type: "circle",
          source: "shi-freehand",
          filter: ["==", ["get", "kind"], "vertex"],
          paint: {
            "circle-radius": FREEHAND_VERTEX_RADIUS_PX,
            "circle-color": MAP_NAVY,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 1,
            "circle-opacity": 0.9,
          },
        });
        map.addLayer({
          id: "shi-freehand-start",
          type: "circle",
          source: "shi-freehand",
          filter: ["==", ["get", "kind"], "start"],
          paint: {
            "circle-radius": [
              "case",
              ["==", ["get", "closeable"], 1],
              FREEHAND_SNAP_PX * 0.55,
              4.5,
            ],
            "circle-color": [
              "case",
              ["==", ["get", "closeable"], 1],
              MAP_GOLD,
              MAP_TEAL,
            ],
            "circle-stroke-color": MAP_NAVY,
            "circle-stroke-width": 1.5,
            "circle-opacity": 0.95,
          },
        });
        map.addLayer({
          id: "shi-freehand-snap",
          type: "circle",
          source: "shi-freehand",
          filter: ["==", ["get", "kind"], "snap"],
          paint: {
            "circle-radius": FREEHAND_SNAP_PX,
            "circle-color": MAP_GOLD,
            "circle-opacity": 0.12,
            "circle-stroke-color": MAP_GOLD,
            "circle-stroke-width": 1.25,
            "circle-stroke-opacity": 0.85,
          },
        });

        map.addSource(RESEARCH_MEASURE_SOURCE_ID, {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: RESEARCH_MEASURE_LINE_ID,
          type: "line",
          source: RESEARCH_MEASURE_SOURCE_ID,
          paint: {
            "line-color": MAP_GOLD,
            "line-width": 1.75,
            "line-opacity": 0.95,
          },
        });
        // Outer reticle on ends — precise fingertip target.
        map.addLayer({
          id: RESEARCH_MEASURE_ENDS_ID,
          type: "circle",
          source: RESEARCH_MEASURE_SOURCE_ID,
          filter: ["==", ["get", "role"], "end"],
          paint: {
            "circle-radius": 8,
            "circle-color": MAP_GOLD,
            "circle-opacity": 0.12,
            "circle-stroke-color": MAP_GOLD,
            "circle-stroke-width": 1.25,
            "circle-stroke-opacity": 0.95,
          },
        });
        map.addLayer({
          id: RESEARCH_MEASURE_POINTS_ID,
          type: "circle",
          source: RESEARCH_MEASURE_SOURCE_ID,
          filter: ["==", ["get", "role"], "vertex"],
          paint: {
            "circle-radius": 2.75,
            "circle-color": MAP_TEAL,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": 1.25,
          },
        });
        map.addLayer({
          id: RESEARCH_MEASURE_CORE_ID,
          type: "circle",
          source: RESEARCH_MEASURE_SOURCE_ID,
          filter: ["==", ["get", "role"], "end"],
          paint: {
            "circle-radius": 2.25,
            "circle-color": "#ffffff",
            "circle-stroke-color": MAP_NAVY,
            "circle-stroke-width": 1.75,
          },
        });

        map.addSource("shi-look", { type: "geojson", data: EMPTY_FC });
        map.addLayer({
          id: "shi-look-circle",
          type: "circle",
          source: "shi-look",
          paint: {
            "circle-radius": 8,
            "circle-color": MAP_GOLD,
            "circle-opacity": 0.95,
            "circle-stroke-width": 2,
            "circle-stroke-color": MAP_NAVY,
          },
        });
        map.addSource(RESEARCH_LIDAR_PIN_SOURCE_ID, {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: RESEARCH_LIDAR_PIN_LAYER_ID,
          type: "circle",
          source: RESEARCH_LIDAR_PIN_SOURCE_ID,
          paint: {
            "circle-radius": 6,
            "circle-color": MAP_GOLD,
            "circle-opacity": 0.95,
            "circle-stroke-width": 2,
            "circle-stroke-color": MAP_NAVY,
          },
        });

        map.addSource(SUBDIVIDE_CONCEPT_SOURCE_ID, {
          type: "geojson",
          data: EMPTY_FC,
        });
        // Concept fills — Polygon and MultiPolygon (parent tracts).
        map.addLayer({
          id: SUBDIVIDE_CONCEPT_FILL_ID,
          type: "fill",
          source: SUBDIVIDE_CONCEPT_SOURCE_ID,
          filter: [
            "any",
            ["==", ["geometry-type"], "Polygon"],
            ["==", ["geometry-type"], "MultiPolygon"],
          ],
          paint: {
            "fill-color": [
              "match",
              ["get", "kind"],
              "residential_lot",
              "#3d6e4a",
              "commercial_lot",
              "#c4893c",
              "green",
              "#6fad52",
              "drainage_reservation",
              "#4a7fa0",
              "road",
              "#e8e4da",
              "parent",
              MAP_NAVY,
              MAP_TEAL,
            ],
            "fill-opacity": [
              "case",
              ["==", ["get", "kind"], "parent"],
              0.04,
              ["==", ["get", "kind"], "road"],
              0.92,
              ["==", ["get", "kind"], "green"],
              0.55,
              ["==", ["get", "kind"], "drainage_reservation"],
              0.7,
              [
                "case",
                ["boolean", ["get", "highlighted"], false],
                0.88,
                0.72,
              ],
            ],
          },
        });
        map.addLayer({
          id: SUBDIVIDE_CONCEPT_LINE_ID,
          type: "line",
          source: SUBDIVIDE_CONCEPT_SOURCE_ID,
          filter: [
            "any",
            ["==", ["geometry-type"], "Polygon"],
            ["==", ["geometry-type"], "MultiPolygon"],
            ["==", ["geometry-type"], "LineString"],
          ],
          paint: {
            "line-color": [
              "match",
              ["get", "kind"],
              "parent",
              MAP_GOLD,
              "entrance",
              MAP_GOLD,
              "road",
              "#4a453c",
              "residential_lot",
              "#1e4332",
              "commercial_lot",
              "#7a4e1c",
              "green",
              "#3d6b30",
              "drainage_reservation",
              "#2f5570",
              MAP_NAVY,
            ],
            "line-width": [
              "case",
              ["==", ["get", "kind"], "parent"],
              1.6,
              ["==", ["get", "kind"], "entrance"],
              3.5,
              ["==", ["get", "kind"], "road"],
              [
                "case",
                ["==", ["geometry-type"], "LineString"],
                2.75,
                1.6,
              ],
              1.35,
            ],
            "line-opacity": [
              "case",
              ["==", ["get", "kind"], "parent"],
              0.45,
              0.98,
            ],
          },
        });
        map.addLayer({
          id: SUBDIVIDE_CONCEPT_LABEL_ID,
          type: "symbol",
          source: SUBDIVIDE_CONCEPT_SOURCE_ID,
          minzoom: 12.5,
          filter: [
            "all",
            [
              "any",
              ["==", ["geometry-type"], "Polygon"],
              ["==", ["geometry-type"], "MultiPolygon"],
            ],
            [
              "in",
              ["get", "kind"],
              [
                "literal",
                [
                  "residential_lot",
                  "commercial_lot",
                  "green",
                  "drainage_reservation",
                ],
              ],
            ],
          ],
          layout: {
            "text-field": ["get", "label"],
            "text-size": [
              "interpolate",
              ["linear"],
              ["zoom"],
              12.5,
              9,
              15,
              11,
              17,
              13,
            ],
            "text-font": ["Open Sans Bold", "Arial Unicode MS Bold"],
            "text-optional": true,
            // At concept zooms, prefer showing lot numbers over hiding them.
            "text-allow-overlap": false,
            "text-ignore-placement": false,
            "text-padding": 1,
          },
          paint: {
            "text-color": MAP_NAVY,
            "text-halo-color": "#f4f1ea",
            "text-halo-width": 1.5,
          },
        });
        map.addLayer({
          id: SUBDIVIDE_CONCEPT_POINT_ID,
          type: "circle",
          source: SUBDIVIDE_CONCEPT_SOURCE_ID,
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": 6,
            "circle-color": MAP_GOLD,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": MAP_NAVY,
          },
        });

        map.addSource(SUBDIVIDE_FRONTAGE_SOURCE_ID, {
          type: "geojson",
          data: EMPTY_FC,
        });
        map.addLayer({
          id: SUBDIVIDE_FRONTAGE_LINE_ID,
          type: "line",
          source: SUBDIVIDE_FRONTAGE_SOURCE_ID,
          filter: ["==", ["geometry-type"], "LineString"],
          paint: {
            "line-color": MAP_GOLD,
            "line-width": 3,
            "line-dasharray": [1.5, 1],
          },
        });
        map.addLayer({
          id: SUBDIVIDE_FRONTAGE_POINT_ID,
          type: "circle",
          source: SUBDIVIDE_FRONTAGE_SOURCE_ID,
          filter: ["==", ["geometry-type"], "Point"],
          paint: {
            "circle-radius": 5,
            "circle-color": MAP_GOLD,
            "circle-stroke-width": 1.5,
            "circle-stroke-color": MAP_NAVY,
          },
        });

        map.on("click", "shi-frames-fill", (e) => {
          if (toolRef.current !== "pan") return;
          const id = e.features?.[0]?.properties?.id;
          if (typeof id === "string") onActiveRef.current(id);
        });

        map.on("click", SUBDIVIDE_CONCEPT_FILL_ID, (e) => {
          if (toolRef.current !== "subdivide") return;
          if (subdivideFrontagePickRef.current) return;
          if (subdivideMapActionRef.current === "entrance") return;
          const lot = (e.features ?? []).find((hit) => {
            const kind = hit.properties?.kind;
            return kind === "residential_lot" || kind === "commercial_lot";
          });
          const lotId = lot?.properties?.id;
          if (typeof lotId !== "string" || !lotId) return;
          setSubdivideHighlightId(lotId);
          onSubdivideSectionChangeRef.current?.("results");
          onSubdivideRevealSheetRef.current?.();
        });

        map.on("click", "parcels-fill", (e) => {
          const f = e.features?.[0];
          const propId = f?.properties?.prop_id;
          if (typeof propId !== "string" || !propId) return;
          const srcRaw = f?.properties?.source;
          const fipsRaw = f?.properties?.county_fips;
          const source =
            typeof srcRaw === "string" && srcRaw ? srcRaw : undefined;
          const countyFips =
            typeof fipsRaw === "string" && fipsRaw ? fipsRaw : undefined;
          if (toolRef.current === "subdivide") {
            e.originalEvent?.stopPropagation?.();
            if (subdivideFrontagePickRef.current) {
              subdivideFrontageClickRef.current({
                lng: e.lngLat.lng,
                lat: e.lngLat.lat,
              });
              return;
            }
            if (subdivideMapActionRef.current === "entrance") {
              setSubdivideEntrance({ lng: e.lngLat.lng, lat: e.lngLat.lat });
              return;
            }
            const conceptHit = map
              .queryRenderedFeatures(e.point, {
                layers: [SUBDIVIDE_CONCEPT_FILL_ID],
              })
              .find((hit) => {
                const kind = hit.properties?.kind;
                return kind === "residential_lot" || kind === "commercial_lot";
              });
            const lotId = conceptHit?.properties?.id;
            if (typeof lotId === "string" && lotId) {
              setSubdivideHighlightId(lotId);
              onSubdivideSectionChangeRef.current?.("results");
              onSubdivideRevealSheetRef.current?.();
              return;
            }
            subdivideToggleRef.current({
              propId,
              source,
              countyFips,
              lat: e.lngLat.lat,
              lng: e.lngLat.lng,
            });
            return;
          }
          if (toolRef.current !== "pan") return;
          onSelectRef.current({
            propId,
            source,
            countyFips,
            lat: e.lngLat.lat,
            lng: e.lngLat.lng,
            preferredSource: preferredSourceRef.current,
          });
        });
        map.on("click", "shi-discover-circle", (e) => {
          if (toolRef.current !== "pan") return;
          const f = e.features?.[0];
          const propId = f?.properties?.propId;
          if (typeof propId !== "string" || !propId) return;
          const srcRaw = f?.properties?.source;
          const fipsRaw = f?.properties?.countyFips;
          onSelectRef.current({
            propId,
            source: typeof srcRaw === "string" && srcRaw ? srcRaw : undefined,
            countyFips:
              typeof fipsRaw === "string" && fipsRaw ? fipsRaw : undefined,
            lat: e.lngLat.lat,
            lng: e.lngLat.lng,
            preferredSource: preferredSourceRef.current,
          });
        });
        map.on("click", "shi-look-circle", (e) => {
          if (toolRef.current !== "pan") return;
          const f = e.features?.[0];
          const propId = f?.properties?.propId;
          if (typeof propId !== "string" || !propId) return;
          const srcRaw = f?.properties?.source;
          onSelectRef.current({
            propId,
            source: typeof srcRaw === "string" && srcRaw ? srcRaw : undefined,
            lat: e.lngLat.lat,
            lng: e.lngLat.lng,
            preferredSource: preferredSourceRef.current,
          });
        });
        map.on("mouseenter", "parcels-fill", () => {
          if (isSelectTool(toolRef.current))
            map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "parcels-fill", () => {
          map.getCanvas().style.cursor = isSelectTool(toolRef.current)
            ? ""
            : "crosshair";
        });
        map.on("mouseenter", "shi-discover-circle", () => {
          if (toolRef.current === "pan")
            map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "shi-discover-circle", () => {
          map.getCanvas().style.cursor = isSelectTool(toolRef.current)
            ? ""
            : "crosshair";
        });
        map.on("mouseenter", "shi-look-circle", () => {
          if (toolRef.current === "pan")
            map.getCanvas().style.cursor = "pointer";
        });
        map.on("mouseleave", "shi-look-circle", () => {
          map.getCanvas().style.cursor = isSelectTool(toolRef.current)
            ? ""
            : "crosshair";
        });

        setBaseLayerVisibility(map, baseRef.current, {
          uprightOnImagery: false,
        });
        setReady(true);
        const markLand = () => {
          landPaintedRef.current = true;
          setLandPainted(true);
          map.resize();
          if (researchMapDebugEnabled()) {
            const dpr =
              typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
            const width =
              typeof window !== "undefined" ? window.innerWidth : 1200;
            logResearchMapQuality(
              collectResearchMapQualityReport({
                map,
                engine: engineRef.current,
                engineVersion:
                  engineRef.current === "mapbox"
                    ? RESEARCH_MAPBOX_GL_VERSION
                    : RESEARCH_MAPLIBRE_GL_VERSION,
                antialias: true,
                pixelRatio: researchRenderPixelRatio(dpr, width),
              }),
            );
          }
        };
        landTimer = window.setTimeout(markLand, RESEARCH_LAND_WAIT_MS);
        map.once("idle", () => {
          window.clearTimeout(landTimer);
          markLand();
        });
      });
      });

      return () => {
        cancelled = true;
        window.clearTimeout(landTimer);
        stopResize();
        landPaintedRef.current = false;
        setLandPainted(false);
        if (mapRef.current) {
          map.remove();
        }
        mapRef.current = null;
      };
    }, [paneReady]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      // OSM fill-extrusion stays upright on setTerrain; show over Imagery when 3D is on.
      // Admin lines stay on Imagery/Hybrid even when Parcels is off.
      setBaseLayerVisibility(map, base, {
        uprightOnImagery: lidar3d && isPhotoSkin(base),
        parcelsOn: showParcels,
      });
    }, [ready, base, lidar3d, showParcels]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      // Parcels = CAD lot lines only. Admin lines follow Imagery or Parcels.
      setParcelOverlayVisibility(map, showParcels);
      syncAdminBoundaryForBase(map, base, showParcels);
    }, [ready, showParcels, base]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      if (!map.getLayer(RESEARCH_LIDAR_LAYER_ID)) return;
      const photo = isPhotoSkin(base);
      // 3D + Imagery: DEM mesh alone for relief — no soft hillshade wash over Google.
      const hillshadeOn = lidarOn && !photo;
      map.setLayoutProperty(
        RESEARCH_LIDAR_LAYER_ID,
        "visibility",
        hillshadeOn ? "visible" : "none",
      );
      if (map.getLayer(RESEARCH_LIDAR_CONTOURS_LAYER_ID)) {
        map.setLayoutProperty(
          RESEARCH_LIDAR_CONTOURS_LAYER_ID,
          "visibility",
          lidarContours && (lidarOn || lidar3d) ? "visible" : "none",
        );
      }
      if (map.getLayer(RESEARCH_LIDAR_READ_LAYER_ID)) {
        map.setLayoutProperty(
          RESEARCH_LIDAR_READ_LAYER_ID,
          "visibility",
          lidarRead && (lidarOn || lidar3d) ? "visible" : "none",
        );
      }
      if (lidarRead && (lidarOn || lidar3d)) {
        const src = map.getSource(RESEARCH_LIDAR_READ_SOURCE_ID) as
          | { setTiles?: (tiles: string[]) => void }
          | undefined;
        src?.setTiles?.([
          absolutizeMapTileTemplate(researchLidarTileTemplate(lidarRead)),
        ]);
      }
      if (!lidarOn && !lidar3d) {
        const pin = map.getSource(RESEARCH_LIDAR_PIN_SOURCE_ID) as
          | maplibregl.GeoJSONSource
          | undefined;
        pin?.setData(EMPTY_FC);
      }
      try {
        map.setPaintProperty(
          RESEARCH_LIDAR_LAYER_ID,
          "raster-opacity",
          lidarOn ? lidarStrength : RESEARCH_LIDAR_STRENGTH_DEFAULT,
        );
      } catch {
        /* layer may not accept paint yet */
      }
    }, [ready, lidarOn, lidarContours, lidarRead, lidarStrength, lidar3d, base]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const on = lidar3d;
      const tier =
        typeof window === "undefined"
          ? "high"
          : researchDeviceTier(
              window.devicePixelRatio || 1,
              window.innerWidth,
              Boolean(
                (navigator as Navigator & { connection?: { saveData?: boolean } })
                  .connection?.saveData,
              ),
            );
      const firstEnable = lidar3dPrevRef.current !== true;
      const exaggeration = reliefFor3dApply({
        requested: lidarElev,
        firstEnable,
        cap: reliefCapForTier(tier),
      });
      let demReady = Boolean(
        map.getSource(RESEARCH_LIDAR_DEM_SOURCE_ID) &&
          map.isSourceLoaded?.(RESEARCH_LIDAR_DEM_SOURCE_ID),
      );
      let demTimedOut = false;
      const paintSky = () => {
        applyResearchAtmosphere(map, {
          engine: engineRef.current,
          on,
          maplibreSky: (pitch) =>
            researchTerrainSkyForPitch(pitch) as Record<string, unknown>,
          maplibreSkyOff: RESEARCH_TERRAIN_SKY_OFF as Record<string, unknown>,
        });
      };
      const apply = () => {
        try {
          if (on) {
            if (!landPaintedRef.current) return;
            if (!map.getSource(RESEARCH_LIDAR_DEM_SOURCE_ID)) {
              map.addSource(
                RESEARCH_LIDAR_DEM_SOURCE_ID,
                researchDemSourceSpec() as never,
              );
              return;
            }
            if (!demReady && !demTimedOut) return;
            map.setTerrain({
              source: RESEARCH_LIDAR_DEM_SOURCE_ID,
              exaggeration,
            });
            paintSky();
            map.touchPitch?.enable();
            map.dragRotate?.enable();
            map.resize();
            // Pitch only — never snap zoom; leave the desk where the user put it.
            const target = cameraPitchForPreset("3d", viewHeightRef.current);
            if (Math.abs(map.getPitch() - target) > 4) {
              map.easeTo({
                pitch: target,
                duration: RESEARCH_TERRAIN_CAMERA_MS,
                easing: storyCameraEase,
              });
            }
          } else {
            applyResearchAtmosphere(map, {
              engine: engineRef.current,
              on: false,
              maplibreSky: (pitch) =>
                researchTerrainSkyForPitch(pitch) as Record<string, unknown>,
              maplibreSkyOff: RESEARCH_TERRAIN_SKY_OFF as Record<string, unknown>,
            });
            map.setTerrain(null);
            map.touchPitch?.disable();
            map.dragRotate?.disable();
            if (map.getPitch() > 2) {
              if (lidar3dPrevRef.current === null) {
                map.jumpTo({ pitch: 0, bearing: map.getBearing() });
              } else {
                map.easeTo({
                  pitch: 0,
                  duration: 820,
                  easing: storyCameraEase,
                });
              }
            }
            map.resize();
          }
          lidar3dPrevRef.current = on;
        } catch {
          /* terrain source may still be loading */
        }
      };
      apply();
      const onSource = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
        if (e.sourceId !== RESEARCH_LIDAR_DEM_SOURCE_ID) return;
        if (e.isSourceLoaded) {
          demReady = true;
          apply();
        }
      };
      map.on("sourcedata", onSource);
      map.once("idle", apply);
      const demTimer = window.setTimeout(() => {
        demTimedOut = true;
        apply();
      }, RESEARCH_DEM_WAIT_MS);
      if (on) {
        map.on("pitch", paintSky);
      }
      return () => {
        window.clearTimeout(demTimer);
        map.off("sourcedata", onSource);
        map.off("idle", apply);
        map.off("pitch", paintSky);
      };
    }, [ready, lidar3d, lidarElev, landPainted]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready || !lidar3d) return;
      map.easeTo({
        pitch: cameraPitchForPreset("3d", viewHeight),
        duration: 260,
        easing: storyCameraEase,
      });
      const id = window.setTimeout(() => map.resize(), 280);
      return () => window.clearTimeout(id);
    }, [ready, lidar3d, viewHeight]);

    useEffect(() => {
      if (!ready || !selected?.geojson) {
        setParcelTerrain(null);
        return;
      }
      let cancelled = false;
      const geo = selected.geojson;
      void fetch("/api/map/lidar/parcel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(geo),
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => {
          if (cancelled || !json || typeof json.minFt !== "number") return;
          setParcelTerrain(json as ResearchParcelTerrainStats);
        })
        .catch(() => {
          if (!cancelled) setParcelTerrain(null);
        });
      return () => {
        cancelled = true;
      };
    }, [ready, selected?.propId, selected?.geojson]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready || !(lidarOn || lidar3d)) {
        setLidarElevFt(null);
        setLidarPinFt(null);
        return;
      }
      let cancelled = false;
      const readAt = async (
        lng: number,
        lat: number,
        pin: boolean,
      ) => {
        try {
          const res = await fetch(
            `/api/map/lidar/read?lat=${lat}&lng=${lng}`,
          );
          if (!res.ok) return;
          const json = (await res.json()) as { feet?: number };
          if (cancelled || typeof json.feet !== "number") return;
          if (pin) {
            setLidarPinFt(json.feet);
            const src = map.getSource(RESEARCH_LIDAR_PIN_SOURCE_ID) as
              | maplibregl.GeoJSONSource
              | undefined;
            src?.setData({
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: {},
                  geometry: { type: "Point", coordinates: [lng, lat] },
                },
              ],
            });
          } else {
            setLidarElevFt(json.feet);
          }
        } catch {
          /* identify optional */
        }
      };
      const readCenter = () => {
        const c = map.getCenter();
        void readAt(c.lng, c.lat, false);
      };
      void readCenter();
      let t: number | undefined;
      const onMove = () => {
        if (t) window.clearTimeout(t);
        t = window.setTimeout(readCenter, 450);
      };
      const onClick = (e: maplibregl.MapMouseEvent) => {
        if (toolRef.current !== "pan") return;
        const pt: LatLng = { lat: e.lngLat.lat, lng: e.lngLat.lng };
        void readAt(pt.lng, pt.lat, true);
      };
      map.on("moveend", onMove);
      map.on("click", onClick);
      return () => {
        cancelled = true;
        if (t) window.clearTimeout(t);
        map.off("moveend", onMove);
        map.off("click", onClick);
      };
    }, [ready, lidarOn, lidar3d]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const vis = accessTrafficOn ? "visible" : "none";
      for (const id of [
        "research-access-segments-line",
        "research-access-stations-circle",
      ]) {
        if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", vis);
      }
      const segSrc = map.getSource(
        "research-access-segments",
      ) as maplibregl.GeoJSONSource | undefined;
      const stSrc = map.getSource(
        "research-access-stations",
      ) as maplibregl.GeoJSONSource | undefined;
      if (segSrc) {
        segSrc.setData({
          type: "FeatureCollection",
          features: accessSegments.map((s) => ({
            type: "Feature",
            properties: { id: s.id, routeId: s.routeId, aadt: s.aadt },
            geometry: s.geometry,
          })),
        });
      }
      if (stSrc) {
        stSrc.setData({
          type: "FeatureCollection",
          features: accessStations.map((s) => ({
            type: "Feature",
            properties: {
              id: s.id,
              aadt: s.latestAadt,
              onRoad: s.onRoad,
            },
            geometry: {
              type: "Point",
              coordinates: [s.lng, s.lat],
            },
          })),
        });
      }
    }, [ready, accessTrafficOn, accessSegments, accessStations]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      if (tool === "measure" || tool === "freehand") map.doubleClickZoom.disable();
      else map.doubleClickZoom.enable();
      map.getCanvas().style.cursor = isSelectTool(tool) ? "" : "crosshair";
    }, [ready, tool]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource(RESEARCH_MEASURE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(measureLineAndVertices(measurePoints, measureTip));
    }, [ready, measurePoints, measureTip]);

    function clearMeasure(map?: maplibregl.Map | null) {
      setMeasurePoints([]);
      setMeasureRedoStack([]);
      setMeasureTip(null);
      const m = map ?? mapRef.current;
      const src = m?.getSource(RESEARCH_MEASURE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(EMPTY_FC);
    }

    function undoMeasurePoint() {
      setMeasurePoints((prev) => {
        if (prev.length === 0) return prev;
        const last = prev[prev.length - 1]!;
        setMeasureRedoStack((stack) => [...stack, last]);
        return prev.slice(0, -1);
      });
      setMeasureTip(null);
    }

    function redoMeasurePoint() {
      setMeasureRedoStack((stack) => {
        if (stack.length === 0) return stack;
        const next = stack[stack.length - 1]!;
        setMeasurePoints((prev) => [...prev, next]);
        return stack.slice(0, -1);
      });
      setMeasureTip(null);
    }

    function clearBoxDraft(map?: maplibregl.Map | null) {
      draftRef.current = [];
      setDrawWarn("");
      setBoxDraftActive(false);
      const m = map ?? mapRef.current;
      const src = m?.getSource("shi-box-draft") as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(EMPTY_FC);
    }

    function paintBoxDraft(
      map: maplibregl.Map,
      corner: LatLng,
      tip: LatLng | null,
    ) {
      const src = map.getSource("shi-box-draft") as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(buildBoxDraftGeoJSON(corner, tip));
      if (!tip) {
        setDrawWarn("");
        return;
      }
      const boundary: DrawnBoundary = {
        type: "rectangle",
        bounds: {
          north: Math.max(corner.lat, tip.lat),
          south: Math.min(corner.lat, tip.lat),
          east: Math.max(corner.lng, tip.lng),
          west: Math.min(corner.lng, tip.lng),
        },
      };
      const cap = validateBoundaryCaps(boundary);
      setDrawWarn(cap.ok ? "" : cap.error);
    }

    function clearFreehandDraft(map?: maplibregl.Map | null) {
      freehandRef.current = emptyFreehandSession();
      setFreehandHint("idle");
      setDrawWarn("");
      const m = map ?? mapRef.current;
      const src = m?.getSource("shi-freehand") as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(EMPTY_FC);
      m?.dragPan.enable();
    }

    function paintFreehand(
      map: maplibregl.Map,
      points: LatLng[],
      tip: LatLng | null,
      canClose: boolean,
    ) {
      const src = map.getSource("shi-freehand") as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(buildFreehandGeoJSON(points, tip, canClose));
    }

    // Draw / measure tools — completed draws ADD a market frame (multi-box).
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      if (tool !== "measure") {
        clearMeasure(map);
      }
      if (tool === "freehand") return;

      if (tool !== "rectangle") {
        clearBoxDraft(map);
      }

      const onClick = (e: maplibregl.MapMouseEvent) => {
        const pt: LatLng = { lat: e.lngLat.lat, lng: e.lngLat.lng };
        if (tool === "subdivide" && subdivideFrontagePickRef.current) {
          subdivideFrontageClickRef.current({ lng: pt.lng, lat: pt.lat });
          return;
        }
        if (tool === "subdivide" && subdivideMapActionRef.current === "entrance") {
          setSubdivideEntrance(pt);
          return;
        }
        if (tool === "measure") {
          setMeasurePoints((prev) => [...prev, pt]);
          setMeasureRedoStack([]);
          setMeasureTip(null);
          return;
        }
        if (tool === "subdivide") return;
        if (!canDrawRef.current) {
          setDrawWarn("Pick a county before drawing market frames");
          return;
        }
        if (tool === "radius") {
          const boundary: DrawnBoundary = {
            type: "circle",
            center: pt,
            radiusMiles,
          };
          const cap = validateBoundaryCaps(boundary);
          if (!cap.ok) {
            setDrawWarn(cap.error);
            return;
          }
          if (onCreateRef.current(boundary)) {
            setDrawWarn("");
            setTool("pan");
            clearBoxDraft(map);
          }
          return;
        }
        if (tool === "rectangle") {
          if (draftRef.current.length === 0) {
            draftRef.current = [pt];
            setBoxDraftActive(true);
            paintBoxDraft(map, pt, null);
            return;
          }
          const a = draftRef.current[0]!;
          const boundary: DrawnBoundary = {
            type: "rectangle",
            bounds: {
              north: Math.max(a.lat, pt.lat),
              south: Math.min(a.lat, pt.lat),
              east: Math.max(a.lng, pt.lng),
              west: Math.min(a.lng, pt.lng),
            },
          };
          const cap = validateBoundaryCaps(boundary);
          if (!cap.ok) {
            setDrawWarn(cap.error);
            return;
          }
          if (onCreateRef.current(boundary)) {
            clearBoxDraft(map);
            setTool("pan");
          }
        }
      };

      const onMove = (e: maplibregl.MapMouseEvent) => {
        if (tool === "measure") {
          if (measurePoints.length === 0) {
            setMeasureTip(null);
            return;
          }
          setMeasureTip({ lat: e.lngLat.lat, lng: e.lngLat.lng });
          return;
        }
        if (tool !== "rectangle" || draftRef.current.length === 0) return;
        const tip: LatLng = { lat: e.lngLat.lat, lng: e.lngLat.lng };
        paintBoxDraft(map, draftRef.current[0]!, tip);
      };

      const onKey = (ev: KeyboardEvent) => {
        if (tool === "measure" && (ev.key === "z" || ev.key === "Z") && (ev.metaKey || ev.ctrlKey)) {
          ev.preventDefault();
          if (ev.shiftKey) redoMeasurePoint();
          else undoMeasurePoint();
          return;
        }
        if (ev.key !== "Escape") return;
        if (tool === "rectangle" || tool === "radius") {
          clearBoxDraft(map);
          setDrawWarn("");
          setTool("pan");
        } else if (tool === "measure") {
          if (measurePoints.length > 0 || measureRedoStack.length > 0) {
            clearMeasure(map);
          } else {
            setTool("pan");
          }
        } else if (tool === "subdivide") {
          if (subdivideParcels.length > 0) {
            clearSubdivideSelection();
          } else {
            exitSubdivide();
          }
        }
      };

      map.on("click", onClick);
      map.on("mousemove", onMove);
      window.addEventListener("keydown", onKey);
      return () => {
        map.off("click", onClick);
        map.off("mousemove", onMove);
        window.removeEventListener("keydown", onKey);
      };
    }, [
      ready,
      tool,
      radiusMiles,
      measurePoints.length,
      measureRedoStack.length,
      subdivideParcels.length,
    ]);

    // Freehand: shared Draw OS session — snap-seal when tip returns near start.
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;

      if (tool !== "freehand") {
        clearFreehandDraft(map);
        return;
      }

      const sealIfReady = (force = false) => {
        if (!canDrawRef.current) {
          setDrawWarn("Pick a county before drawing market frames");
          return false;
        }
        const pts = force
          ? freehandForceSeal(freehandRef.current)
          : freehandSealPoints(freehandRef.current);
        if (!pts) return false;
        const boundary: DrawnBoundary = { type: "polygon", points: pts };
        const cap = validateBoundaryCaps(boundary);
        if (!cap.ok) {
          setDrawWarn(cap.error);
          return false;
        }
        if (!onCreateRef.current(boundary)) {
          // Keep the loop on the map so the agent can fix county / remove a frame.
          return false;
        }
        clearFreehandDraft(map);
        setTool("pan");
        return true;
      };

      const onDown = (e: maplibregl.MapMouseEvent) => {
        if (toolRef.current !== "freehand") return;
        if (!canDrawRef.current) {
          setDrawWarn("Pick a county before drawing market frames");
          return;
        }
        e.preventDefault();
        map.dragPan.disable();
        const pt: LatLng = { lat: e.lngLat.lat, lng: e.lngLat.lng };
        freehandRef.current = freehandPointerDown(map, freehandRef.current, pt);
        setFreehandHint("drawing");
        paintFreehand(map, freehandRef.current.points, null, false);
      };

      const onMove = (e: maplibregl.MapMouseEvent) => {
        if (toolRef.current !== "freehand") return;
        if (!freehandRef.current.points.length) return;
        const tip: LatLng = { lat: e.lngLat.lat, lng: e.lngLat.lng };
        freehandRef.current = freehandPointerMove(
          map,
          freehandRef.current,
          tip,
        );
        const near = freehandRef.current.canClose;
        setFreehandHint(near ? "closeable" : "drawing");
        paintFreehand(map, freehandRef.current.points, tip, near);
        const pts = freehandRef.current.points;
        if (pts.length >= 3) {
          const cap = validateBoundaryCaps({ type: "polygon", points: pts });
          setDrawWarn(cap.ok ? "" : cap.error);
        }
        if (freehandRef.current.active && near) {
          sealIfReady();
        }
      };

      const onUp = () => {
        if (toolRef.current !== "freehand") return;
        const fh = freehandRef.current;
        if (!fh.active) return;
        freehandRef.current = { ...fh, active: false };
        map.dragPan.enable();
        if (freehandRef.current.canClose) {
          sealIfReady();
          return;
        }
        paintFreehand(map, freehandRef.current.points, null, false);
        setFreehandHint(
          freehandRef.current.points.length ? "drawing" : "idle",
        );
      };

      const onKey = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") {
          clearFreehandDraft(map);
          setTool("pan");
        } else if (ev.key === "Enter") {
          sealIfReady(true);
        }
      };

      map.on("mousedown", onDown);
      map.on("mousemove", onMove);
      map.on("mouseup", onUp);
      map.on("touchstart", onDown);
      map.on("touchmove", onMove);
      map.on("touchend", onUp);
      window.addEventListener("keydown", onKey);

      return () => {
        map.off("mousedown", onDown);
        map.off("mousemove", onMove);
        map.off("mouseup", onUp);
        map.off("touchstart", onDown);
        map.off("touchmove", onMove);
        map.off("touchend", onUp);
        window.removeEventListener("keydown", onKey);
        map.dragPan.enable();
      };
    }, [ready, tool]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource("shi-frames") as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(framesToFc(frames, activeFrameId));
    }, [ready, frames, activeFrameId]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource("shi-related") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;
      const features: FeatureCollection["features"] = [];
      for (const m of related) {
        if (!m.geojson) continue;
        if (
          selected &&
          m.propId === selected.propId &&
          m.source === selected.source
        ) {
          continue;
        }
        features.push({
          type: "Feature",
          geometry: m.geojson as Geometry,
          properties: { tier: m.matchTier, propId: m.propId },
        });
      }
      src.setData({ type: "FeatureCollection", features });
    }, [ready, related, selected]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource("shi-discover") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;
      const features: FeatureCollection["features"] = discoverPins.map((p) => ({
        type: "Feature",
        geometry: {
          type: "Point",
          coordinates: [p.lng, p.lat],
        },
        properties: {
          propId: p.propId,
          source: p.source,
          countyFips: p.countyFips,
          kind: p.kind,
          selected: p.selected ? 1 : 0,
          label: p.label,
        },
      }));
      src.setData({ type: "FeatureCollection", features });
    }, [ready, discoverPins]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource("shi-look") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;
      const features: FeatureCollection["features"] = lookPins
        .filter(
          (p) =>
            typeof p.lat === "number" &&
            Number.isFinite(p.lat) &&
            typeof p.lng === "number" &&
            Number.isFinite(p.lng),
        )
        .map((p) => ({
          type: "Feature",
          geometry: {
            type: "Point",
            coordinates: [p.lng as number, p.lat as number],
          },
          properties: {
            propId: p.propId,
            source: p.source ?? "",
            kind: "look",
          },
        }));
      src.setData({ type: "FeatureCollection", features });
    }, [ready, lookPins]);

    const discoverFitKey = discoverPins
      .map((p) => `${p.key}:${p.lat.toFixed(5)},${p.lng.toFixed(5)}`)
      .sort()
      .join("|");
    const discoverPinsRef = useRef(discoverPins);
    discoverPinsRef.current = discoverPins;
    const selectedCentroidRef = useRef({
      lat: selected?.centroidLat ?? null,
      lng: selected?.centroidLng ?? null,
    });
    selectedCentroidRef.current = {
      lat: selected?.centroidLat ?? null,
      lng: selected?.centroidLng ?? null,
    };

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready || !discoverFitKey) return;
      try {
        const bounds = new maplibregl.LngLatBounds();
        for (const p of discoverPinsRef.current) {
          bounds.extend([p.lng, p.lat]);
        }
        const c = selectedCentroidRef.current;
        if (c.lng != null && c.lat != null) {
          bounds.extend([c.lng, c.lat]);
        }
        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, {
            padding: 56,
            maxZoom: 15,
            duration: 450,
            pitch: map.getPitch(),
            bearing: map.getBearing(),
          });
        }
      } catch {
        /* ignore camera fit errors */
      }
    }, [ready, discoverFitKey]);

    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const src = map.getSource("shi-selected") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!src) return;

      if (tool === "subdivide") {
        src.setData({
          type: "FeatureCollection",
          features: subdivideParcels.map((p) => ({
            type: "Feature" as const,
            geometry: p.geometry as Geometry,
            properties: { propId: p.propId, key: p.key },
          })),
        });
        return;
      }

      if (!selected?.geojson) {
        src.setData(EMPTY_FC);
        return;
      }

      src.setData({
        type: "FeatureCollection",
        features: [
          {
            type: "Feature",
            geometry: selected.geojson as Geometry,
            properties: { propId: selected.propId },
          },
        ],
      });
    }, [ready, selected, tool, subdivideParcels]);

    // Stage 4 concept overlay + frontage draft on the map.
    useEffect(() => {
      const map = mapRef.current;
      if (!map || !ready) return;
      const conceptSrc = map.getSource(SUBDIVIDE_CONCEPT_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      const frontageSrc = map.getSource(SUBDIVIDE_FRONTAGE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!conceptSrc || !frontageSrc) return;

      if (tool !== "subdivide") {
        conceptSrc.setData(EMPTY_FC);
        frontageSrc.setData(EMPTY_FC);
        return;
      }

      const alt =
        subdivideConcept?.alternatives.find(
          (a) => a.id === subdivideActiveAltId,
        ) ?? subdivideConcept?.alternatives[0];
      if (alt) {
        conceptSrc.setData(
          conceptFeaturesToGeoJSON(
            alt.features,
            subdividePresentation,
            subdivideHighlightId,
          ) as FeatureCollection,
        );
      } else {
        conceptSrc.setData(EMPTY_FC);
      }

      // Keep concept layers on top of CAD / selection chrome.
      for (const id of [
        SUBDIVIDE_CONCEPT_FILL_ID,
        SUBDIVIDE_CONCEPT_LINE_ID,
        SUBDIVIDE_CONCEPT_LABEL_ID,
        SUBDIVIDE_CONCEPT_POINT_ID,
        SUBDIVIDE_FRONTAGE_LINE_ID,
        SUBDIVIDE_FRONTAGE_POINT_ID,
      ]) {
        if (map.getLayer(id)) {
          map.setLayoutProperty(id, "visibility", "visible");
          try {
            map.moveLayer(id);
          } catch {
            /* layer may already be topmost */
          }
        }
      }

      if (map.getLayer(SUBDIVIDE_CONCEPT_FILL_ID)) {
        const baseOp =
          subdividePresentation === "concept"
            ? Math.min(0.92, subdivideOverlayOpacity + 0.12)
            : subdivideOverlayOpacity;
        map.setPaintProperty(SUBDIVIDE_CONCEPT_FILL_ID, "fill-opacity", [
          "case",
          ["==", ["get", "kind"], "parent"],
          0.06,
          ["==", ["get", "kind"], "road"],
          Math.min(0.95, baseOp + 0.2),
          [
            "case",
            ["boolean", ["get", "highlighted"], false],
            Math.min(0.95, baseOp + 0.22),
            baseOp,
          ],
        ]);
      }

      // Concept presentation: mute imagery / street rasters under the plan.
      try {
        const style = map.getStyle();
        for (const layer of style?.layers ?? []) {
          if (!layer?.id || layer.id.startsWith("shi-")) continue;
          if (layer.type !== "raster") continue;
          const muted =
            tool === "subdivide" &&
            subdivideConcept != null &&
            subdividePresentation === "concept"
              ? 0.28
              : 1;
          map.setPaintProperty(layer.id, "raster-opacity", muted);
        }
      } catch {
        /* style may be mid-swap */
      }

      const draftFeatures: FeatureCollection["features"] = [];
      if (subdivideFrontageDraft) {
        draftFeatures.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Point",
            coordinates: [
              subdivideFrontageDraft.lng,
              subdivideFrontageDraft.lat,
            ],
          },
        });
      }
      if (subdivideCommercial.frontage) {
        draftFeatures.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [
                subdivideCommercial.frontage.a.lng,
                subdivideCommercial.frontage.a.lat,
              ],
              [
                subdivideCommercial.frontage.b.lng,
                subdivideCommercial.frontage.b.lat,
              ],
            ],
          },
        });
        draftFeatures.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Point",
            coordinates: [
              subdivideCommercial.frontage.a.lng,
              subdivideCommercial.frontage.a.lat,
            ],
          },
        });
        draftFeatures.push({
          type: "Feature",
          properties: {},
          geometry: {
            type: "Point",
            coordinates: [
              subdivideCommercial.frontage.b.lng,
              subdivideCommercial.frontage.b.lat,
            ],
          },
        });
      }
      frontageSrc.setData({ type: "FeatureCollection", features: draftFeatures });
    }, [
      ready,
      tool,
      subdivideConcept,
      subdivideActiveAltId,
      subdividePresentation,
      subdivideHighlightId,
      subdivideOverlayOpacity,
      subdivideFrontageDraft,
      subdivideCommercial.frontage,
    ]);

    // Frame the selection once when the parcel identity changes — not again when
    // related matches load (that was zooming the desk back out like a re-focus).
    const selectedFitKey = selected?.propId ?? null;
    const selectedRef = useRef(selected);
    selectedRef.current = selected;
    const relatedRef = useRef(related);
    relatedRef.current = related;
    useEffect(() => {
      const map = mapRef.current;
      const sel = selectedRef.current;
      if (!map || !ready || !selectedFitKey || !sel) return;

      if (sel.geojson) {
        try {
          const bounds = new maplibregl.LngLatBounds();
          const walk = (coords: unknown): void => {
            if (!Array.isArray(coords)) return;
            if (
              typeof coords[0] === "number" &&
              typeof coords[1] === "number"
            ) {
              bounds.extend([coords[0] as number, coords[1] as number]);
              return;
            }
            for (const c of coords) walk(c);
          };
          walk(sel.geojson.coordinates);
          const anchorLng = sel.centroidLng;
          const anchorLat = sel.centroidLat;
          for (const m of relatedRef.current) {
            if (m.matchTier !== "EXACT" || !m.geojson) continue;
            if (m.source !== sel.source) continue;
            if (
              anchorLat != null &&
              anchorLng != null &&
              m.centroidLat != null &&
              m.centroidLng != null
            ) {
              if (
                Math.abs(m.centroidLat - anchorLat) > 0.18 ||
                Math.abs(m.centroidLng - anchorLng) > 0.18
              ) {
                continue;
              }
            }
            walk(m.geojson.coordinates);
          }
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, {
              padding: 56,
              maxZoom: 17,
              duration: 550,
              pitch: map.getPitch(),
              bearing: map.getBearing(),
            });
            return;
          }
        } catch {
          /* centroid */
        }
      }

      if (sel.centroidLng != null && sel.centroidLat != null) {
        map.flyTo({
          center: [sel.centroidLng, sel.centroidLat],
          zoom: Math.max(map.getZoom(), 15),
          duration: 600,
          pitch: map.getPitch(),
          bearing: map.getBearing(),
        });
      }
    }, [ready, selectedFitKey]);

    function clearSubdivideConceptOverlay(map?: maplibregl.Map | null) {
      const m = map ?? mapRef.current;
      const src = m?.getSource(SUBDIVIDE_CONCEPT_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      src?.setData(EMPTY_FC);
      const fsrc = m?.getSource(SUBDIVIDE_FRONTAGE_SOURCE_ID) as
        | maplibregl.GeoJSONSource
        | undefined;
      fsrc?.setData(EMPTY_FC);
    }

    function subdivideConceptInputFingerprint() {
      return JSON.stringify({
        parcels: subdivideParcels.map((p) => p.key).sort(),
        lotGoals: subdivideLotGoals,
        goal: subdivideGoal,
        commercial: {
          mode: subdivideCommercial.mode,
          acres: subdivideCommercial.acres,
          percent: subdivideCommercial.percent,
          frontage: subdivideCommercial.frontage,
        },
        priorities: subdividePriorities,
        parentAcres: subdivideTopology?.combinedCalculatedAcres ?? null,
        entrance: subdivideEntrance,
        adjoining: adjoiningRoadsNearParcels(subdivideParcels, accessSegments)
          .map((r) => `${r.accessClass}:${r.routeId}:${r.path.length}`)
          .sort()
          .join("|"),
        terrainGrid: subdivideSiteContext?.terrainGrid
          ? `${subdivideSiteContext.terrainGrid.width}x${subdivideSiteContext.terrainGrid.height}:${subdivideSiteContext.terrainGrid.elevationsM[0] ?? ""}`
          : null,
      });
    }

    function clearSubdivideSelection() {
      setSubdivideParcels([]);
      setSubdivideTopology(null);
      setSubdivideTopoError(null);
      setSubdivideTopoLoading(false);
      setSubdivideFlood(null);
      setSubdivideEnvironment(null);
      setSubdivideSiteContext(null);
      setSubdividePin(null);
      setSubdivideConcept(null);
      setSubdivideConceptError(null);
      setSubdivideConceptFingerprint(null);
      setSubdivideActiveAltId(null);
      setSubdivideHighlightId(null);
      setSubdivideFrontagePick(false);
      setSubdivideFrontageDraft(null);
      setSubdivideEntrance(null);
      onSubdivideMapActionChangeRef.current?.(null);
      clearSubdivideConceptOverlay();
    }

    function exitSubdivide() {
      clearSubdivideSelection();
      setSubdivideLotGoals(DEFAULT_SUBDIVIDE_LOT_GOALS);
      setSubdivideGoal("residential");
      setSubdivideCommercial(DEFAULT_SUBDIVIDE_COMMERCIAL);
      setSubdividePriorities(DEFAULT_SUBDIVIDE_PRIORITIES);
      setSubdividePresentation("satellite");
      setSubdivideOverlayOpacity(0.55);
      onSubdivideSectionChangeRef.current?.("land");
      onSubdivideMapActionChangeRef.current?.(null);
      setTool("pan");
      setDrawWarn("");
    }

    function buildSubdivideSiteInputs(): SubdivideConceptSiteInputs | null {
      const ctx = subdivideSiteContext;
      if (!ctx || ctx.loading) {
        // Still generate with whatever is known; hydro will mark Unresolved.
      }
      const atlasIn =
        ctx?.atlas24h10yrIn != null && Number.isFinite(Number(ctx.atlas24h10yrIn))
          ? Number(ctx.atlas24h10yrIn)
          : null;
      const terrain: SubdivideConceptSiteInputs["terrain"] =
        ctx?.terrainMeanSlopePct != null &&
        ctx.terrainReliefFt != null &&
        ctx.terrainAspect
          ? {
              source: "usgs-3dep",
              honesty: "Calculated",
              meanSlopePct: ctx.terrainMeanSlopePct,
              maxSlopePct: ctx.terrainMaxSlopePct ?? ctx.terrainMeanSlopePct,
              reliefFt: ctx.terrainReliefFt,
              minFt: ctx.terrainMinFt ?? 0,
              maxFt: ctx.terrainMaxFt ?? ctx.terrainReliefFt,
              meanFt: ctx.terrainMeanFt ?? ctx.terrainReliefFt / 2,
              aspectSummary: ctx.terrainAspect,
              visualExaggerationUsed: false,
              grid:
                ctx.terrainGrid &&
                ctx.terrainGrid.elevationsM.length ===
                  ctx.terrainGrid.width * ctx.terrainGrid.height
                  ? ctx.terrainGrid
                  : null,
            }
          : null;
      const adjoining = adjoiningRoadsNearParcels(
        subdivideParcels,
        accessSegments,
      );
      const namedRoutes = (ctx?.mappedRoadRoutes ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const roads: SubdivideConceptSiteInputs["roads"] =
        ctx?.mappedRoadFrontageFt != null || adjoining.length > 0
          ? {
              roads: (namedRoutes.length
                ? namedRoutes
                : [...new Set(adjoining.map((r) => r.routeId))]
              ).map((routeId) => ({
                routeId,
                approxFrontageFt: ctx?.mappedRoadFrontageFt ?? 0,
                aadt: null,
              })),
              totalApproxFrontageFt: ctx?.mappedRoadFrontageFt ?? 0,
              honesty: "Observed",
              note: "Observed mapped TxDOT/corridor frontage — not legal access or driveway permit.",
              segments: adjoining,
            }
          : null;
      const asTag = (t: string | null | undefined): SubdivideHonestyTag | null => {
        if (
          t === "Observed" ||
          t === "Calculated" ||
          t === "Assumption" ||
          t === "Unknown" ||
          t === "Unresolved"
        ) {
          return t;
        }
        return null;
      };
      return {
        terrain,
        roads,
        hydro: {
          hydgrp: ctx?.soilsHydgrp ?? null,
          hydgrpHonesty: asTag(ctx?.soilsHonestyTag) ?? (ctx?.soilsHydgrp ? "Observed" : null),
          nlcdClass: ctx?.nlcdClass ?? null,
          nlcdImperviousPct: ctx?.nlcdImpervious ?? null,
          nlcdHonesty: asTag(ctx?.nlcdHonestyTag) ?? (ctx?.nlcdLabel ? "Observed" : null),
          atlasDepthIn: atlasIn,
          atlasAriYr: 10,
          atlasDuration: "24-hr",
          atlasHonesty: asTag(ctx?.atlasHonestyTag) ?? (atlasIn != null ? "Observed" : null),
          offsiteAcres: null,
          cnOverride: null,
        },
      };
    }

    function fitSubdivideConceptOnce(
      features: SubdivideConceptBundle["alternatives"][number]["features"],
    ) {
      const map = mapRef.current;
      if (!map || !features.length) return;
      try {
        const bounds = new maplibregl.LngLatBounds();
        const walk = (coords: unknown): void => {
          if (!Array.isArray(coords)) return;
          if (
            typeof coords[0] === "number" &&
            typeof coords[1] === "number"
          ) {
            bounds.extend([coords[0] as number, coords[1] as number]);
            return;
          }
          for (const c of coords) walk(c);
        };
        for (const f of features) {
          if (f.properties.kind === "parent" || f.geometry.type !== "Point") {
            walk(f.geometry.coordinates);
          }
        }
        if (bounds.isEmpty()) return;
        map.fitBounds(bounds, {
          // Extra bottom pad so the compact results sheet does not cover lots.
          padding: { top: 72, left: 36, right: 36, bottom: 220 },
          maxZoom: 17,
          duration: 650,
          pitch: Math.min(map.getPitch(), 35),
          bearing: map.getBearing(),
        });
      } catch {
        /* ignore camera fit errors */
      }
    }

    function handleSubdivideGenerate() {
      const result = generateSubdivideConcepts({
        parcels: subdivideParcels.map((p) => ({
          source: p.source,
          propId: p.propId,
          geometry: p.geometry,
        })),
        parentAcres: subdivideTopology?.combinedCalculatedAcres ?? null,
        parentHonesty: subdivideTopology?.honesty.calculatedAcres ?? "Unknown",
        lotGoals: subdivideLotGoals,
        goal: subdivideGoal,
        commercial: subdivideCommercial,
        priorities: subdividePriorities,
        site: buildSubdivideSiteInputs(),
        entrance: subdivideEntrance,
      });
      if ("error" in result) {
        setSubdivideConceptError(result.error);
        setSubdivideConcept(null);
        setSubdivideConceptFingerprint(null);
        setSubdivideActiveAltId(null);
        return;
      }
      setSubdivideConceptError(null);
      setSubdivideConcept(result);
      setSubdivideConceptFingerprint(subdivideConceptInputFingerprint());
      const firstAlt = result.alternatives[0];
      setSubdivideActiveAltId(firstAlt?.id ?? null);
      setSubdivideHighlightId(null);
      setSubdividePresentation("satellite");
      onSubdivideSectionChangeRef.current?.("results");
      // Collapse sheet + show layout immediately (map stays interactive).
      onSubdivideMapActionChangeRef.current?.("edit");
      if (firstAlt) fitSubdivideConceptOnce(firstAlt.features);
    }

    function handleSubdivideSaveConcept() {
      const altId =
        subdivideActiveAltId ?? subdivideConcept?.alternatives[0]?.id ?? null;
      if (!subdivideConcept || !subdivideTopology?.combinedCalculatedAcres) {
        return;
      }
      const ok = saveSubdivideConceptDraft({
        parcelKeys: subdivideParcels.map((p) => p.key),
        parentAcres: subdivideTopology.combinedCalculatedAcres,
        bundle: subdivideConcept,
        activeAltId: altId,
        savedAt: new Date().toISOString(),
      });
      setSubdivideConceptError(
        ok
          ? null
          : "Could not save concept draft in this browser.",
      );
      if (ok) setDrawWarn("Concept saved on this device");
    }

    function handleSubdivideLoadDraft() {
      const draft = loadSubdivideConceptDraft(
        subdivideParcels.map((p) => p.key),
      );
      if (!draft) {
        setSubdivideConceptError(
          "No saved concept for this selection on this device.",
        );
        return;
      }
      setSubdivideConcept(draft.bundle);
      setSubdivideConceptFingerprint(subdivideConceptInputFingerprint());
      setSubdivideActiveAltId(
        draft.activeAltId ?? draft.bundle.alternatives[0]?.id ?? null,
      );
      setSubdividePresentation("satellite");
      onSubdivideSectionChangeRef.current?.("results");
      onSubdivideMapActionChangeRef.current?.("edit");
      const alt =
        draft.bundle.alternatives.find((a) => a.id === draft.activeAltId) ??
        draft.bundle.alternatives[0];
      if (alt) fitSubdivideConceptOnce(alt.features);
    }

    subdivideFrontageClickRef.current = (pt) => {
      if (!subdivideFrontageDraft) {
        setSubdivideFrontageDraft(pt);
        return;
      }
      setSubdivideCommercial((prev) => ({
        ...prev,
        mode: "frontage",
        frontage: { a: subdivideFrontageDraft, b: pt },
      }));
      setSubdivideFrontageDraft(null);
      setSubdivideFrontagePick(false);
      onSubdivideMapActionChangeRef.current?.(null);
      onSubdivideSectionChangeRef.current?.("layout");
    };

    function enterSubdivide() {
      clearMeasure();
      clearFreehandDraft();
      clearBoxDraft();
      setDrawWarn("");
      setChromePanel("tools");
      setTool("subdivide");
      // Seed from the open Research parcel when entering empty.
      setSubdivideParcels((prev) => {
        const geom = asSubdivideGeometry(selected?.geojson);
        if (prev.length > 0 || !geom || !selected?.source) {
          return prev;
        }
        const key = subdivideParcelKey(selected.source, selected.propId);
        return [
          {
            key,
            source: selected.source,
            propId: selected.propId,
            countyFips: selected.countyFips,
            legalAcreage: selected.legalAcreage,
            centroidLat: selected.centroidLat,
            centroidLng: selected.centroidLng,
            geometry: geom,
            situsAddress: selected.situsAddress,
          },
        ];
      });
      if (
        selected?.countyFips &&
        selected.centroidLat != null &&
        selected.centroidLng != null
      ) {
        setSubdividePin({
          lat: selected.centroidLat,
          lng: selected.centroidLng,
          countyFips: selected.countyFips,
        });
      }
    }

    subdivideToggleRef.current = (sel) => {
      const source = sel.source || preferredSourceRef.current;
      if (!source) {
        setDrawWarn("Parcel source missing — pick a county parcel");
        return;
      }
      const key = subdivideParcelKey(source, sel.propId);
      setSubdivideParcels((prev) => {
        if (prev.some((p) => p.key === key)) {
          return prev.filter((p) => p.key !== key);
        }
        if (prev.length >= SUBDIVIDE_MAX_SELECTION) {
          setDrawWarn(`At most ${SUBDIVIDE_MAX_SELECTION} parcels`);
          return prev;
        }
        setDrawWarn("");
        // Optimistic stub until property fetch lands.
        const stub: SubdivideSelectedParcel = {
          key,
          source,
          propId: sel.propId,
          countyFips: sel.countyFips ?? null,
          legalAcreage: null,
          centroidLat: sel.lat,
          centroidLng: sel.lng,
          geometry: {
            type: "Polygon",
            coordinates: [
              [
                [sel.lng - 0.00005, sel.lat - 0.00005],
                [sel.lng + 0.00005, sel.lat - 0.00005],
                [sel.lng + 0.00005, sel.lat + 0.00005],
                [sel.lng - 0.00005, sel.lat + 0.00005],
                [sel.lng - 0.00005, sel.lat - 0.00005],
              ],
            ],
          },
          situsAddress: null,
        };
        void shiGetProperty({
          propId: sel.propId,
          source,
          countyFips: sel.countyFips,
          nearLat: sel.lat,
          nearLng: sel.lng,
          preferredSource: preferredSourceRef.current,
        })
          .then((property) => {
            const geom = asSubdivideGeometry(property?.geojson);
            if (!property || !geom) {
              setDrawWarn(`No geometry for ${sel.propId}`);
              setSubdivideParcels((cur) => cur.filter((p) => p.key !== key));
              return;
            }
            setSubdivideParcels((cur) =>
              cur.map((p) =>
                p.key === key
                  ? {
                      key,
                      source: property.source,
                      propId: property.propId,
                      countyFips: property.countyFips,
                      legalAcreage: property.legalAcreage,
                      centroidLat: property.centroidLat,
                      centroidLng: property.centroidLng,
                      geometry: geom,
                      situsAddress: property.situsAddress,
                    }
                  : p,
              ),
            );
            if (
              property.countyFips &&
              property.centroidLat != null &&
              property.centroidLng != null
            ) {
              setSubdividePin({
                lat: property.centroidLat,
                lng: property.centroidLng,
                countyFips: property.countyFips,
              });
            } else if (sel.countyFips) {
              setSubdividePin({
                lat: sel.lat,
                lng: sel.lng,
                countyFips: sel.countyFips,
              });
            }
          })
          .catch(() => {
            setDrawWarn(`Could not load parcel ${sel.propId}`);
            setSubdivideParcels((cur) => cur.filter((p) => p.key !== key));
          });
        return [...prev, stub];
      });
    };

    useEffect(() => {
      if (tool !== "subdivide") return;
      // Prefer parcels that finished property fetch (real CAD rings, not pin stubs).
      const forTopo = subdivideParcels.filter((p) => {
        const ring =
          p.geometry.type === "Polygon"
            ? p.geometry.coordinates[0]
            : p.geometry.coordinates[0]?.[0];
        if (!ring || ring.length < 4) return false;
        const lngs = ring.map((c) => c[0]!);
        const span = Math.max(...lngs) - Math.min(...lngs);
        return (
          span > 0.0002 || p.legalAcreage != null || p.situsAddress != null
        );
      });
      if (forTopo.length === 0) {
        setSubdivideTopology(null);
        setSubdivideTopoError(null);
        setSubdivideTopoLoading(false);
        return;
      }
      let cancelled = false;
      setSubdivideTopoLoading(true);
      setSubdivideTopoError(null);
      const t = window.setTimeout(() => {
        void shiSubdivideTopology({
          parcels: forTopo.map((p) => ({
            source: p.source,
            propId: p.propId,
            legalAcreage: p.legalAcreage,
            geometry: p.geometry,
          })),
        })
          .then((body) => {
            if (cancelled) return;
            setSubdivideTopology(body.topology);
            setSubdivideTopoLoading(false);
          })
          .catch((e) => {
            if (cancelled) return;
            setSubdivideTopoLoading(false);
            setSubdivideTopoError(
              e instanceof Error ? e.message : "Topology request failed",
            );
          });
      }, 280);
      return () => {
        cancelled = true;
        window.clearTimeout(t);
      };
    }, [tool, subdivideParcels]);

    useEffect(() => {
      if (tool !== "subdivide" || !subdividePin) {
        if (tool !== "subdivide") {
          setSubdivideFlood(null);
          setSubdivideEnvironment(null);
          setSubdivideSiteContext(null);
        }
        return;
      }
      let cancelled = false;
      const { lat, lng, countyFips } = subdividePin;
      void shiFloodAtPoint({ countyFips, lat, lng })
        .then((body) => {
          if (cancelled) return;
          setSubdivideFlood(body.flood?.userReveal ? body.flood : null);
        })
        .catch(() => {
          if (!cancelled) setSubdivideFlood(null);
        });
      void shiEnvironmentAtPoint({ countyFips, lat, lng })
        .then((body) => {
          if (cancelled) return;
          setSubdivideEnvironment(body.environment ?? null);
        })
        .catch(() => {
          if (!cancelled) setSubdivideEnvironment(null);
        });
      const emptyCtx = {
        soilsHydgrp: null as string | null,
        soilsHonesty: null as string | null,
        soilsHonestyTag: null as string | null,
        atlas24h10yrIn: null as string | null,
        atlasHonesty: null as string | null,
        atlasHonestyTag: null as string | null,
        nlcdLabel: null as string | null,
        nlcdClass: null as number | null,
        nlcdImpervious: null as number | null,
        nlcdHonesty: null as string | null,
        nlcdHonestyTag: null as string | null,
        terrainMeanSlopePct: null as number | null,
        terrainMaxSlopePct: null as number | null,
        terrainReliefFt: null as number | null,
        terrainMinFt: null as number | null,
        terrainMaxFt: null as number | null,
        terrainMeanFt: null as number | null,
        terrainAspect: null as string | null,
        terrainHonesty: null as string | null,
        mappedRoadFrontageFt: null as number | null,
        mappedRoadRoutes: null as string | null,
        mappedRoadHonesty: null as string | null,
        terrainGrid: null,
        loading: true,
      };
      setSubdivideSiteContext(emptyCtx);

      // Prefer a parcel with real CAD rings (not pin stub) for 3DEP / TxDOT.
      const primary =
        subdivideParcels.find((p) => {
          const ring =
            p.geometry.type === "Polygon"
              ? p.geometry.coordinates[0]
              : p.geometry.coordinates[0]?.[0];
          if (!ring || ring.length < 4) return false;
          const lngs = ring.map((c) => c[0]!);
          const span = Math.max(...lngs) - Math.min(...lngs);
          return span > 0.0002 || p.legalAcreage != null;
        }) ?? subdivideParcels[0] ?? null;
      const terrainGeo = primary?.geometry ?? null;

      void Promise.allSettled([
        shiSubdivideSoils({ countyFips, lat, lng }),
        shiSubdivideAtlas14({ countyFips, lat, lng }),
        shiSubdivideNlcd({ countyFips, lat, lng }),
        terrainGeo
          ? fetch("/api/map/lidar/parcel", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(terrainGeo),
            }).then(async (res) =>
              res.ok ? ((await res.json()) as ResearchParcelTerrainStats) : null,
            )
          : Promise.resolve(null),
        primary?.propId && (primary.countyFips || countyFips)
          ? shiCorridorsParcelLocation({
              propId: primary.propId,
              source: primary.source,
              countyFips: primary.countyFips || countyFips,
              lat: primary.centroidLat ?? lat,
              lng: primary.centroidLng ?? lng,
            })
          : Promise.resolve(null),
      ]).then(([soilsR, atlasR, nlcdR, terrainR, roadsR]) => {
        if (cancelled) return;
        const soils = soilsR.status === "fulfilled" ? soilsR.value.soils : null;
        const atlas =
          atlasR.status === "fulfilled" ? atlasR.value.atlas14 : null;
        const nlcd = nlcdR.status === "fulfilled" ? nlcdR.value.nlcd : null;
        const terrain =
          terrainR.status === "fulfilled" ? terrainR.value : null;
        const roadsBody =
          roadsR.status === "fulfilled" ? roadsR.value : null;
        const intel = roadsBody?.intel ?? null;
        setSubdivideSiteContext({
          soilsHydgrp: soils?.dominantHydgrp ?? null,
          soilsHonesty: soils?.honestyDetail ?? null,
          soilsHonestyTag: soils?.honesty ?? null,
          atlas24h10yrIn:
            atlas?.depth24hIn?.["10"] != null
              ? String(atlas.depth24hIn["10"])
              : null,
          atlasHonesty: atlas?.honestyDetail ?? null,
          atlasHonestyTag: atlas?.honesty ?? null,
          nlcdLabel: nlcd?.landCoverLabel ?? null,
          nlcdClass: nlcd?.landCoverClass ?? null,
          nlcdImpervious: nlcd?.imperviousPct ?? null,
          nlcdHonesty: nlcd?.honestyDetail ?? null,
          nlcdHonestyTag: nlcd?.honesty ?? null,
          terrainMeanSlopePct: terrain?.meanSlopePct ?? null,
          terrainMaxSlopePct: terrain?.maxSlopePct ?? null,
          terrainReliefFt: terrain?.reliefFt ?? null,
          terrainMinFt: terrain?.minFt ?? null,
          terrainMaxFt: terrain?.maxFt ?? null,
          terrainMeanFt: terrain?.meanFt ?? null,
          terrainAspect: terrain?.aspectSummary ?? null,
          terrainHonesty:
            terrain?.honesty ??
            "Mapped elevation — not a survey. Visual exaggeration never in math.",
          mappedRoadFrontageFt: intel?.totalApproxFrontageFt ?? null,
          mappedRoadRoutes: intel?.roads?.length
            ? intel.roads
                .slice(0, 4)
                .map((r) => r.routeId)
                .join(", ")
            : null,
        mappedRoadHonesty: intel ? "Observed" : null,
        terrainGrid:
          terrain?.grid &&
          terrain.grid.elevationsM.length ===
            terrain.grid.width * terrain.grid.height
            ? terrain.grid
            : null,
        loading: false,
      });
      });
      return () => {
        cancelled = true;
      };
    }, [tool, subdividePin, subdivideParcels]);

    // Publish Subdivide desk props into the Research bottom sheet host.
    useEffect(() => {
      const publish = onSubdivideDeskChangeRef.current;
      if (!publish) return;
      if (tool !== "subdivide") {
        publish(null);
        return;
      }
      const conceptStale =
        subdivideConcept != null &&
        subdivideConceptFingerprint != null &&
        subdivideConceptFingerprint !== subdivideConceptInputFingerprint();

      const applyHighlight = (id: string | null) => {
        if (id == null) {
          setSubdivideHighlightId(null);
          return;
        }
        const kindMap: Record<string, string | undefined> = {
          residential: "residential_lot",
          "residential-range": "residential_lot",
          commercial: "commercial_lot",
          green: "green",
          drainage: "drainage_reservation",
          roads: "road",
          parent: "parent",
          frontage: "entrance",
          unallocated: undefined,
        };
        const kind = kindMap[id];
        if (kind) {
          setSubdivideHighlightId(`kind:${kind}`);
          return;
        }
        setSubdivideHighlightId(id);
      };

      const desk: ShiSubdivideDeskProps = {
        parcels: subdivideParcels,
        topology: subdivideTopology,
        topologyLoading: subdivideTopoLoading,
        topologyError: subdivideTopoError,
        lotGoals: subdivideLotGoals,
        onLotGoalsChange: setSubdivideLotGoals,
        goal: subdivideGoal,
        onGoalChange: setSubdivideGoal,
        commercial: subdivideCommercial,
        onCommercialChange: setSubdivideCommercial,
        priorities: subdividePriorities,
        onPrioritiesChange: setSubdividePriorities,
        frontagePickActive: subdivideFrontagePick,
        onFrontagePickToggle: (active) => {
          setSubdivideFrontagePick(active);
          if (!active) setSubdivideFrontageDraft(null);
        },
        conceptBundle: subdivideConcept,
        conceptError: subdivideConceptError,
        conceptStale,
        activeAltId: subdivideActiveAltId,
        onActiveAltChange: setSubdivideActiveAltId,
        presentation: subdividePresentation,
        onPresentationChange: setSubdividePresentation,
        overlayOpacity: subdivideOverlayOpacity,
        onOverlayOpacityChange: setSubdivideOverlayOpacity,
        highlightId: subdivideHighlightId,
        onHighlightChange: applyHighlight,
        onGenerate: handleSubdivideGenerate,
        onSaveConcept: handleSubdivideSaveConcept,
        onLoadSavedConcept: handleSubdivideLoadDraft,
        onClearConcept: () => {
          setSubdivideConcept(null);
          setSubdivideConceptError(null);
          setSubdivideConceptFingerprint(null);
          setSubdivideActiveAltId(null);
          setSubdivideHighlightId(null);
          clearSubdivideConceptOverlay();
        },
        flood: subdivideFlood,
        environment: subdivideEnvironment,
        siteContext: subdivideSiteContext,
        onClear: clearSubdivideSelection,
        onRemoveParcel: (key) => {
          setSubdivideParcels((prev) => {
            const next = prev.filter((p) => p.key !== key);
            if (next.length === 0) {
              setSubdivideFlood(null);
              setSubdivideEnvironment(null);
              setSubdivideSiteContext(null);
              setSubdividePin(null);
              setSubdivideTopology(null);
              setSubdivideConcept(null);
              setSubdivideConceptError(null);
              setSubdivideConceptFingerprint(null);
              setSubdivideActiveAltId(null);
              clearSubdivideConceptOverlay();
            }
            return next;
          });
        },
        onExit: exitSubdivide,
        variant: "sheet",
        section: subdivideSection,
        onSectionChange: (section) => {
          onSubdivideSectionChangeRef.current?.(section);
        },
        mapAction: subdivideMapAction,
        onMapActionChange: (action) => {
          if (action === "frontage") {
            setSubdivideFrontagePick(true);
            setSubdivideFrontageDraft(null);
          }
          onSubdivideMapActionChangeRef.current?.(action);
        },
        onMapActionDone: () => {
          if (subdivideMapAction === "frontage") {
            setSubdivideFrontagePick(false);
            setSubdivideFrontageDraft(null);
          }
          onSubdivideMapActionChangeRef.current?.(null);
          if (subdivideMapAction === "select") {
            onSubdivideSectionChangeRef.current?.("land");
          } else if (subdivideMapAction === "frontage") {
            onSubdivideSectionChangeRef.current?.("layout");
          } else if (subdivideMapAction === "edit") {
            onSubdivideSectionChangeRef.current?.("results");
          }
        },
        onMapActionCancel: () => {
          if (subdivideMapAction === "frontage") {
            setSubdivideFrontagePick(false);
            setSubdivideFrontageDraft(null);
          }
          onSubdivideMapActionChangeRef.current?.(null);
        },
      };
      publish(desk);
      return () => {
        if (tool !== "subdivide") publish(null);
      };
    }, [
      tool,
      subdivideParcels,
      subdivideTopology,
      subdivideTopoLoading,
      subdivideTopoError,
      subdivideLotGoals,
      subdivideGoal,
      subdivideCommercial,
      subdividePriorities,
      subdivideFrontagePick,
      subdivideConcept,
      subdivideConceptError,
      subdivideConceptFingerprint,
      subdivideActiveAltId,
      subdividePresentation,
      subdivideOverlayOpacity,
      subdivideHighlightId,
      subdivideFlood,
      subdivideEnvironment,
      subdivideSiteContext,
      subdivideSection,
      subdivideMapAction,
      subdivideEntrance,
      accessSegments,
    ]);

    function removeActiveFrame() {
      if (!activeFrameId) return;
      onFramesChange(frames.filter((f) => f.localId !== activeFrameId));
      onActiveFrameIdChange(null);
    }

    return (
      <div
        data-shi-map
        data-no-swipe-back
        data-map-sovereignty={MAP_SOVEREIGNTY_VERSION}
        data-map-free-world="1"
        data-research-map={mapFailed ? "fallback" : ready ? "ready" : "loading"}
        data-map-land={landPainted ? "ready" : "loading"}
        data-map-sky={lidar3d ? "on" : "off"}
        data-map-engine={engine}
        data-map-tools={chromePanel ?? "closed"}
        className={cn(
          "relative flex h-full w-full min-h-[240px] flex-col overflow-hidden story-surface",
          lidar3d && landPainted && "story-map-sky-on",
          className?.includes("h-full") &&
            "!h-full min-h-0 rounded-none border-0 shadow-none xl:!h-full",
          className,
        )}
      >
        <div className="relative min-h-0 w-full flex-1">
          {lidar3d && landPainted && engine === "maplibre" ? (
            <div
              data-map-sky-wash
              className="story-map-sky-layer"
              aria-hidden
            />
          ) : null}
          <div
            ref={containerRef}
            className={cn(
              "absolute inset-0 z-[1] [&_.maplibregl-map]:h-full [&_.maplibregl-map]:w-full [&_.maplibregl-canvas]:outline-none [&_.mapboxgl-map]:h-full [&_.mapboxgl-map]:w-full [&_.mapboxgl-canvas]:outline-none",
              lidar3d && landPainted ? "bg-transparent" : "bg-[#f8f4f0]",
            )}
          />
          {!landPainted && !mapFailed ? (
            <div
              data-map-land-cover
              className="pointer-events-none absolute inset-0 z-[3] flex items-end justify-center pb-[30%]"
              style={{ background: RESEARCH_PAPER }}
              aria-live="polite"
            >
              <p className="font-mono text-[11px] font-bold tracking-wide text-navy/70 uppercase">
                {RESEARCH_LAND_LOADING_COPY}
              </p>
            </div>
          ) : null}
        </div>

        {mapFailed ? (
          <div
            className="absolute inset-0 z-[15] flex items-center justify-center bg-[color-mix(in_srgb,var(--env-1)_88%,#0b1c18)] px-6"
            data-research-map-fallback
          >
            <div className="max-w-md rounded-xl bg-[var(--surface)] px-5 py-4 text-center">
              <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-gold uppercase">
                Map paused
              </p>
              <p className="mt-2 text-sm leading-relaxed text-ink">
                This browser can’t start the Research map (often WebGL). Search,
                property record, and the Access desk below still work.
              </p>
            </div>
          </div>
        ) : null}

        <div className="pointer-events-none absolute inset-0 z-10">
          {!chromeHidden ? (
            <div
              data-map-bottom-chrome
              data-map-chrome-dock
              className="pointer-events-none absolute inset-x-3 flex flex-col items-stretch gap-1.5"
            >
              {chromePanel === "map" ? (
                <div
                  data-map-panel="map"
                  data-map-chrome-cluster
                  className="pointer-events-auto story-glass max-h-[42vh] space-y-2 overflow-y-auto rounded-[var(--radius-md)] p-2"
                >
                  <p className="px-1 font-mono text-[9px] font-bold tracking-[0.14em] text-gold uppercase">
                    Map style
                  </p>
                  <div
                    data-map-basemap
                    className="relative flex flex-wrap gap-1"
                    role="group"
                    aria-label="Map style — exclusive"
                  >
                    {RESEARCH_VIEW_SKINS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        data-map-view-skin={opt.id}
                        onClick={() => {
                          setBase(opt.id);
                          setLidarHybrid(
                            opt.id === "imageryLabels" || opt.id === "satellite",
                          );
                        }}
                        title={opt.label}
                        className={cn(
                          "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                          base === opt.id && "story-map-tool-active",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <p className="px-1 pt-1 font-mono text-[9px] font-bold tracking-[0.14em] text-gold uppercase">
                    Overlays
                  </p>
                  <div
                    data-map-layers
                    className="relative flex flex-wrap items-center gap-1"
                  >
                    <div
                      data-map-lidar
                      data-map-terrain-world={lidar3d ? "yes" : "no"}
                      className="flex flex-wrap items-center gap-1"
                    >
                      <button
                        type="button"
                        data-map-group-terrain
                        onClick={() => setTerrainExpanded((v) => !v)}
                        className={cn(
                          "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                          terrainExpanded && "story-map-tool-active",
                        )}
                      >
                        {RESEARCH_TERRAIN_COPY.terrain}
                      </button>
                      <div
                        className="story-glass flex overflow-hidden rounded-lg p-0.5"
                        role="group"
                        aria-label="2D or 3D"
                      >
                        <button
                          type="button"
                          data-map-lidar-3d
                          data-map-lidar-3d-on={lidar3d ? "yes" : "no"}
                          data-map-mode="2d"
                          title={RESEARCH_TERRAIN_COPY.threeDOff}
                          onClick={() => setLidar3d(false)}
                          className={cn(
                            "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                            !lidar3d && "story-map-tool-active",
                          )}
                          data-story-sound="select"
                        >
                          2D
                        </button>
                        <button
                          type="button"
                          data-map-mode="3d"
                          title={RESEARCH_TERRAIN_COPY.threeDOn}
                          onClick={() => setLidar3d(true)}
                          className={cn(
                            "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                            lidar3d && "story-map-tool-active",
                          )}
                          data-story-sound="select"
                        >
                          3D
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowParcels((v) => !v)}
                        className={cn(
                          "story-map-tool inline-flex items-center gap-1",
                          showParcels && "story-map-tool-active",
                        )}
                      >
                        <Grid3x3 className="h-3.5 w-3.5" />
                        Parcels
                      </button>
                    </div>
                  </div>
                  {terrainExpanded ? (
                    <div className="space-y-1.5 border-t border-[color-mix(in_srgb,var(--paper)_10%,transparent)] pt-2">
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          data-map-lidar-toggle
                          data-map-lidar-on={lidarOn ? "yes" : "no"}
                          title={RESEARCH_LIDAR_COPY.title}
                          onClick={() => {
                            setLidarOn((on) => {
                              if (on) {
                                const prev = baseBeforeLidarRef.current;
                                baseBeforeLidarRef.current = null;
                                if (prev && !isPhotoSkin(base)) setBase(prev);
                                setLidarPinFt(null);
                                return false;
                              }
                              if (!isPhotoSkin(base) && !lidar3d) {
                                baseBeforeLidarRef.current = base;
                                setBase(
                                  researchLidarCanvasBase(base, false, lidar3d),
                                );
                              }
                              return true;
                            });
                          }}
                          className={cn(
                            "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                            lidarOn && "story-map-tool-active",
                          )}
                        >
                          <Mountain className="h-3.5 w-3.5" />
                          LiDAR
                        </button>
                        <button
                          type="button"
                          data-map-lidar-contours={lidarContours ? "yes" : "no"}
                          title={RESEARCH_LIDAR_COPY.contours.title}
                          onClick={() => setLidarContours((v) => !v)}
                          className={cn(
                            "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                            lidarContours && "story-map-tool-active",
                          )}
                        >
                          {RESEARCH_LIDAR_COPY.contours.short}
                        </button>
                        {RESEARCH_LIDAR_READS.map((id) => (
                          <button
                            key={id}
                            type="button"
                            data-map-lidar-product={id}
                            title={
                              id === "aspect"
                                ? RESEARCH_TERRAIN_COPY.aspectHint
                                : RESEARCH_LIDAR_COPY.products[id].title
                            }
                            onClick={() =>
                              setLidarRead((v) => (v === id ? null : id))
                            }
                            className={cn(
                              "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                              lidarRead === id && "story-map-tool-active",
                            )}
                          >
                            {id === "aspect"
                              ? RESEARCH_TERRAIN_COPY.aspect
                              : RESEARCH_LIDAR_COPY.products[id].short}
                          </button>
                        ))}
                      </div>
                      {lidar3d ? (
                        <div className="flex flex-wrap gap-2">
                          <label
                            data-map-lidar-elev
                            data-map-relief
                            className="flex w-[11rem] flex-col gap-0.5 rounded-md bg-[var(--paper,#f7f4ec)]/95 px-2 py-1"
                          >
                            <span className="font-mono text-[9px] font-bold text-navy/80">
                              {RESEARCH_TERRAIN_COPY.relief}
                            </span>
                            <input
                              type="range"
                              min={RESEARCH_LIDAR_ELEV_MIN}
                              max={RESEARCH_LIDAR_ELEV_MAX}
                              step={0.05}
                              value={lidarElev}
                              aria-label={RESEARCH_TERRAIN_COPY.relief}
                              onChange={(e) =>
                                setLidarElev(Number(e.target.value))
                              }
                              className="w-full accent-navy"
                            />
                          </label>
                          <label
                            data-map-view-height
                            className="flex w-[11rem] flex-col gap-0.5 rounded-md bg-[var(--paper,#f7f4ec)]/95 px-2 py-1"
                          >
                            <span className="font-mono text-[9px] font-bold text-navy/80">
                              {RESEARCH_TERRAIN_COPY.viewHeight}
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={1}
                              step={0.02}
                              value={viewHeight}
                              aria-label={RESEARCH_TERRAIN_COPY.viewHeight}
                              onChange={(e) =>
                                setViewHeight(Number(e.target.value))
                              }
                              className="w-full accent-navy"
                            />
                          </label>
                        </div>
                      ) : null}
                      {lidarOn && !lidar3d ? (
                        <label
                          data-map-lidar-strength
                          className="flex w-[11rem] flex-col gap-0.5 rounded-md bg-[var(--paper,#f7f4ec)]/95 px-2 py-1"
                        >
                          <span className="font-mono text-[9px] font-bold text-navy/80">
                            {RESEARCH_LIDAR_COPY.strength}
                          </span>
                          <input
                            type="range"
                            min={0.25}
                            max={1}
                            step={0.01}
                            value={lidarStrength}
                            aria-label={RESEARCH_LIDAR_COPY.strength}
                            onChange={(e) =>
                              setLidarStrength(Number(e.target.value))
                            }
                            className="w-full accent-navy"
                          />
                        </label>
                      ) : (
                        <span data-map-lidar-strength hidden />
                      )}
                      <p
                        data-map-lidar-read
                        className="rounded-md bg-[var(--paper,#f7f4ec)]/95 px-2 py-1 font-mono text-[10px] font-bold text-navy"
                      >
                        {lidarPinFt != null
                          ? `${RESEARCH_TERRAIN_COPY.tapPoint} ${lidarPinFt.toFixed(0)} ft`
                          : lidarElevFt != null
                            ? `${lidarElevFt.toFixed(0)} ft · ${RESEARCH_TERRAIN_COPY.source}`
                            : RESEARCH_TERRAIN_COPY.honesty}
                      </p>
                      {parcelTerrain ? (
                        <div
                          data-map-parcel-terrain
                          className="rounded-md bg-[var(--paper,#f7f4ec)]/95 px-2 py-1.5"
                        >
                          <p className="font-mono text-[9px] font-extrabold uppercase text-navy">
                            Terrain
                          </p>
                          <p className="font-mono text-[10px] font-bold text-navy">
                            {parcelTerrain.minFt.toFixed(0)}–
                            {parcelTerrain.maxFt.toFixed(0)} ft · Relief{" "}
                            {parcelTerrain.reliefFt.toFixed(0)} ft
                          </p>
                          <p className="font-mono text-[8px] leading-snug text-navy/80">
                            {parcelTerrain.archieRead}
                          </p>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <>
                      <span data-map-lidar-read hidden />
                      <span data-map-lidar-strength hidden />
                    </>
                  )}
                  <button
                    type="button"
                    data-map-lidar-hybrid
                    data-map-lidar-hybrid-on={
                      base === "imageryLabels" ? "yes" : "no"
                    }
                    hidden
                    aria-hidden
                    tabIndex={-1}
                    title={RESEARCH_LIDAR_COPY.hybrid.title}
                    onClick={() => setBase("imageryLabels")}
                  >
                    {RESEARCH_LIDAR_COPY.hybrid.short}
                  </button>
                </div>
              ) : null}

              {chromePanel === "tools" ||
              tool !== "pan" ||
              isDrawFamily(tool) ? (
                <div
                  data-map-panel="tools"
                  data-map-draw-tools
                  className="pointer-events-auto flex max-w-full flex-wrap items-center gap-1.5 story-glass rounded-[var(--radius-md)] p-1"
                >
                  <button
                    type="button"
                    data-map-toolbox
                    data-map-toolbox-open={
                      chromePanel === "tools" || tool !== "pan" ? "yes" : "no"
                    }
                    onClick={() =>
                      setChromePanel((p) => (p === "tools" ? null : "tools"))
                    }
                    className={cn(
                      "story-map-tool",
                      (chromePanel === "tools" || tool !== "pan") &&
                        "story-map-tool-active",
                    )}
                    title="Tools — Hand, Measure, Draw, Subdivide"
                  >
                    <Wrench className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Tools</span>
                  </button>
                  {chromePanel === "tools" || tool !== "pan" ? (
                    <>
                      <button
                        type="button"
                        data-map-tool="hand"
                        onClick={() => {
                          clearFreehandDraft();
                          clearBoxDraft();
                          clearMeasure();
                          if (tool === "subdivide") clearSubdivideSelection();
                          setDrawWarn("");
                          setTool("pan");
                        }}
                        className={cn(
                          "story-map-tool",
                          tool === "pan" && "story-map-tool-active",
                        )}
                        title="Hand — pan and select"
                      >
                        <Hand className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Hand</span>
                      </button>
                      <button
                        type="button"
                        data-map-tool="measure"
                        onClick={() => {
                          clearFreehandDraft();
                          clearBoxDraft();
                          if (tool === "subdivide") clearSubdivideSelection();
                          setDrawWarn("");
                          setTool("measure");
                        }}
                        className={cn(
                          "story-map-tool",
                          tool === "measure" && "story-map-tool-active",
                        )}
                        title="Measure distance and area"
                      >
                        <Ruler className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Measure</span>
                      </button>
                      <button
                        type="button"
                        data-map-tool="draw"
                        data-map-draw-path="freehand"
                        onClick={() => {
                          if (!canDrawFrames) {
                            setDrawWarn(
                              "Pick a county before drawing market frames",
                            );
                            return;
                          }
                          clearMeasure();
                          clearFreehandDraft();
                          clearBoxDraft();
                          if (tool === "subdivide") clearSubdivideSelection();
                          setTool("freehand");
                        }}
                        className={cn(
                          "story-map-tool",
                          tool === "freehand" && "story-map-tool-active",
                          !canDrawFrames && "opacity-60",
                        )}
                        title={
                          canDrawFrames
                            ? "Draw Market Frame"
                            : "Pick a county first"
                        }
                      >
                        <PenTool className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Draw</span>
                      </button>
                      <button
                        type="button"
                        data-map-tool="subdivide"
                        onClick={() => {
                          if (tool === "subdivide") {
                            exitSubdivide();
                            return;
                          }
                          enterSubdivide();
                        }}
                        className={cn(
                          "story-map-tool",
                          tool === "subdivide" && "story-map-tool-active",
                        )}
                        title="Subdivide — multi-select parcels"
                      >
                        <Combine className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">Subdivide</span>
                      </button>
                      {onAccessTrafficToggle ? (
                        <button
                          type="button"
                          onClick={() => onAccessTrafficToggle()}
                          className={cn(
                            "story-map-tool",
                            accessTrafficOn && "story-map-tool-active",
                          )}
                          title="Show planning traffic counts on this map (Access)"
                          data-research-access-traffic-tool
                        >
                          <Route className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">
                            {accessTrafficLoading ? "Traffic…" : "Traffic"}
                          </span>
                        </button>
                      ) : null}
                    </>
                  ) : null}
                  {tool === "measure" ? (
                    <>
                      <label className="story-map-tool-muted inline-flex items-center gap-1 px-1.5 py-1">
                        <span className="sr-only">Distance unit</span>
                        <select
                          data-map-measure-dist-unit
                          value={distUnit}
                          onChange={(e) =>
                            setDistUnit(e.target.value as DistanceUnit)
                          }
                          title="Distance unit"
                          className="story-map-tool-input max-w-[4.5rem]"
                        >
                          {RESEARCH_DIST_UNITS.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="story-map-tool-muted inline-flex items-center gap-1 px-1.5 py-1">
                        <span className="sr-only">Area unit</span>
                        <select
                          data-map-measure-area-unit
                          value={areaUnit}
                          onChange={(e) =>
                            setAreaUnit(e.target.value as AreaUnit)
                          }
                          title="Area unit"
                          className="story-map-tool-input max-w-[5rem]"
                        >
                          {RESEARCH_AREA_UNITS.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {measurePoints.length >= 2 ? (
                        <span
                          data-map-measure-readout
                          className="story-map-tool-muted max-w-[14rem] px-1.5 font-mono text-[10px] font-bold normal-case leading-snug"
                        >
                          {formatDistanceIn(
                            pathLengthMeters(measurePoints),
                            distUnit,
                          )}
                          {measureTip && measurePoints.length >= 1
                            ? ` · live ${formatDistanceIn(
                                pathLengthMeters([
                                  measurePoints[measurePoints.length - 1]!,
                                  measureTip,
                                ]),
                                distUnit,
                              )}`
                            : ""}
                          {measurePoints.length >= 3
                            ? ` · ${formatAreaIn(
                                polygonAreaSqMeters(measurePoints),
                                areaUnit,
                              )}`
                            : ""}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        data-map-measure-undo
                        onClick={undoMeasurePoint}
                        disabled={measurePoints.length === 0}
                        className={cn(
                          "story-map-tool",
                          measurePoints.length === 0 && "opacity-40",
                        )}
                        title="Undo last point"
                      >
                        <Undo2 className="h-3.5 w-3.5" />
                        <span className="sr-only">Undo</span>
                      </button>
                      <button
                        type="button"
                        data-map-measure-redo
                        onClick={redoMeasurePoint}
                        disabled={measureRedoStack.length === 0}
                        className={cn(
                          "story-map-tool",
                          measureRedoStack.length === 0 && "opacity-40",
                        )}
                        title="Redo point"
                      >
                        <Redo2 className="h-3.5 w-3.5" />
                        <span className="sr-only">Redo</span>
                      </button>
                      <button
                        type="button"
                        data-map-measure-clear
                        onClick={() => clearMeasure()}
                        disabled={
                          measurePoints.length === 0 &&
                          measureRedoStack.length === 0
                        }
                        className={cn(
                          "story-map-tool",
                          measurePoints.length === 0 &&
                            measureRedoStack.length === 0 &&
                            "opacity-40",
                        )}
                        title="Clear measure"
                      >
                        <X className="h-3.5 w-3.5" />
                        <span className="sr-only">Clear</span>
                      </button>
                    </>
                  ) : tool === "subdivide" ? (
                    <button
                      type="button"
                      data-subdivide-tool-clear
                      onClick={() => {
                        if (subdivideParcels.length > 0) {
                          clearSubdivideSelection();
                        } else {
                          exitSubdivide();
                        }
                      }}
                      className="story-map-tool"
                      title={
                        subdivideParcels.length > 0
                          ? "Clear selection"
                          : "Exit Subdivide"
                      }
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {subdivideParcels.length > 0 ? "Clear" : "Exit"}
                      </span>
                    </button>
                  ) : tool !== "pan" ? (
                    <button
                      type="button"
                      onClick={() => {
                        clearFreehandDraft();
                        clearBoxDraft();
                        clearMeasure();
                        setDrawWarn("");
                        setTool("pan");
                      }}
                      className="story-map-tool"
                      title="Cancel (Esc)"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Cancel</span>
                    </button>
                  ) : null}
                  {activeFrameId ? (
                    <button
                      type="button"
                      onClick={removeActiveFrame}
                      className="story-map-tool"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">Remove</span>
                    </button>
                  ) : null}
                  {chromePanel === "tools" || isDrawFamily(tool) ? (
                    <span className="story-map-tool-muted px-1">
                      {frames.length}/{SHI_CAPS.maxFramesOnMap}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <p
                data-map-hint
                data-map-hint-kind={
                  drawWarn
                    ? "warn"
                    : tool === "subdivide"
                      ? "subdivide"
                      : tool !== "pan"
                        ? "draw"
                        : "idle"
                }
                className={cn(
                  "pointer-events-none inline-flex max-w-[min(92%,28rem)] items-center gap-1.5 self-start rounded-lg px-2 py-1 font-mono text-[10px] font-bold uppercase",
                  drawWarn
                    ? "bg-red-50/95 text-red-800"
                    : "bg-[var(--paper,#f7f4ec)]/95 text-navy",
                  tool === "pan" && !drawWarn && "hidden",
                )}
              >
                <Layers className="h-3 w-3 shrink-0" />
                {drawWarn
                  ? drawWarn
                  : tool === "measure"
                    ? measurePoints.length === 0
                      ? "Tap precise ends · undo/redo · X clears"
                      : "Tap next point · undo/redo · X clears"
                    : tool === "subdivide"
                      ? subdivideMapAction === "frontage" ||
                        subdivideFrontagePick
                        ? "Tap two boundary points · Done / Cancel in sheet"
                        : subdivideMapAction === "edit"
                          ? "Adjust map view · Done in sheet when finished"
                          : subdivideParcels.length === 0
                            ? "Tap parcels to select · tap again to remove"
                            : `${subdivideParcels.length} selected · tap to toggle · Clear in tools`
                      : tool === "rectangle"
                        ? boxDraftActive
                          ? "Move to size · click second corner · Esc cancel"
                          : "Click two corners — adds a new market frame"
                        : tool === "radius"
                          ? `Click center — ${radiusMiles}-mile radius · Esc cancel`
                          : tool === "freehand"
                            ? freehandHint === "closeable"
                              ? "Near start — release to seal frame"
                              : freehandHint === "drawing"
                                ? "Draw a loop · return to start to snap-seal"
                                : "Hold and draw · loop back to start to seal"
                            : "Pan · click frame to select · click parcel for record"}
              </p>

              <div
                data-map-chrome-actions
                className="pointer-events-auto flex items-center gap-1.5 self-center story-glass rounded-[var(--radius-md)] p-1"
                role="toolbar"
                aria-label="Map and tools"
              >
                <button
                  type="button"
                  data-map-chrome="map"
                  data-map-chrome-open={chromePanel === "map" ? "yes" : "no"}
                  onClick={() =>
                    setChromePanel((p) => (p === "map" ? null : "map"))
                  }
                  className={cn(
                    "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                    chromePanel === "map" && "story-map-tool-active",
                  )}
                >
                  Map
                </button>
                <button
                  type="button"
                  data-map-chrome="tools"
                  data-map-chrome-open={chromePanel === "tools" ? "yes" : "no"}
                  onClick={() =>
                    setChromePanel((p) => (p === "tools" ? null : "tools"))
                  }
                  className={cn(
                    "story-map-tool font-mono text-[10px] font-extrabold tracking-wide uppercase",
                    (chromePanel === "tools" || tool !== "pan") &&
                      "story-map-tool-active",
                  )}
                >
                  Tools
                </button>
                <button
                  type="button"
                  data-map-locate
                  onClick={() => {
                    if (!navigator.geolocation) {
                      setDrawWarn("This browser cannot share a location.");
                      return;
                    }
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        mapRef.current?.flyTo({
                          center: [pos.coords.longitude, pos.coords.latitude],
                          zoom: Math.max(mapRef.current.getZoom(), 14),
                          duration: 700,
                        });
                        setDrawWarn("");
                      },
                      () => {
                        setDrawWarn("Could not read your location.");
                      },
                    );
                  }}
                  className="story-map-tool"
                  title="Current location"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Locate</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <span data-map-basemap hidden />
              <span data-map-layers hidden />
              <span data-map-chrome-cluster hidden />
              <span data-map-toolbox hidden />
              <span data-map-locate hidden />
              <span data-map-measure-undo hidden />
              <span data-map-measure-redo hidden />
              <span data-map-measure-clear hidden />
              <span data-map-mode="2d" hidden />
              <span data-map-mode="3d" hidden />
              <span data-map-tool="hand" hidden />
              <span data-map-tool="measure" hidden />
              <span data-map-tool="draw" hidden />
              <span data-map-lidar-strength hidden />
              <span data-map-lidar-read hidden />
            </>
          )}
        </div>
      </div>
    );
  },
);
