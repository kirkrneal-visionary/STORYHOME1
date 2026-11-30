"use client";

import { useState } from "react";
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

type ShiSubdivideDeskProps = {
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
  activeAltId: string | null;
  onActiveAltChange: (id: string) => void;
  presentation: SubdivideConceptPresentation;
  onPresentationChange: (p: SubdivideConceptPresentation) => void;
  overlayOpacity: number;
  onOverlayOpacityChange: (n: number) => void;
  highlightId: string | null;
  onHighlightChange: (id: string | null) => void;
  onGenerate: () => void;
  onClearConcept: () => void;
  flood: FloodFact | null;
  environment: EnvironmentDesk | null;
  siteContext: SubdivideSiteContext | null;
  onClear: () => void;
  onRemoveParcel: (key: string) => void;
  onExit: () => void;
};

function honestyChip(tag: string) {
  return (
    <span className="rounded bg-navy/10 px-1 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wide text-navy/80">
      {tag}
    </span>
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
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-mono text-[10px] font-extrabold uppercase tracking-wide text-navy">
          {label}
        </span>
        <span className="text-[10px] text-navy/55">{hint}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1">
        {SUBDIVIDE_LOT_PRESETS.map((n) => (
          <button
            key={n}
            type="button"
            data-subdivide-lot-preset={n}
            data-subdivide-lot-role={
              label.toLowerCase().includes("min") ? "min" : "target"
            }
            onClick={() => onPreset(n)}
            className={cn(
              "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
              mode === "preset" && acres === n && "story-map-tool-active",
            )}
          >
            {n} ac
          </button>
        ))}
        <label className="story-map-tool-muted inline-flex items-center gap-1 px-1.5 py-1">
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
            className="story-map-tool-input w-[4.5rem]"
          />
          <span className="text-[10px]">ac</span>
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
        "flex w-full items-start justify-between gap-2 rounded-md px-2 py-1 text-left text-[11px] leading-snug",
        rowActive(id) ? "bg-teal-50/90" : "bg-navy/[0.03] hover:bg-navy/[0.06]",
      )}
    >
      <span className="font-medium text-navy">{label}</span>
      <span className="shrink-0 text-right font-mono tabular-nums text-navy/80">
        {value}
        {honesty ? (
          <span className="mt-0.5 block text-[9px] font-bold uppercase text-navy/50">
            {honesty}
          </span>
        ) : null}
      </span>
    </button>
  );

  return (
    <div data-subdivide-results className="space-y-1">
      <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
        Results · {alt.title}
      </div>
      {row("parent", "Selected land", `${formatConceptAcres(s.parentAcres)} ac`, s.parentHonesty)}
      {row(
        "residential",
        `Residential · ${s.residentialLotCount} lots`,
        `${formatConceptAcres(s.residentialAcres)} ac`,
        "Calculated",
      )}
      {s.residentialLotCount > 0
        ? row(
            "residential-range",
            "Res min / avg / max",
            `${formatConceptAcres(s.residentialMinAcres)} / ${formatConceptAcres(s.residentialAvgAcres)} / ${formatConceptAcres(s.residentialMaxAcres)}`,
            "Calculated",
          )
        : null}
      {row(
        "commercial",
        `Commercial · ${s.commercialLotCount} lots`,
        `${formatConceptAcres(s.commercialAcres)} ac`,
        "Calculated",
      )}
      {s.commercialFrontageFt != null
        ? row(
            "frontage",
            "Mapped frontage",
            `${Math.round(s.commercialFrontageFt).toLocaleString()} ft`,
            "Observed",
          )
        : null}
      {row(
        "roads",
        "Proposed roads (ROW)",
        `${Math.round(s.roadLengthFt).toLocaleString()} ft · ${formatConceptAcres(s.roadRowAcres)} ac`,
        "Assumption",
      )}
      {row("green", "Green space", `${formatConceptAcres(s.greenAcres)} ac`, "Assumption")}
      {row(
        "drainage",
        "Drainage reservation",
        `${formatConceptAcres(s.drainageReserveAcres)} ac`,
        s.drainageHonesty,
      )}
      {s.runoffDepthIn != null
        ? row(
            "runoff",
            `Runoff depth (${s.hydroEngine ?? "NRCS CN"})`,
            `${s.runoffDepthIn.toFixed(2)} in`,
            "Calculated",
          )
        : null}
      {s.terrainMeanSlopePct != null
        ? row(
            "terrain",
            "3DEP mean slope / relief",
            `${s.terrainMeanSlopePct.toFixed(1)}% · ${s.terrainReliefFt != null ? `${Math.round(s.terrainReliefFt)} ft` : "—"}`,
            "Calculated",
          )
        : null}
      {s.mappedRoadFrontageFt != null
        ? row(
            "txdot",
            "Mapped corridor frontage",
            `${Math.round(s.mappedRoadFrontageFt).toLocaleString()} ft`,
            "Observed",
          )
        : null}
      {row(
        "unallocated",
        "Remaining / unallocated",
        `${formatConceptAcres(s.unallocatedAcres)} ac`,
        "Calculated",
      )}
      <p
        data-subdivide-drainage-status
        className="px-1 text-[10px] leading-snug text-navy/55"
      >
        {s.drainageStatus} Mapped frontage ≠ legal access. Pond volume never
        from acreage×slope alone.
      </p>
    </div>
  );
}

/**
 * Subdivide desk — Stage 3 selection + Stage 4 goals / concept overlay.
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
  activeAltId,
  onActiveAltChange,
  presentation,
  onPresentationChange,
  overlayOpacity,
  onOverlayOpacityChange,
  highlightId,
  onHighlightChange,
  onGenerate,
  onClearConcept,
  flood,
  environment,
  siteContext,
  onClear,
  onRemoveParcel,
  onExit,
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

  const wetlands = environment?.wetlands;
  const showFlood = Boolean(flood?.userReveal);
  const showWetlands = Boolean(wetlands?.userReveal);

  const banner = activeAlt
    ? SUBDIVIDE_CONCEPT_LABEL
    : SUBDIVIDE_SELECTION_LABEL;

  return (
    <aside
      data-subdivide-desk
      className="pointer-events-auto flex w-[min(100%,22rem)] flex-col gap-2.5 rounded-[var(--radius-md)] story-glass p-3 text-navy shadow-sm"
    >
      <header className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-mono text-[11px] font-extrabold uppercase tracking-wide">
            Subdivide
          </h2>
          <p
            data-subdivide-honesty-banner
            className="text-[11px] leading-snug text-navy/70"
          >
            {banner}
          </p>
        </div>
        <button
          type="button"
          data-subdivide-exit
          onClick={onExit}
          className="story-map-tool shrink-0"
          title="Exit Subdivide"
        >
          <X className="h-3.5 w-3.5" />
          <span className="sr-only">Exit</span>
        </button>
      </header>

      <div
        data-subdivide-summary
        className="grid grid-cols-2 gap-2 rounded-md bg-navy/[0.04] p-2"
      >
        <div>
          <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
            Selected
          </div>
          <div
            data-subdivide-count
            className="font-mono text-sm font-extrabold tabular-nums"
          >
            {parcels.length}
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-navy/55">
            CAD acres {honestyChip(cadTag)}
          </div>
          <div
            data-subdivide-cad-acres
            className="font-mono text-sm font-extrabold tabular-nums"
          >
            {formatSubdivideAcres(topology?.cadAcresSum ?? null)}
            {topology && topology.cadAcresMissing > 0 ? (
              <span className="ml-1 text-[10px] font-normal text-navy/50">
                ({topology.cadAcresMissing} missing)
              </span>
            ) : null}
          </div>
        </div>
        <div className="col-span-2">
          <div className="flex items-center gap-1 font-mono text-[9px] font-bold uppercase text-navy/55">
            Combined calculated acres {honestyChip(calcTag)}
          </div>
          <div
            data-subdivide-calc-acres
            className="font-mono text-sm font-extrabold tabular-nums"
          >
            {topologyLoading
              ? "…"
              : formatSubdivideAcres(topology?.combinedCalculatedAcres ?? null)}
          </div>
          {topology?.honesty.calculatedAcres === "Unresolved" ? (
            <p className="mt-0.5 text-[10px] leading-snug text-navy/60">
              Exact union acres Unresolved until PostGIS topology.
            </p>
          ) : null}
        </div>
      </div>

      {topologyError ? (
        <p
          data-subdivide-topo-error
          className="rounded-md bg-red-50/95 px-2 py-1 text-[11px] text-red-800"
        >
          {topologyError}
        </p>
      ) : null}

      <div data-subdivide-flags className="space-y-1">
        <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
          Assemblage
        </div>
        <ul className="space-y-1">
          {flags.map((f) => (
            <li
              key={f.id}
              data-subdivide-flag={f.id}
              data-subdivide-flag-tone={f.tone}
              className={cn(
                "rounded-md px-2 py-1 text-[11px] leading-snug",
                f.tone === "ok" && "bg-teal-50/80 text-navy",
                f.tone === "warn" && "bg-amber-50/90 text-navy",
                f.tone === "info" && "bg-navy/[0.04] text-navy/80",
                f.tone === "unknown" && "bg-navy/[0.04] text-navy/70",
              )}
            >
              <span className="font-medium">{f.label}</span>{" "}
              {honestyChip(f.honesty)}
              {f.detail ? (
                <span className="mt-0.5 block text-[10px] text-navy/55">
                  {f.detail}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      <div
        data-subdivide-dev-goal
        className="space-y-1.5 border-t border-navy/10 pt-2"
      >
        <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
          Development goal
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["residential", "Residential"],
              ["commercial", "Commercial"],
              ["mixed", "Residential + Commercial"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-subdivide-goal={id}
              onClick={() => onGoalChange(id)}
              className={cn(
                "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
                goal === id && "story-map-tool-active",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {goal === "mixed" || goal === "commercial" ? (
        <div
          data-subdivide-commercial-alloc
          className="space-y-1.5 border-t border-navy/10 pt-2"
        >
          <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
            Commercial allocation
          </div>
          <div className="flex flex-wrap gap-1">
            {(
              [
                ["acres", "By acres"],
                ["percent", "By %"],
                ["frontage", "Frontage segment"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-subdivide-commercial-mode={id}
                onClick={() =>
                  onCommercialChange({ ...commercial, mode: id })
                }
                className={cn(
                  "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
                  commercial.mode === id && "story-map-tool-active",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {commercial.mode === "acres" ? (
            <label className="flex items-center gap-2 text-[11px]">
              <span className="text-navy/70">Acres</span>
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
                className="story-map-tool-input w-20"
              />
            </label>
          ) : null}
          {commercial.mode === "percent" ? (
            <label className="flex items-center gap-2 text-[11px]">
              <span className="text-navy/70">Percent</span>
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
                className="story-map-tool-input w-16"
              />
              <span className="text-navy/55">%</span>
            </label>
          ) : null}
          {commercial.mode === "frontage" ? (
            <div className="space-y-1">
              <button
                type="button"
                data-subdivide-frontage-pick
                onClick={() => onFrontagePickToggle(!frontagePickActive)}
                className={cn(
                  "story-map-tool w-full px-2 py-1 font-mono text-[10px] font-bold",
                  frontagePickActive && "story-map-tool-active",
                )}
              >
                {frontagePickActive
                  ? "Tap two boundary points…"
                  : commercial.frontage
                    ? "Frontage set · retap to change"
                    : "Pick frontage on map"}
              </button>
              <p className="text-[10px] leading-snug text-navy/55">
                Mapped frontage ≠ legal access. Entrance remains proposed until
                verified.
              </p>
            </div>
          ) : null}
        </div>
      ) : null}

      <div data-subdivide-lot-goals className="space-y-2.5 border-t border-navy/10 pt-2">
        <LotSizeControl
          label="Minimum lot"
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
                lotGoals.minMode === "custom" ? String(lotGoals.minAcres) : "",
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
          label="Target lot"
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

      <details
        data-subdivide-priorities
        className="border-t border-navy/10 pt-2"
      >
        <summary className="cursor-pointer font-mono text-[9px] font-bold uppercase tracking-wide text-navy/70">
          Priorities
        </summary>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {(
            [
              ["moreLots", "More lots"],
              ["lessRoad", "Less road"],
              ["followTerrain", "Follow terrain"],
              ["moreGreen", "More green"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              data-subdivide-priority={id}
              onClick={() =>
                onPrioritiesChange({
                  ...priorities,
                  [id]: !priorities[id],
                })
              }
              className={cn(
                "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
                priorities[id] && "story-map-tool-active",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="mt-1 text-[10px] leading-snug text-navy/55">
          Follow terrain biases drainage using 3DEP aspect when available
          (otherwise southern-bbox proxy). Visual exaggeration never enters
          math.
        </p>
      </details>

      <div
        data-subdivide-generate-block
        className="space-y-1.5 border-t border-navy/10 pt-2"
      >
        <button
          type="button"
          data-subdivide-generate
          disabled={!canGenerate}
          onClick={onGenerate}
          className={cn(
            "story-map-tool w-full px-2 py-1.5 font-mono text-[11px] font-extrabold uppercase tracking-wide",
            canGenerate && "story-map-tool-active",
          )}
        >
          Generate concepts
        </button>
        {!canGenerate ? (
          <p className="text-[10px] leading-snug text-navy/55">
            Needs a selection with Combined calculated acres (no Unresolved
            overlap).
          </p>
        ) : null}
        {conceptError ? (
          <p
            data-subdivide-concept-error
            className="rounded-md bg-amber-50/95 px-2 py-1 text-[11px] text-navy"
          >
            {conceptError}
          </p>
        ) : null}
      </div>

      {conceptBundle && activeAlt ? (
        <div
          data-subdivide-concept
          className="space-y-2 border-t border-navy/10 pt-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span
              data-subdivide-concept-label
              className="text-[11px] font-medium leading-snug text-navy"
            >
              {SUBDIVIDE_CONCEPT_LABEL}
            </span>
            <button
              type="button"
              data-subdivide-clear-concept
              onClick={onClearConcept}
              className="story-map-tool px-2 py-0.5 text-[10px]"
            >
              Clear
            </button>
          </div>
          <p className="font-mono text-[9px] text-navy/50">
            Engine {SUBDIVIDE_CONCEPT_ENGINE}
          </p>

          <div data-subdivide-alt-tabs className="flex flex-wrap gap-1">
            {conceptBundle.alternatives.map((a) => (
              <button
                key={a.id}
                type="button"
                data-subdivide-alt={a.id}
                onClick={() => onActiveAltChange(a.id)}
                className={cn(
                  "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
                  activeAlt.id === a.id && "story-map-tool-active",
                )}
              >
                {a.title}
              </button>
            ))}
          </div>

          <div data-subdivide-presentation className="flex flex-wrap gap-1">
            {(
              [
                ["overview", "Overview"],
                ["lots", "Lots"],
                ["constraints", "Constraints"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                data-subdivide-presentation={id}
                onClick={() => onPresentationChange(id)}
                className={cn(
                  "story-map-tool px-2 py-1 font-mono text-[10px] font-bold",
                  presentation === id && "story-map-tool-active",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <label
            data-subdivide-opacity
            className="flex items-center gap-2 text-[11px] text-navy/70"
          >
            <span className="font-mono text-[9px] font-bold uppercase">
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

          <div
            data-subdivide-legend
            className="flex flex-wrap gap-2 rounded-md bg-navy/[0.04] px-2 py-1.5 text-[10px]"
          >
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#3d7a5c]" /> R lots
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#b07a3a]" /> C lots
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#6b8f4e]" /> Green
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#5a7a9a]" /> Drainage
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm bg-[#6b6b6b]" /> Roads
            </span>
          </div>

          <ResultsBlock
            alt={activeAlt}
            highlightId={highlightId}
            onHighlightChange={onHighlightChange}
          />

          <div data-subdivide-explanation className="space-y-1">
            <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
              Explanation
            </div>
            <ul className="space-y-1 text-[11px] leading-snug text-navy/80">
              {activeAlt.explanation.map((line, i) => (
                <li key={i} className="rounded-md bg-navy/[0.03] px-2 py-1">
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <details data-subdivide-gaps className="text-[11px]">
            <summary className="cursor-pointer font-mono text-[9px] font-bold uppercase text-navy/70">
              Gaps & assumptions
            </summary>
            <ul className="mt-1 space-y-1 text-navy/65">
              {activeAlt.assumptions.map((line, i) => (
                <li key={`a-${i}`}>Assumption — {line}</li>
              ))}
              {activeAlt.gaps.map((line, i) => (
                <li key={`g-${i}`}>Gap — {line}</li>
              ))}
            </ul>
          </details>
        </div>
      ) : null}

      <div data-subdivide-pin-flags className="space-y-1 border-t border-navy/10 pt-2">
        <div className="font-mono text-[9px] font-bold uppercase text-navy/55">
          Pin flags · flood / wetlands
        </div>
        {parcels.length === 0 ? (
          <p className="text-[11px] text-navy/55">Tap a parcel to sample pin.</p>
        ) : (
          <ul className="space-y-1 text-[11px] leading-snug">
            {showFlood ? (
              <li data-subdivide-flood-flag>
                <span className="font-medium">{flood!.headline}</span>{" "}
                {honestyChip("Observed")}
                <span className="mt-0.5 block text-[10px] text-navy/55">
                  Pin / near-pin map evidence — not ∩ acres, insurance, or
                  survey. Flood acreage Unresolved.
                </span>
              </li>
            ) : (
              <li data-subdivide-flood-flag="none" className="text-navy/60">
                Flood map not shown at pin {honestyChip("Unknown")}
              </li>
            )}
            {showWetlands ? (
              <li data-subdivide-wetland-flag>
                <span className="font-medium">{wetlands!.headline}</span>{" "}
                {honestyChip("Observed")}
                <span className="mt-0.5 block text-[10px] text-navy/55">
                  NWI inventory near pin — not a delineation or ∩ acres on
                  tract. Wetland acreage Unresolved.
                </span>
              </li>
            ) : (
              <li data-subdivide-wetland-flag="none" className="text-navy/60">
                Wetlands inventory not shown at pin {honestyChip("Unknown")}
              </li>
            )}
          </ul>
        )}
      </div>

      {siteContext ? (
        <details
          data-subdivide-site-context
          className="border-t border-navy/10 pt-2"
        >
          <summary className="cursor-pointer font-mono text-[9px] font-bold uppercase tracking-wide text-navy/70">
            Site context · soils · storm · cover · terrain · roads
          </summary>
          <div className="mt-1.5 space-y-1 text-[11px] leading-snug text-navy/80">
            {siteContext.loading ? (
              <p>Loading soils · Atlas 14 · NLCD · 3DEP · TxDOT…</p>
            ) : (
              <>
                <p data-subdivide-soils>
                  Soils hydrologic group:{" "}
                  <strong>{siteContext.soilsHydgrp ?? "—"}</strong>{" "}
                  {honestyChip(siteContext.soilsHonestyTag ?? "Unknown")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.soilsHonesty ??
                      "Planning soils — CN input, not septic approval."}
                  </span>
                </p>
                <p data-subdivide-atlas14>
                  Atlas 14 · 24-hr 10-yr depth:{" "}
                  <strong>
                    {siteContext.atlas24h10yrIn
                      ? `${siteContext.atlas24h10yrIn} in`
                      : "—"}
                  </strong>{" "}
                  {honestyChip(siteContext.atlasHonestyTag ?? "Unknown")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.atlasHonesty ??
                      "Design-storm depth — not pond volume."}
                  </span>
                </p>
                <p data-subdivide-nlcd>
                  NLCD: <strong>{siteContext.nlcdLabel ?? "—"}</strong>
                  {siteContext.nlcdImpervious != null
                    ? ` · ~${siteContext.nlcdImpervious}% impervious`
                    : ""}{" "}
                  {honestyChip(siteContext.nlcdHonestyTag ?? "Unknown")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.nlcdHonesty ??
                      "30 m land cover — not proposed impervious."}
                  </span>
                </p>
                <p data-subdivide-terrain>
                  3DEP bare-earth: mean slope{" "}
                  <strong>
                    {siteContext.terrainMeanSlopePct != null
                      ? `${siteContext.terrainMeanSlopePct.toFixed(1)}%`
                      : "—"}
                  </strong>
                  {siteContext.terrainReliefFt != null
                    ? ` · relief ~${Math.round(siteContext.terrainReliefFt)} ft`
                    : ""}
                  {siteContext.terrainAspect
                    ? ` · aspect ${siteContext.terrainAspect}`
                    : ""}{" "}
                  {honestyChip("Calculated")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.terrainHonesty ??
                      "Mapped elevation — not a survey. Visual exaggeration never in math."}
                  </span>
                </p>
                <p data-subdivide-mapped-roads>
                  Mapped corridor frontage:{" "}
                  <strong>
                    {siteContext.mappedRoadFrontageFt != null
                      ? `${Math.round(siteContext.mappedRoadFrontageFt).toLocaleString()} ft`
                      : "—"}
                  </strong>
                  {siteContext.mappedRoadRoutes
                    ? ` · ${siteContext.mappedRoadRoutes}`
                    : ""}{" "}
                  {honestyChip(siteContext.mappedRoadHonesty ?? "Unknown")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    Observed mapped roads / AADT — not legal access or driveway
                    permit.
                  </span>
                </p>
              </>
            )}
          </div>
        </details>
      ) : null}

      {parcels.length > 0 ? (
        <div data-subdivide-parcel-list className="border-t border-navy/10 pt-2">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-mono text-[9px] font-bold uppercase text-navy/55">
              Parcels
            </span>
            <button
              type="button"
              data-subdivide-clear
              onClick={onClear}
              className="story-map-tool px-2 py-0.5 text-[10px]"
            >
              Clear
            </button>
          </div>
          <ul className="max-h-28 space-y-1 overflow-y-auto">
            {parcels.map((p) => (
              <li
                key={p.key}
                data-subdivide-parcel={p.propId}
                className="flex items-center justify-between gap-2 rounded-md bg-navy/[0.03] px-2 py-1 text-[11px]"
              >
                <span className="min-w-0 truncate">
                  {p.situsAddress || p.propId}
                  {p.legalAcreage != null
                    ? ` · ${formatSubdivideAcres(p.legalAcreage)} ac CAD`
                    : ""}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${p.propId}`}
                  onClick={() => onRemoveParcel(p.key)}
                  className="story-map-tool shrink-0 px-1 py-0.5"
                >
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p
        data-subdivide-stage5-note
        className="border-t border-navy/10 pt-2 text-[10px] leading-snug text-navy/50"
      >
        Development concept — estimated acreage. NRCS CN runoff depth when
        soils+cover+Atlas 14 load; detention volume stays Unresolved. No acreage×slope
        pond sizing, no invented footprints, no county approval claims.
      </p>
    </aside>
  );
}

export {
  DEFAULT_SUBDIVIDE_LOT_GOALS,
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
};
