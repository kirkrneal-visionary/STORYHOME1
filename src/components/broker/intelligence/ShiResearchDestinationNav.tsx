"use client";

import {
  RESEARCH_DESTINATION_LABEL,
  RESEARCH_DESTINATIONS,
  type ResearchDestination,
} from "@/lib/shi/research-destinations";
import { cn } from "@/lib/utils";

/**
 * Sheet destinations — sections that replace content (not global app tabs).
 */
export function ShiResearchDestinationNav({
  active,
  onChange,
}: {
  active: ResearchDestination;
  onChange: (id: ResearchDestination) => void;
}) {
  return (
    <nav
      data-research-destinations
      aria-label="Research destinations"
      className="flex gap-1"
    >
      {RESEARCH_DESTINATIONS.map((id) => (
        <button
          key={id}
          type="button"
          data-research-destination={id}
          data-research-destination-active={active === id ? "yes" : "no"}
          onClick={() => onChange(id)}
          className={cn(
            "min-h-10 min-w-0 flex-1 rounded-lg px-1.5 py-2 font-mono text-[10px] font-bold tracking-wide uppercase transition",
            active === id
              ? "bg-navy text-gold"
              : "bg-transparent text-[color-mix(in_srgb,var(--paper)_70%,transparent)] hover:bg-[color-mix(in_srgb,var(--paper)_8%,transparent)] hover:text-[var(--paper)]",
          )}
        >
          {id === "ask" ? "Ask" : RESEARCH_DESTINATION_LABEL[id]}
        </button>
      ))}
    </nav>
  );
}
