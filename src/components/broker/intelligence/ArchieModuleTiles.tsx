"use client";

import type { ArchieChromeModule } from "@/lib/navigation/archieMemory";
import { cn } from "@/lib/utils";

const TILES: {
  id: ArchieChromeModule;
  label: string;
  /** Stable data attribute (Prospect tile keeps short id). */
  dataId: string;
}[] = [
  { id: "research", label: "Research", dataId: "research" },
  { id: "market-study", label: "Market Study", dataId: "market-study" },
  { id: "prospects", label: "Prospect", dataId: "prospect" },
];

type Props = {
  active: ArchieChromeModule;
  onSelect: (id: ArchieChromeModule) => void;
};

/**
 * Archie destination strip — Research · Market Study · Prospect.
 * Page-level tiles (not a top ribbon wrapping old sub-menu words).
 * Stays visible on Prospects and Market Study.
 */
export function ArchieModuleTiles({ active, onSelect }: Props) {
  return (
    <div
      data-archie-module-tiles
      className="grid grid-cols-3 gap-2"
      role="navigation"
      aria-label="Archie destinations"
    >
      {TILES.map((tile) => {
        const isActive = tile.id === active;
        return (
          <button
            key={tile.id}
            type="button"
            data-archie-tile={tile.dataId}
            disabled={isActive}
            aria-current={isActive ? "page" : undefined}
            onClick={() => onSelect(tile.id)}
            className={cn(
              "inline-flex min-h-11 items-center justify-center rounded-xl px-2 text-center text-[11px] font-semibold sm:text-xs",
              isActive
                ? "bg-[color-mix(in_srgb,var(--gold)_16%,transparent)] text-gold"
                : "bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] text-ink hover:bg-[color-mix(in_srgb,var(--gold)_8%,transparent)]",
            )}
          >
            {tile.label}
          </button>
        );
      })}
    </div>
  );
}
