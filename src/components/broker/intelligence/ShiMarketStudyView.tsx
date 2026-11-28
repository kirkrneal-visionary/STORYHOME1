"use client";

import { ShiFarmsView } from "@/components/broker/intelligence/ShiFarmsView";
import { ShiStudyVaultView } from "@/components/broker/intelligence/ShiStudyVaultView";
import type { ShiAreaAnalysis, ShiFarm, ShiSavedFrame } from "@/lib/shi/types";

type Props = {
  onOpenInResearch: (frame: ShiSavedFrame) => void;
  onOpenOnMap?: (farm: ShiFarm, live?: ShiAreaAnalysis | null) => void;
};

/**
 * Market Study — unified destination for saved studies (snap + reopen)
 * and watched territories (legacy Farms). Same backends; no new tables.
 */
export function ShiMarketStudyView({ onOpenInResearch, onOpenOnMap }: Props) {
  return (
    <div data-market-study className="space-y-8">
      <ShiStudyVaultView
        productTitle="Market Study"
        productBlurb="Saved frames with a map snapshot. Open any study back on the map to see the drawing."
        openLabel="Open on map"
        onOpenInResearch={onOpenInResearch}
      />
      <div data-market-study-territories>
        <ShiFarmsView
          embedded
          heading="Watched territories"
          onOpenOnMap={onOpenOnMap}
        />
      </div>
    </div>
  );
}
