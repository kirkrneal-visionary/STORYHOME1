"use client";

import {
  PROPERTY_DETAIL_LABEL,
  PROPERTY_DETAIL_ROWS,
  type PropertyDetailRow,
} from "@/lib/shi/research-destinations";
import { cn } from "@/lib/utils";

/** @deprecated Prefer PropertyDetailRow — kept for armor that still reads section ids. */
export const PARCEL_SHEET_SECTIONS = [
  "overview",
  "values",
  "roads",
  "traffic",
  "analyze",
  "utilities",
  ...PROPERTY_DETAIL_ROWS,
] as const;

export type ParcelSheetSection =
  | PropertyDetailRow
  | "overview"
  | "values"
  | "roads"
  | "traffic"
  | "analyze"
  | "utilities";

/**
 * Property destination — summary rows that open a detail with Back.
 * Only rows with real content are listed.
 */
export function ShiParcelSectionMenu({
  available,
  active,
  onChange,
}: {
  available: PropertyDetailRow[];
  active: PropertyDetailRow | null;
  onChange: (id: PropertyDetailRow) => void;
}) {
  if (available.length === 0) return null;

  return (
    <nav
      data-parcel-section-menu
      data-property-detail-rows
      aria-label="Property detail rows"
      className="space-y-1"
    >
      {available.map((id) => (
        <button
          key={id}
          type="button"
          data-parcel-section={id}
          data-property-detail-row={id}
          data-parcel-section-active={active === id ? "yes" : "no"}
          onClick={() => onChange(id)}
          className={cn(
            "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition",
            active === id
              ? "bg-navy text-gold"
              : "bg-[var(--background)] text-[var(--paper)] hover:bg-[color-mix(in_srgb,var(--paper)_8%,transparent)]",
          )}
        >
          <span>{PROPERTY_DETAIL_LABEL[id]}</span>
          <span className="font-mono text-[10px] font-bold tracking-wide text-gold uppercase">
            Open
          </span>
        </button>
      ))}
    </nav>
  );
}

export function pickParcelSection(
  available: PropertyDetailRow[],
  preferred: PropertyDetailRow | null,
): PropertyDetailRow | null {
  if (preferred && available.includes(preferred)) return preferred;
  return null;
}

export function legacySectionToDetail(
  section: ParcelSheetSection | null | undefined,
): PropertyDetailRow | null {
  if (!section) return null;
  if ((PROPERTY_DETAIL_ROWS as readonly string[]).includes(section)) {
    return section as PropertyDetailRow;
  }
  if (section === "overview") return "ownership";
  if (section === "values") return "values";
  if (section === "roads" || section === "traffic") return "roads_traffic";
  if (section === "analyze") return "analysis";
  if (section === "utilities") return "sources";
  return null;
}
