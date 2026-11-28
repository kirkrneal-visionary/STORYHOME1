"use client";

import { FolderOpen, Landmark, MapPinned } from "lucide-react";
import type { ShiLocalFrame } from "@/lib/shi/types";
import { cn } from "@/lib/utils";

/**
 * Saved destination — existing Market Frames on this map + links to Farms / Study Vault.
 * No new backends.
 */
export function ShiResearchSavedPanel({
  frames,
  activeFrameId,
  onSelectFrame,
  onOpenVault,
  onOpenFarms,
}: {
  frames: ShiLocalFrame[];
  activeFrameId: string | null;
  onSelectFrame: (id: string) => void;
  onOpenVault?: () => void;
  onOpenFarms?: () => void;
}) {
  return (
    <section data-research-saved className="space-y-4">
      <div>
        <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-gold uppercase">
          Market Frames
        </p>
        <p className="mt-1 text-[11px] text-[var(--muted)]">
          Frames drawn on this map. Farms and Study Vault stay on their own
          screens.
        </p>
      </div>

      {frames.length === 0 ? (
        <p className="text-sm text-[var(--muted)]">
          No Market Frames on the map yet. Draw one with Tools, or open a saved
          study.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {frames.map((f) => {
            const active = f.localId === activeFrameId;
            return (
              <li key={f.localId}>
                <button
                  type="button"
                  data-saved-frame={f.localId}
                  onClick={() => onSelectFrame(f.localId)}
                  className={cn(
                    "flex w-full items-start gap-2 rounded-xl px-3 py-2.5 text-left",
                    active
                      ? "bg-gold/15"
                      : "bg-[var(--background)] hover:bg-[color-mix(in_srgb,var(--paper)_8%,transparent)]",
                  )}
                >
                  <MapPinned className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[var(--paper)]">
                      {f.name || "Market Frame"}
                    </span>
                    <span className="block text-[10px] text-[var(--muted)]">
                      {f.analysis
                        ? `${f.analysis.parcelCount.toLocaleString("en-US")} parcels analyzed`
                        : f.boundary
                          ? "Drawn — not analyzed yet"
                          : "Empty"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-col gap-2 pt-1">
        <button
          type="button"
          data-saved-open-vault
          onClick={() => onOpenVault?.()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--background)] px-3 text-sm font-semibold text-[var(--paper)]"
        >
          <FolderOpen className="h-4 w-4 text-gold" />
          Study Vault
        </button>
        <button
          type="button"
          data-saved-open-farms
          onClick={() => onOpenFarms?.()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--background)] px-3 text-sm font-semibold text-[var(--paper)]"
        >
          <Landmark className="h-4 w-4 text-gold" />
          Farms
        </button>
      </div>
    </section>
  );
}
