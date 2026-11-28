"use client";

import { ARCHIE_MAP_HREF } from "@/lib/navigation/archieMemory";

/**
 * Top-bar / dock Archie node href — always opens the Research map.
 * No research-mode stack; no restore of Farms / Vault / Prospects.
 */
export function useArchieEntryHref(): string {
  return ARCHIE_MAP_HREF;
}
