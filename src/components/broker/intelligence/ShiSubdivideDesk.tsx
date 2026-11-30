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
import { cn } from "@/lib/utils";

export type SubdivideSiteContext = {
  soilsHydgrp: string | null;
  soilsHonesty: string | null;
  atlas24h10yrIn: string | null;
  atlasHonesty: string | null;
  nlcdLabel: string | null;
  nlcdImpervious: number | null;
  nlcdHonesty: string | null;
  loading: boolean;
};

type ShiSubdivideDeskProps = {
  parcels: SubdivideSelectedParcel[];
  topology: SubdivideTopologyResult | null;
  topologyLoading: boolean;
  topologyError: string | null;
  lotGoals: SubdivideLotGoals;
  onLotGoalsChange: (next: SubdivideLotGoals) => void;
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
            data-subdivide-lot-role={label.toLowerCase().includes("min") ? "min" : "target"}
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

/**
 * Compact Subdivide desk — Stage 3 selection / acreage / presets only.
 * No Generate layouts, no drainage sizing, no invented footprints.
 */
export function ShiSubdivideDesk({
  parcels,
  topology,
  topologyLoading,
  topologyError,
  lotGoals,
  onLotGoalsChange,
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

  const [minCustom, setMinCustom] = useState(
    lotGoals.minMode === "custom" ? String(lotGoals.minAcres) : "",
  );
  const [targetCustom, setTargetCustom] = useState(
    lotGoals.targetMode === "custom" ? String(lotGoals.targetAcres) : "",
  );

  const wetlands = environment?.wetlands;
  const showFlood = Boolean(flood?.userReveal);
  const showWetlands = Boolean(wetlands?.userReveal);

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
            {SUBDIVIDE_SELECTION_LABEL}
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

      <div data-subdivide-lot-goals className="space-y-2.5 border-t border-navy/10 pt-2">
        <LotSizeControl
          label="Minimum lot"
          hint="Floor size — not yield"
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
          hint="Goal size — not Generate"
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
        <p className="text-[10px] leading-snug text-navy/55">
          Lot sizes are planning inputs only. Layout Generate is not available
          yet — no estimated lot yield from these presets.
        </p>
      </div>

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
                Flood map not shown at pin{" "}
                {honestyChip("Unknown")}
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
                Wetlands inventory not shown at pin{" "}
                {honestyChip("Unknown")}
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
            Site context at pin (Observed)
          </summary>
          <div className="mt-1.5 space-y-1 text-[11px] leading-snug text-navy/80">
            {siteContext.loading ? (
              <p>Loading soils · Atlas 14 · NLCD…</p>
            ) : (
              <>
                <p data-subdivide-soils>
                  Soils hydrologic group:{" "}
                  <strong>{siteContext.soilsHydgrp ?? "—"}</strong>{" "}
                  {honestyChip("Observed")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.soilsHonesty ??
                      "Planning soils — not drainage sizing."}
                  </span>
                </p>
                <p data-subdivide-atlas14>
                  Atlas 14 · 24-hr 10-yr depth:{" "}
                  <strong>
                    {siteContext.atlas24h10yrIn
                      ? `${siteContext.atlas24h10yrIn} in`
                      : "—"}
                  </strong>{" "}
                  {honestyChip("Observed")}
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
                  {honestyChip("Observed")}
                  <span className="mt-0.5 block text-[10px] text-navy/55">
                    {siteContext.nlcdHonesty ??
                      "30 m land cover — not proposed impervious."}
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

      {/* Generate intentionally absent — Stage 3 selection only */}
      <p
        data-subdivide-no-generate
        className="border-t border-navy/10 pt-2 text-[10px] leading-snug text-navy/50"
      >
        No layout Generate · no drainage sizing · no invented footprints in
        this stage.
      </p>
    </aside>
  );
}

export { DEFAULT_SUBDIVIDE_LOT_GOALS };
