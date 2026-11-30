"use client";

import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { X } from "lucide-react";
import type { FloodFact } from "@/lib/shi/flood-fema";
import type { EnvironmentDesk } from "@/lib/shi/environment-desk";
import type { SubdivideTopologyResult } from "@/lib/shi/subdivide-topology";
import {
  DEFAULT_SUBDIVIDE_LOT_GOALS,
  SUBDIVIDE_LOT_PRESETS,
  SUBDIVIDE_SELECTION_LABEL,
  formatSubdivideAcres,
  parseCustomAcres,
  subdivideTopologyFlagRows,
  type SubdivideLotGoals,
  type SubdivideSelectedParcel,
} from "@/lib/shi/subdivide-desk";
import {
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
  SUBDIVIDE_CONCEPT_ENGINE,
  formatConceptAcres,
  type SubdivideCommercialAllocation,
  type SubdivideConceptAlternative,
  type SubdivideConceptBundle,
  type SubdivideConceptPresentation,
  type SubdivideDevGoal,
  type SubdividePriorities,
} from "@/lib/shi/subdivide-concept";
import { SUBDIVIDE_CONCEPT_LABEL } from "@/lib/shi/subdivide-honesty";
import { cn } from "@/lib/utils";

export type SubdivideSiteContext = {
  soilsHydgrp: string | null;
  soilsHonesty: string | null;
  soilsHonestyTag: string | null;
  atlas24h10yrIn: string | null;
  atlasHonesty: string | null;
  atlasHonestyTag: string | null;
  nlcdLabel: string | null;
  nlcdClass: number | null;
  nlcdImpervious: number | null;
  nlcdHonesty: string | null;
  nlcdHonestyTag: string | null;
  terrainMeanSlopePct: number | null;
  terrainMaxSlopePct: number | null;
  terrainReliefFt: number | null;
  terrainMinFt: number | null;
  terrainMaxFt: number | null;
  terrainMeanFt: number | null;
  terrainAspect: string | null;
  terrainHonesty: string | null;
  mappedRoadFrontageFt: number | null;
  mappedRoadRoutes: string | null;
  mappedRoadHonesty: string | null;
  loading: boolean;
};

export type SubdivideSheetSection = "land" | "layout" | "options" | "results";

export type SubdivideMapAction = "select" | "frontage" | "edit" | null;

export type ShiSubdivideDeskProps = {
  parcels: SubdivideSelectedParcel[];
  topology: SubdivideTopologyResult | null;
  topologyLoading: boolean;
  topologyError: string | null;
  lotGoals: SubdivideLotGoals;
  onLotGoalsChange: (next: SubdivideLotGoals) => void;
  goal: SubdivideDevGoal;
  onGoalChange: (goal: SubdivideDevGoal) => void;
  commercial: SubdivideCommercialAllocation;
  onCommercialChange: (next: SubdivideCommercialAllocation) => void;
  priorities: SubdividePriorities;
  onPrioritiesChange: (next: SubdividePriorities) => void;
  frontagePickActive: boolean;
  onFrontagePickToggle: (active: boolean) => void;
  conceptBundle: SubdivideConceptBundle | null;
  conceptError: string | null;
  conceptStale: boolean;
  activeAltId: string | null;
  onActiveAltChange: (id: string) => void;
  presentation: SubdivideConceptPresentation;
  onPresentationChange: (p: SubdivideConceptPresentation) => void;
  overlayOpacity: number;
  onOverlayOpacityChange: (n: number) => void;
  highlightId: string | null;
  onHighlightChange: (id: string | null) => void;
  onGenerate: () => void;
  onSaveConcept?: () => void;
  onLoadSavedConcept?: () => void;
  onClearConcept: () => void;
  flood: FloodFact | null;
  environment: EnvironmentDesk | null;
  siteContext: SubdivideSiteContext | null;
  onClear: () => void;
  onRemoveParcel: (key: string) => void;
  onExit: () => void;
  /** Sheet-hosted workspace (default). */
  variant?: "sheet" | "float";
  /** Collapsed / peek compact summary only. */
  compact?: boolean;
  section?: SubdivideSheetSection;
  onSectionChange?: (section: SubdivideSheetSection) => void;
  mapAction?: SubdivideMapAction;
  onMapActionChange?: (action: SubdivideMapAction) => void;
  onMapActionDone?: () => void;
  onMapActionCancel?: () => void;
};

const SECTIONS: { id: SubdivideSheetSection; label: string }[] = [
  { id: "land", label: "Land" },
  { id: "layout", label: "Layout" },
  { id: "options", label: "Options" },
  { id: "results", label: "Results" },
];

function honestyChip(tag: string) {
  return (
    <span className="rounded bg-[color-mix(in_srgb,var(--paper)_14%,transparent)] px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wide text-[color-mix(in_srgb,var(--paper)_78%,transparent)]">
      {tag}
    </span>
  );
}

function SelectChip({
  active,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "min-h-10 rounded-lg px-3 py-2 text-[15px] font-semibold leading-tight transition-colors",
        active
          ? "bg-gold text-navy"
          : "bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] text-[var(--paper)] hover:bg-[color-mix(in_srgb,var(--paper)_16%,transparent)]",
        rest.className,
      )}
    >
      {children}
    </button>
  );
}

function LotSizeControl({
  label,
  hint,
  acres,
  mode,
  customRaw,
  onPreset,
  onCustomRaw,
  onBlurCustom,
}: {
  label: string;
  hint: string;
  acres: number;
  mode: "preset" | "custom";
  customRaw: string;
  onPreset: (n: number) => void;
  onCustomRaw: (raw: string) => void;
  onBlurCustom: () => void;
}) {
  return (
    <div className="space-y-2" data-subdivide-lot-group={label}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[15px] font-semibold text-[var(--paper)]">
          {label}
        </span>
        <span className="text-[12px] text-[var(--muted)]">{hint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {SUBDIVIDE_LOT_PRESETS.map((n) => (
          <SelectChip
            key={n}
            data-subdivide-lot-preset={n}
            data-subdivide-lot-role={
              label.toLowerCase().includes("min") ? "min" : "target"
            }
            active={mode === "preset" && acres === n}
            onClick={() => onPreset(n)}
          >
            {n} ac
          </SelectChip>
        ))}
        <label className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] px-3 py-1.5">
          <span className="sr-only">Custom {label}</span>
          <input
            data-subdivide-lot-custom={
              label.toLowerCase().includes("min") ? "min" : "target"
            }
            type="text"
            inputMode="decimal"
            placeholder="Custom"
            value={mode === "custom" ? customRaw : ""}
            onChange={(e) => onCustomRaw(e.target.value)}
            onBlur={onBlurCustom}
            className="w-[5.5rem] border-0 bg-transparent text-[15px] font-semibold tabular-nums text-[var(--paper)] outline-none placeholder:text-[var(--muted)]"
          />
          <span className="text-[13px] text-[var(--muted)]">ac</span>
        </label>
      </div>
    </div>
  );
}

const RESULT_KIND: Record<string, string> = {
  residential: "residential_lot",
  "residential-range": "residential_lot",
  commercial: "commercial_lot",
  green: "green",
  drainage: "drainage_reservation",
  roads: "road",
  parent: "parent",
  frontage: "entrance",
};

function ResultsBlock({
  alt,
  highlightId,
  onHighlightChange,
}: {
  alt: SubdivideConceptAlternative;
  highlightId: string | null;
  onHighlightChange: (id: string | null) => void;
}) {
  const s = alt.summary;
  const selectedFeature =
    highlightId && !highlightId.startsWith("kind:")
      ? alt.features.find((f) => f.properties.id === highlightId) ?? null
      : null;
  const rowActive = (id: string) => {
    if (!highlightId) return false;
    if (highlightId === id) return true;
    const kind = RESULT_KIND[id];
    return kind != null && highlightId === `kind:${kind}`;
  };
  const row = (
    id: string,
    label: string,
    value: string,
    honesty?: string,
  ) => (
    <button
      key={id}
      type="button"
      data-subdivide-result-row={id}
      data-subdivide-result-active={rowActive(id) ? "1" : "0"}
      onClick={() => onHighlightChange(rowActive(id) ? null : id)}
      className={cn(
        "flex w-full items-start justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-[15px] leading-snug",
        rowActive(id)
          ? "bg-gold/20 text-[var(--paper)] ring-1 ring-gold/50"
          : "bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] text-[var(--paper)] hover:bg-[color-mix(in_srgb,var(--paper)_12%,transparent)]",
      )}
    >
      <span className="font-medium">{label}</span>
      <span className="shrink-0 text-right font-mono tabular-nums text-[color-mix(in_srgb,var(--paper)_88%,transparent)]">
        {value}
        {honesty ? (
          <span className="mt-0.5 block text-[10px] font-bold uppercase text-[var(--muted)]">
            {honesty}
          </span>
        ) : null}
      </span>
    </button>
  );

  return (
    <div data-subdivide-results className="space-y-1.5">
      <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
        Results · {alt.title}
      </div>
      {selectedFeature &&
      (selectedFeature.properties.kind === "residential_lot" ||
        selectedFeature.properties.kind === "commercial_lot" ||
        selectedFeature.properties.kind === "drainage_reservation" ||
        selectedFeature.properties.kind === "green") ? (
        <div
          data-subdivide-lot-detail
          className="rounded-lg bg-gold/15 px-3 py-2.5 ring-1 ring-gold/40"
        >
          <div className="text-[12px] font-bold uppercase tracking-wide text-gold">
            Selected on map
          </div>
          <div className="mt-1 text-[16px] font-semibold text-[var(--paper)]">
            {selectedFeature.properties.label}
          </div>
          <div className="mt-0.5 font-mono text-[12px] text-[var(--muted)]">
            {selectedFeature.properties.kind.replace(/_/g, " ")} ·{" "}
            {selectedFeature.properties.honesty} · final polygon acres
          </div>
          <button
            type="button"
            data-subdivide-lot-detail-clear
            onClick={() => onHighlightChange(null)}
            className="mt-2 text-[13px] font-semibold text-gold"
          >
            Clear selection
          </button>
        </div>
      ) : null}
      {row(
        "parent",
        "Selected acreage",
        `${formatConceptAcres(s.parentAcres)} ac`,
        s.parentHonesty,
      )}
      {row(
        "residential",
        `Residential lots · ${s.residentialLotCount}`,
        `${formatConceptAcres(s.residentialAcres)} ac`,
        "Calculated",
      )}
      {s.commercialLotCount > 0
        ? row(
            "commercial",
            `Commercial lots · ${s.commercialLotCount}`,
            `${formatConceptAcres(s.commercialAcres)} ac`,
            "Calculated",
          )
        : null}
      {s.roadLengthFt > 0
        ? row(
            "roads",
            "Road length",
            `${Math.round(s.roadLengthFt).toLocaleString()} ft · ${formatConceptAcres(s.roadRowAcres)} ac ROW`,
            "Assumption",
          )
        : null}
      {s.greenAcres > 0
        ? row(
            "green",
            "Green space",
            `${formatConceptAcres(s.greenAcres)} ac`,
            "Assumption",
          )
        : null}
      {s.drainageReserveAcres > 0
        ? row(
            "drainage",
            "Potential drainage area",
            `${formatConceptAcres(s.drainageReserveAcres)} ac`,
            s.drainageHonesty,
          )
        : null}
      <p
        data-subdivide-drainage-status
        className="px-1 text-[12px] leading-snug text-[var(--muted)]"
      >
        {s.drainageStatus}
      </p>
    </div>
  );
}

const MAP_ACTION_COPY: Record<
  Exclude<SubdivideMapAction, null>,
  { title: string; instruction: string }
> = {
  select: {
    title: "Select parcels",
    instruction: "Tap parcels on the map to add or remove them.",
  },
  frontage: {
    title: "Choose entrance / frontage",
    instruction:
      "Tap two points on the parcel boundary for the proposed entrance edge. A nearby highway is not automatically available access.",
  },
  edit: {
    title: "Inspect layout",
    instruction:
      "Pan and zoom to inspect roads and lots. Tap a proposed lot on the map for its acres in Results. Change Layout priorities and Update layout to redraw.",
  },
};

/**
 * Subdivide workspace — lives inside the Research bottom sheet.
 * Layout / readability / interaction only; calculations stay upstream.
 */
export function ShiSubdivideDesk({
  parcels,
  topology,
  topologyLoading,
  topologyError,
  lotGoals,
  onLotGoalsChange,
  goal,
  onGoalChange,
  commercial,
  onCommercialChange,
  priorities,
  onPrioritiesChange,
  frontagePickActive,
  onFrontagePickToggle,
  conceptBundle,
  conceptError,
  conceptStale,
  activeAltId,
  onActiveAltChange,
  presentation,
  onPresentationChange,
  overlayOpacity,
  onOverlayOpacityChange,
  highlightId,
  onHighlightChange,
  onGenerate,
  onSaveConcept,
  onLoadSavedConcept,
  onClearConcept,
  flood,
  environment,
  siteContext,
  onClear,
  onRemoveParcel,
  onExit,
  variant = "sheet",
  compact = false,
  section: sectionProp,
  onSectionChange,
  mapAction = null,
  onMapActionChange,
  onMapActionDone,
  onMapActionCancel,
}: ShiSubdivideDeskProps) {
  const flags = subdivideTopologyFlagRows(topology, parcels.length);
  const cadTag = topology?.honesty.cadAcresSum ?? "Observed";
  const calcTag = topology?.honesty.calculatedAcres ?? "Unknown";
  const canGenerate =
    parcels.length > 0 &&
    topology != null &&
    topology.combinedCalculatedAcres != null &&
    !topologyLoading;

  const activeAlt =
    conceptBundle?.alternatives.find((a) => a.id === activeAltId) ??
    conceptBundle?.alternatives[0] ??
    null;

  const [sectionLocal, setSectionLocal] =
    useState<SubdivideSheetSection>("land");
  const section = sectionProp ?? sectionLocal;
  const setSection = (next: SubdivideSheetSection) => {
    setSectionLocal(next);
    onSectionChange?.(next);
  };

  const [minCustom, setMinCustom] = useState(
    lotGoals.minMode === "custom" ? String(lotGoals.minAcres) : "",
  );
  const [targetCustom, setTargetCustom] = useState(
    lotGoals.targetMode === "custom" ? String(lotGoals.targetAcres) : "",
  );
  const [commercialAcresRaw, setCommercialAcresRaw] = useState(
    String(commercial.acres),
  );
  const [commercialPctRaw, setCommercialPctRaw] = useState(
    String(commercial.percent),
  );

  useEffect(() => {
    setCommercialAcresRaw(String(commercial.acres));
  }, [commercial.acres]);
  useEffect(() => {
    setCommercialPctRaw(String(commercial.percent));
  }, [commercial.percent]);

  const wetlands = environment?.wetlands;
  const showFlood = Boolean(flood?.userReveal);
  const showWetlands = Boolean(wetlands?.userReveal);

  const banner = activeAlt
    ? SUBDIVIDE_CONCEPT_LABEL
    : SUBDIVIDE_SELECTION_LABEL;

  const calcAcresLabel = topologyLoading
    ? "…"
    : formatSubdivideAcres(topology?.combinedCalculatedAcres ?? null);

  const startMapAction = (action: Exclude<SubdivideMapAction, null>) => {
    if (action === "frontage") {
      onFrontagePickToggle(true);
    }
    onMapActionChange?.(action);
  };

  const finishMapAction = (mode: "done" | "cancel") => {
    if (mode === "cancel") {
      if (mapAction === "frontage") {
        onFrontagePickToggle(false);
      }
      onMapActionCancel?.();
      return;
    }
    if (mapAction === "frontage") {
      onFrontagePickToggle(false);
    }
    onMapActionDone?.();
  };

  if (mapAction) {
    const copy = MAP_ACTION_COPY[mapAction];
    return (
      <div
        data-subdivide-desk
        data-subdivide-map-action={mapAction}
        className="space-y-2 text-[var(--paper)]"
      >
        {/* CTAs first so peek snap keeps Done/Cancel above the fold */}
        <div
          data-subdivide-map-action-controls
          className="flex gap-2"
        >
          <button
            type="button"
            data-subdivide-map-action-done
            onClick={() => finishMapAction("done")}
            className="min-h-11 flex-1 rounded-xl bg-gold px-4 text-[15px] font-bold text-navy"
          >
            Done
          </button>
          <button
            type="button"
            data-subdivide-map-action-cancel
            onClick={() => finishMapAction("cancel")}
            className="min-h-11 flex-1 rounded-xl bg-[color-mix(in_srgb,var(--paper)_12%,transparent)] px-4 text-[15px] font-bold text-[var(--paper)]"
          >
            Cancel
          </button>
        </div>
        <p
          data-subdivide-map-instruction
          className="text-[15px] leading-snug text-[color-mix(in_srgb,var(--paper)_88%,transparent)]"
        >
          {copy.instruction}
        </p>
        {mapAction === "select" ? (
          <p className="text-[13px] text-[var(--muted)]">
            {parcels.length} selected ·{" "}
            {formatSubdivideAcres(topology?.combinedCalculatedAcres ?? null)}{" "}
            ac calculated
          </p>
        ) : null}
        {mapAction === "frontage" && frontagePickActive ? (
          <p className="text-[13px] text-gold">
            {commercial.frontage
              ? "Frontage set — Done to keep, or tap again to retake."
              : "Boundary is highlighted — tap endpoint A, then B."}
          </p>
        ) : null}
      </div>
    );
  }

  if (compact) {
    return (
      <div
        data-subdivide-desk
        data-subdivide-compact="true"
        className="space-y-1 text-[var(--paper)]"
      >
        <p className="truncate text-[15px] font-semibold">
          {parcels.length} parcel{parcels.length === 1 ? "" : "s"} ·{" "}
          {calcAcresLabel} ac
        </p>
        <p className="truncate text-[12px] text-[var(--muted)]">
          {section === "results" && activeAlt
            ? activeAlt.title
            : "Drag up to edit Subdivide"}
        </p>
      </div>
    );
  }

  return (
    <div
      data-subdivide-desk
      data-subdivide-variant={variant}
      className="flex flex-col gap-3 text-[var(--paper)]"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p
            data-subdivide-honesty-banner
            className="text-[13px] leading-snug text-[color-mix(in_srgb,var(--paper)_78%,transparent)]"
          >
            {banner}
          </p>
        </div>
        <button
          type="button"
          data-subdivide-exit
          onClick={onExit}
          className="inline-flex min-h-10 min-w-10 shrink-0 items-center justify-center rounded-lg bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] text-[var(--paper)]"
          title="Exit Subdivide"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Exit</span>
        </button>
      </header>

      <div
        data-subdivide-summary
        className="grid grid-cols-2 gap-3 rounded-xl bg-[color-mix(in_srgb,var(--paper)_8%,transparent)] p-3"
      >
        <div>
          <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
            Selected
          </div>
          <div
            data-subdivide-count
            className="font-mono text-[16px] font-extrabold tabular-nums text-[var(--paper)]"
          >
            {parcels.length}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
            CAD acres {honestyChip(cadTag)}
          </div>
          <div
            data-subdivide-cad-acres
            className="font-mono text-[16px] font-extrabold tabular-nums text-[var(--paper)]"
          >
            {formatSubdivideAcres(topology?.cadAcresSum ?? null)}
            {topology && topology.cadAcresMissing > 0 ? (
              <span className="ml-1 text-[12px] font-normal text-[var(--muted)]">
                ({topology.cadAcresMissing} missing)
              </span>
            ) : null}
          </div>
        </div>
        <div className="col-span-2">
          <div className="flex items-center gap-1 font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
            Combined calculated acres {honestyChip(calcTag)}
          </div>
          <div
            data-subdivide-calc-acres
            className="font-mono text-[16px] font-extrabold tabular-nums text-[var(--paper)]"
          >
            {calcAcresLabel}
          </div>
        </div>
      </div>

      <div
        data-subdivide-sections
        className="flex gap-1 overflow-x-auto pb-0.5"
        role="tablist"
        aria-label="Subdivide sections"
      >
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={section === s.id}
            data-subdivide-section={s.id}
            data-subdivide-section-active={section === s.id ? "1" : "0"}
            onClick={() => setSection(s.id)}
            className={cn(
              "min-h-10 shrink-0 rounded-lg px-3 text-[14px] font-bold",
              section === s.id
                ? "bg-gold text-navy"
                : "bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] text-[var(--paper)]",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>

      {topologyError ? (
        <p
          data-subdivide-topo-error
          className="rounded-lg bg-red-500/20 px-3 py-2 text-[14px] text-red-100"
        >
          {topologyError}
        </p>
      ) : null}

      {section === "land" ? (
        <div data-subdivide-section-panel="land" className="space-y-3">
          <button
            type="button"
            data-subdivide-select-parcels
            onClick={() => startMapAction("select")}
            className="min-h-11 w-full rounded-xl bg-gold px-4 text-[15px] font-bold text-navy"
          >
            Select parcels
          </button>

          <div data-subdivide-flags className="space-y-1.5">
            <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
              Assemblage
            </div>
            <ul className="space-y-1.5">
              {flags.map((f) => (
                <li
                  key={f.id}
                  data-subdivide-flag={f.id}
                  data-subdivide-flag-tone={f.tone}
                  className={cn(
                    "rounded-lg px-3 py-2 text-[14px] leading-snug text-[var(--paper)]",
                    f.tone === "ok" && "bg-teal-500/15",
                    f.tone === "warn" && "bg-amber-500/20",
                    (f.tone === "info" || f.tone === "unknown") &&
                      "bg-[color-mix(in_srgb,var(--paper)_6%,transparent)]",
                  )}
                >
                  <span className="font-medium">{f.label}</span>{" "}
                  {honestyChip(f.honesty)}
                  {f.detail ? (
                    <span className="mt-0.5 block text-[12px] text-[var(--muted)]">
                      {f.detail}
                    </span>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          {parcels.length > 0 ? (
            <div data-subdivide-parcel-list className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
                  Parcels
                </span>
                <button
                  type="button"
                  data-subdivide-clear
                  onClick={onClear}
                  className="min-h-9 rounded-lg px-3 text-[13px] font-semibold text-gold"
                >
                  Clear
                </button>
              </div>
              <ul className="max-h-40 space-y-1.5 overflow-y-auto">
                {parcels.map((p) => (
                  <li
                    key={p.key}
                    data-subdivide-parcel={p.propId}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] px-3 py-2 text-[14px]"
                  >
                    <span className="min-w-0 truncate text-[var(--paper)]">
                      {p.situsAddress || p.propId}
                      {p.legalAcreage != null
                        ? ` · ${formatSubdivideAcres(p.legalAcreage)} ac CAD`
                        : ""}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${p.propId}`}
                      onClick={() => onRemoveParcel(p.key)}
                      className="shrink-0 rounded-md p-1.5 text-[var(--paper)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-[14px] text-[var(--muted)]">
              No parcels yet — use Select parcels on the map.
            </p>
          )}

          <details
            data-subdivide-details
            className="rounded-lg border border-[color-mix(in_srgb,var(--paper)_14%,transparent)] px-3 py-2"
          >
            <summary className="cursor-pointer font-mono text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
              Details · flags & site context
            </summary>
            <div className="mt-2 space-y-2 text-[13px] leading-snug text-[color-mix(in_srgb,var(--paper)_82%,transparent)]">
              <div data-subdivide-pin-flags className="space-y-1">
                {parcels.length === 0 ? (
                  <p>Tap a parcel to sample pin flags.</p>
                ) : (
                  <ul className="space-y-1">
                    {showFlood ? (
                      <li data-subdivide-flood-flag>
                        <span className="font-medium text-[var(--paper)]">
                          {flood!.headline}
                        </span>{" "}
                        {honestyChip("Observed")}
                        <span className="mt-0.5 block text-[12px] text-[var(--muted)]">
                          Pin / near-pin map evidence — not ∩ acres. Flood acreage Unresolved.
                        </span>
                      </li>
                    ) : (
                      <li data-subdivide-flood-flag="none">
                        Flood map not shown at pin {honestyChip("Unknown")}
                      </li>
                    )}
                    {showWetlands ? (
                      <li data-subdivide-wetland-flag>
                        <span className="font-medium text-[var(--paper)]">
                          {wetlands!.headline}
                        </span>{" "}
                        {honestyChip("Observed")}
                        <span className="mt-0.5 block text-[12px] text-[var(--muted)]">
                          NWI inventory near pin — Wetland acreage Unresolved.
                        </span>
                      </li>
                    ) : (
                      <li data-subdivide-wetland-flag="none">
                        Wetlands inventory not shown at pin{" "}
                        {honestyChip("Unknown")}
                      </li>
                    )}
                  </ul>
                )}
              </div>
              {siteContext ? (
                <div data-subdivide-site-context className="space-y-1">
                  {siteContext.loading ? (
                    <p>Loading soils · Atlas 14 · NLCD · 3DEP · TxDOT…</p>
                  ) : (
                    <>
                      <p data-subdivide-soils>
                        Soils hydrologic group:{" "}
                        <strong>{siteContext.soilsHydgrp ?? "—"}</strong>{" "}
                        {honestyChip(siteContext.soilsHonestyTag ?? "Unknown")}
                      </p>
                      <p data-subdivide-atlas14>
                        Atlas 14 · 24-hr 10-yr:{" "}
                        <strong>
                          {siteContext.atlas24h10yrIn
                            ? `${siteContext.atlas24h10yrIn} in`
                            : "—"}
                        </strong>{" "}
                        {honestyChip(siteContext.atlasHonestyTag ?? "Unknown")}
                      </p>
                      <p data-subdivide-nlcd>
                        NLCD: <strong>{siteContext.nlcdLabel ?? "—"}</strong>
                        {siteContext.nlcdImpervious != null
                          ? ` · ~${siteContext.nlcdImpervious}% impervious`
                          : ""}{" "}
                        {honestyChip(siteContext.nlcdHonestyTag ?? "Unknown")}
                      </p>
                      <p data-subdivide-terrain>
                        3DEP mean slope{" "}
                        <strong>
                          {siteContext.terrainMeanSlopePct != null
                            ? `${siteContext.terrainMeanSlopePct.toFixed(1)}%`
                            : "—"}
                        </strong>
                        {siteContext.terrainReliefFt != null
                          ? ` · relief ~${Math.round(siteContext.terrainReliefFt)} ft`
                          : ""}
                      </p>
                      <p data-subdivide-mapped-roads>
                        Mapped corridor frontage:{" "}
                        <strong>
                          {siteContext.mappedRoadFrontageFt != null
                            ? `${Math.round(siteContext.mappedRoadFrontageFt).toLocaleString()} ft`
                            : "—"}
                        </strong>
                      </p>
                    </>
                  )}
                </div>
              ) : null}
            </div>
          </details>
        </div>
      ) : null}

      {section === "layout" ? (
        <div data-subdivide-section-panel="layout" className="space-y-4">
          <div data-subdivide-dev-goal className="space-y-2">
            <div className="text-[15px] font-semibold text-[var(--paper)]">
              Development use
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["residential", "Residential"],
                  ["commercial", "Commercial"],
                  ["mixed", "Mixed use"],
                ] as const
              ).map(([id, label]) => (
                <SelectChip
                  key={id}
                  data-subdivide-goal={id}
                  active={goal === id}
                  onClick={() => onGoalChange(id)}
                >
                  {label}
                </SelectChip>
              ))}
            </div>
          </div>

          <div data-subdivide-lot-goals className="space-y-4">
            <LotSizeControl
              label="Minimum lot size"
              hint="Floor size"
              acres={lotGoals.minAcres}
              mode={lotGoals.minMode}
              customRaw={minCustom}
              onPreset={(n) => {
                setMinCustom("");
                onLotGoalsChange({
                  ...lotGoals,
                  minAcres: n,
                  minMode: "preset",
                });
              }}
              onCustomRaw={(raw) => {
                setMinCustom(raw);
                const n = parseCustomAcres(raw);
                if (n != null) {
                  onLotGoalsChange({
                    ...lotGoals,
                    minAcres: n,
                    minMode: "custom",
                  });
                }
              }}
              onBlurCustom={() => {
                const n = parseCustomAcres(minCustom);
                if (n == null) {
                  setMinCustom(
                    lotGoals.minMode === "custom"
                      ? String(lotGoals.minAcres)
                      : "",
                  );
                  return;
                }
                onLotGoalsChange({
                  ...lotGoals,
                  minAcres: n,
                  minMode: "custom",
                });
              }}
            />
            <LotSizeControl
              label="Target lot size"
              hint="Sketch cell size"
              acres={lotGoals.targetAcres}
              mode={lotGoals.targetMode}
              customRaw={targetCustom}
              onPreset={(n) => {
                setTargetCustom("");
                onLotGoalsChange({
                  ...lotGoals,
                  targetAcres: n,
                  targetMode: "preset",
                });
              }}
              onCustomRaw={(raw) => {
                setTargetCustom(raw);
                const n = parseCustomAcres(raw);
                if (n != null) {
                  onLotGoalsChange({
                    ...lotGoals,
                    targetAcres: n,
                    targetMode: "custom",
                  });
                }
              }}
              onBlurCustom={() => {
                const n = parseCustomAcres(targetCustom);
                if (n == null) {
                  setTargetCustom(
                    lotGoals.targetMode === "custom"
                      ? String(lotGoals.targetAcres)
                      : "",
                  );
                  return;
                }
                onLotGoalsChange({
                  ...lotGoals,
                  targetAcres: n,
                  targetMode: "custom",
                });
              }}
            />
          </div>

          {goal === "mixed" || goal === "commercial" ? (
            <div data-subdivide-commercial-alloc className="space-y-2">
              <div className="text-[15px] font-semibold text-[var(--paper)]">
                Commercial allocation
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ["acres", "By acres"],
                    ["percent", "By %"],
                    ["frontage", "Frontage segment"],
                  ] as const
                ).map(([id, label]) => (
                  <SelectChip
                    key={id}
                    data-subdivide-commercial-mode={id}
                    active={commercial.mode === id}
                    onClick={() =>
                      onCommercialChange({ ...commercial, mode: id })
                    }
                  >
                    {label}
                  </SelectChip>
                ))}
              </div>
              {commercial.mode === "acres" ? (
                <label className="flex min-h-11 items-center gap-3 rounded-lg bg-[color-mix(in_srgb,var(--paper)_8%,transparent)] px-3 text-[15px]">
                  <span className="text-[var(--paper)]">Commercial area</span>
                  <input
                    data-subdivide-commercial-acres
                    type="text"
                    inputMode="decimal"
                    value={commercialAcresRaw}
                    onChange={(e) => {
                      setCommercialAcresRaw(e.target.value);
                      const n = parseCustomAcres(e.target.value);
                      if (n != null) {
                        onCommercialChange({ ...commercial, acres: n });
                      }
                    }}
                    className="w-24 border-0 bg-transparent text-[15px] font-semibold tabular-nums text-[var(--paper)] outline-none"
                  />
                  <span className="text-[var(--muted)]">acres</span>
                </label>
              ) : null}
              {commercial.mode === "percent" ? (
                <label className="flex min-h-11 items-center gap-3 rounded-lg bg-[color-mix(in_srgb,var(--paper)_8%,transparent)] px-3 text-[15px]">
                  <span className="text-[var(--paper)]">Commercial share</span>
                  <input
                    data-subdivide-commercial-percent
                    type="text"
                    inputMode="decimal"
                    value={commercialPctRaw}
                    onChange={(e) => {
                      setCommercialPctRaw(e.target.value);
                      const n = Number(e.target.value);
                      if (Number.isFinite(n) && n >= 0 && n <= 100) {
                        onCommercialChange({ ...commercial, percent: n });
                      }
                    }}
                    className="w-20 border-0 bg-transparent text-[15px] font-semibold tabular-nums text-[var(--paper)] outline-none"
                  />
                  <span className="text-[var(--muted)]">%</span>
                </label>
              ) : null}
              {commercial.mode === "frontage" ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-subdivide-frontage-pick
                    onClick={() => startMapAction("frontage")}
                    className="min-h-11 w-full rounded-xl bg-gold px-4 text-[15px] font-bold text-navy"
                  >
                    {commercial.frontage
                      ? "Frontage set · Choose frontage again"
                      : "Choose frontage"}
                  </button>
                  <p className="text-[12px] leading-snug text-[var(--muted)]">
                    Mapped frontage ≠ legal access. Entrance remains proposed
                    until verified.
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}

          {goal === "residential" ||
          (goal !== "residential" && commercial.mode !== "frontage") ? (
            <div data-subdivide-entrance-pick className="space-y-2">
              <div className="text-[15px] font-semibold text-[var(--paper)]">
                Proposed entrance
              </div>
              <button
                type="button"
                data-subdivide-entrance-pick
                onClick={() => startMapAction("frontage")}
                className="min-h-11 w-full rounded-xl bg-[color-mix(in_srgb,var(--paper)_12%,transparent)] px-4 text-[15px] font-bold text-[var(--paper)]"
              >
                {commercial.frontage
                  ? "Entrance set · Choose again"
                  : "Set entrance on map"}
              </button>
              <p className="text-[12px] leading-snug text-[var(--muted)]">
                Tap two boundary points. Changing the entrance regenerates the
                road layout. Mapped highway frontage ≠ legal access.
              </p>
            </div>
          ) : null}

          <div
            data-subdivide-generate-block
            className="sticky bottom-0 space-y-2 border-t border-[color-mix(in_srgb,var(--paper)_12%,transparent)] bg-[color-mix(in_srgb,var(--env-1)_92%,transparent)] pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
          >
            {conceptStale && conceptBundle ? (
              <div
                data-subdivide-needs-update
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-500/20 px-3 py-2 text-[14px] text-[var(--paper)]"
              >
                <span>Needs updating</span>
                <button
                  type="button"
                  data-subdivide-update-layout
                  onClick={onGenerate}
                  className="min-h-9 rounded-lg bg-gold px-3 font-bold text-navy"
                >
                  Update layout
                </button>
              </div>
            ) : null}
            <button
              type="button"
              data-subdivide-generate
              disabled={!canGenerate}
              onClick={() => {
                onGenerate();
                setSection("results");
              }}
              className={cn(
                "min-h-12 w-full rounded-xl px-4 text-[15px] font-extrabold uppercase tracking-wide",
                canGenerate
                  ? "bg-gold text-navy"
                  : "bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] text-[var(--muted)]",
              )}
            >
              {conceptBundle ? "Regenerate concepts" : "Generate concepts"}
            </button>
            {!canGenerate ? (
              <p className="text-[12px] leading-snug text-[var(--muted)]">
                Needs a selection with Combined calculated acres (no Unresolved
                overlap).
              </p>
            ) : null}
            {conceptError ? (
              <p
                data-subdivide-concept-error
                className="rounded-lg bg-amber-500/20 px-3 py-2 text-[14px] text-[var(--paper)]"
              >
                {conceptError}
              </p>
            ) : null}
          </div>
        </div>
      ) : null}

      {section === "options" ? (
        <div data-subdivide-section-panel="options" className="space-y-3">
          <div data-subdivide-priorities className="space-y-2">
            <div className="text-[15px] font-semibold text-[var(--paper)]">
              Priorities
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["moreLots", "More lots"],
                  ["lessRoad", "Less road"],
                  ["followTerrain", "Follow terrain"],
                  ["moreGreen", "More green"],
                ] as const
              ).map(([id, label]) => (
                <SelectChip
                  key={id}
                  data-subdivide-priority={id}
                  active={priorities[id]}
                  onClick={() =>
                    onPrioritiesChange({
                      ...priorities,
                      [id]: !priorities[id],
                    })
                  }
                >
                  {label}
                </SelectChip>
              ))}
            </div>
            <p className="text-[12px] leading-snug text-[var(--muted)]">
              Analysis order: terrain → frontage/entrance → roads → potential
              drainage → lots. Follow terrain strengthens contour-aligned roads
              away from the downhill drainage cluster (3DEP). Visual Relief
              exaggeration never enters math.
            </p>
          </div>

          {conceptBundle ? (
            <>
              <div data-subdivide-presentation className="space-y-2">
                <div className="text-[15px] font-semibold text-[var(--paper)]">
                  Map presentation
                </div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ["satellite", "Satellite"],
                      ["concept", "Concept"],
                    ] as const
                  ).map(([id, label]) => (
                    <SelectChip
                      key={id}
                      data-subdivide-presentation={id}
                      active={presentation === id}
                      onClick={() => onPresentationChange(id)}
                    >
                      {label}
                    </SelectChip>
                  ))}
                </div>
                <p className="text-[12px] leading-snug text-[var(--muted)]">
                  Concept mutes the basemap so the layout reads as a plan.
                  Satellite keeps imagery under the overlays.
                </p>
              </div>
              <label
                data-subdivide-opacity
                className="flex items-center gap-3 text-[15px] text-[var(--paper)]"
              >
                <span className="font-mono text-[11px] font-bold uppercase text-gold">
                  Opacity
                </span>
                <input
                  type="range"
                  min={20}
                  max={90}
                  value={Math.round(overlayOpacity * 100)}
                  onChange={(e) =>
                    onOverlayOpacityChange(Number(e.target.value) / 100)
                  }
                  className="flex-1"
                />
                <span className="font-mono tabular-nums">
                  {Math.round(overlayOpacity * 100)}%
                </span>
              </label>
            </>
          ) : null}
        </div>
      ) : null}

      {section === "results" ? (
        <div data-subdivide-section-panel="results" className="space-y-3">
          {conceptStale && conceptBundle ? (
            <div
              data-subdivide-needs-update
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-amber-500/20 px-3 py-2 text-[14px]"
            >
              <span>Needs updating</span>
              <button
                type="button"
                data-subdivide-update-layout
                onClick={onGenerate}
                className="min-h-9 rounded-lg bg-gold px-3 font-bold text-navy"
              >
                Update layout
              </button>
            </div>
          ) : null}

          {conceptBundle && activeAlt ? (
            <div data-subdivide-concept className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span
                  data-subdivide-concept-label
                  className="text-[14px] font-medium leading-snug text-[var(--paper)]"
                >
                  {SUBDIVIDE_CONCEPT_LABEL}
                </span>
                <button
                  type="button"
                  data-subdivide-clear-concept
                  onClick={onClearConcept}
                  className="min-h-9 rounded-lg px-3 text-[13px] font-semibold text-gold"
                >
                  Clear
                </button>
              </div>

              <div data-subdivide-alt-tabs className="flex flex-wrap gap-2">
                {conceptBundle.alternatives.map((a) => (
                  <SelectChip
                    key={a.id}
                    data-subdivide-alt={a.id}
                    active={activeAlt.id === a.id}
                    onClick={() => onActiveAltChange(a.id)}
                  >
                    {a.title}
                  </SelectChip>
                ))}
              </div>

              <div
                data-subdivide-legend
                className="flex flex-wrap gap-3 rounded-lg bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] px-3 py-2 text-[12px] text-[var(--paper)]"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#3d6e4a]" /> R lots
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#c4893c]" /> C lots
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#6fad52]" /> Green
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#4a7fa0]" /> Potential
                  drainage
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-[#e8e4da] ring-1 ring-[#4a453c]/60" />{" "}
                  Roads
                </span>
              </div>

              <ResultsBlock
                alt={activeAlt}
                highlightId={highlightId}
                onHighlightChange={onHighlightChange}
              />

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  data-subdivide-edit-layout
                  onClick={() => startMapAction("edit")}
                  className="min-h-11 rounded-xl bg-[color-mix(in_srgb,var(--paper)_12%,transparent)] px-3 text-[14px] font-bold text-[var(--paper)]"
                >
                  Adjust layout
                </button>
                <button
                  type="button"
                  data-subdivide-save-concept
                  onClick={() => onSaveConcept?.()}
                  className="min-h-11 rounded-xl bg-gold px-3 text-[14px] font-bold text-navy"
                >
                  Save concept
                </button>
              </div>
              {onLoadSavedConcept ? (
                <button
                  type="button"
                  data-subdivide-load-concept
                  onClick={() => onLoadSavedConcept()}
                  className="min-h-10 w-full rounded-lg px-3 text-[13px] font-semibold text-gold"
                >
                  Reopen saved concept
                </button>
              ) : null}

              <div data-subdivide-explanation className="space-y-1.5">
                <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-gold">
                  Why this layout
                </div>
                <ul className="space-y-1.5 text-[14px] leading-snug text-[color-mix(in_srgb,var(--paper)_88%,transparent)]">
                  {activeAlt.explanation.slice(0, 4).map((line, i) => (
                    <li
                      key={i}
                      className="rounded-lg bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] px-3 py-2"
                    >
                      {line}
                    </li>
                  ))}
                </ul>
              </div>

              <details data-subdivide-gaps className="text-[14px]">
                <summary className="cursor-pointer font-mono text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">
                  Details
                </summary>
                <ul className="mt-1.5 space-y-1 text-[var(--muted)]">
                  <li className="font-mono text-[10px]">
                    Engine {SUBDIVIDE_CONCEPT_ENGINE}
                  </li>
                  {activeAlt.assumptions.map((line, i) => (
                    <li key={`a-${i}`}>Assumption — {line}</li>
                  ))}
                  {activeAlt.gaps.map((line, i) => (
                    <li key={`g-${i}`}>Gap — {line}</li>
                  ))}
                  {activeAlt.summary.runoffDepthIn != null ? (
                    <li>
                      Calculated — NRCS runoff depth{" "}
                      {activeAlt.summary.runoffDepthIn.toFixed(2)} in (
                      {activeAlt.summary.hydroEngine ?? "CN"})
                    </li>
                  ) : null}
                  {activeAlt.summary.terrainMeanSlopePct != null ? (
                    <li>
                      Calculated — 3DEP mean slope{" "}
                      {activeAlt.summary.terrainMeanSlopePct.toFixed(1)}% ·
                      relief{" "}
                      {activeAlt.summary.terrainReliefFt != null
                        ? `${Math.round(activeAlt.summary.terrainReliefFt)} ft`
                        : "—"}
                    </li>
                  ) : null}
                </ul>
              </details>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-[15px] text-[var(--muted)]">
                Generate a concept from Layout to see alternatives here.
              </p>
              <button
                type="button"
                onClick={() => setSection("layout")}
                className="min-h-11 w-full rounded-xl bg-gold px-4 text-[15px] font-bold text-navy"
              >
                Go to Layout
              </button>
            </div>
          )}

          <div className="sticky bottom-0 border-t border-[color-mix(in_srgb,var(--paper)_12%,transparent)] bg-[color-mix(in_srgb,var(--env-1)_92%,transparent)] pt-3 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              data-subdivide-generate
              disabled={!canGenerate}
              onClick={onGenerate}
              className={cn(
                "min-h-12 w-full rounded-xl px-4 text-[15px] font-extrabold uppercase tracking-wide",
                canGenerate
                  ? "bg-gold text-navy"
                  : "bg-[color-mix(in_srgb,var(--paper)_10%,transparent)] text-[var(--muted)]",
              )}
            >
              {conceptBundle ? "Update layout" : "Generate concepts"}
            </button>
          </div>
        </div>
      ) : null}

      <p
        data-subdivide-stage5-note
        className="text-[12px] leading-snug text-[var(--muted)]"
      >
        Development concept — estimated acreage. Illustrative layout only —
        not a plat, survey, or county approval. Mapped frontage ≠ legal
        access. Detention volume stays Unresolved.
      </p>
    </div>
  );
}

export {
  DEFAULT_SUBDIVIDE_LOT_GOALS,
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
};
