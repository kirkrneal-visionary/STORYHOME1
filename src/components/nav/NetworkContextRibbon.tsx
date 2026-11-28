"use client";

import { useSearchParams } from "next/navigation";
import { PrimaryNavLink } from "@/components/nav/PrimaryNavLink";
import {
  isArchieModuleActive,
  NAVIGATION_NETWORKS,
} from "@/lib/navigation/networks";
import {
  writeLastArchieModule,
  type ArchieModule,
} from "@/lib/navigation/archieMemory";
import { cn } from "@/lib/utils";

/**
 * Archie module tiles under the federated top bar.
 * Research · Market Study · Prospect — no scrolling Farms/Vault ribbon.
 */
export function NetworkContextRibbon() {
  const searchParams = useSearchParams();
  const section = searchParams.get("section");
  const mode = searchParams.get("mode");
  const archie = NAVIGATION_NETWORKS.archie;

  function onModuleClick(module: ArchieModule) {
    writeLastArchieModule(module);
  }

  return (
    <div
      role="navigation"
      aria-label={`${archie.label} modules`}
      data-archie-module-tiles
      className="story-glass fixed top-[var(--story-safe-top)] left-0 z-40 flex w-full items-center px-3 motion-safe:animate-[archieRibbonIn_220ms_ease-out] md:px-6"
      style={{ height: "var(--story-archie-ribbon-h)" }}
    >
      <div className="mx-auto flex w-full max-w-[90rem] items-center gap-2 md:gap-3">
        <span className="shrink-0 font-mono text-[9px] font-bold tracking-[0.14em] text-gold uppercase sm:text-[10px] sm:tracking-[0.16em]">
          Archie&apos;s Intelligence
        </span>
        <span
          aria-hidden
          className="hidden h-3.5 w-px shrink-0 bg-[color-mix(in_srgb,var(--gold)_35%,transparent)] sm:block"
        />
        <div
          className="flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2"
          data-archie-tiles
        >
          {archie.modules.map((mod) => {
            const id = (mod.id ?? "research") as ArchieModule;
            const active = isArchieModuleActive(id, section, mode);
            return (
              <PrimaryNavLink
                key={id}
                href={mod.href}
                active={active}
                onNavigate={() => onModuleClick(id)}
                title={mod.label}
                aria-label={mod.label}
                className={cn(
                  "relative inline-flex h-9 min-h-9 min-w-0 shrink items-center justify-center rounded-lg px-2.5 text-[11px] font-semibold tracking-wide transition-[color,background-color,transform] duration-200 sm:h-10 sm:min-h-10 sm:px-3 sm:text-xs",
                  active
                    ? "bg-[color-mix(in_srgb,var(--gold)_16%,transparent)] text-gold"
                    : "bg-[color-mix(in_srgb,var(--paper)_6%,transparent)] text-[var(--brand-word)]/75 hover:bg-[color-mix(in_srgb,var(--gold)_8%,transparent)] hover:text-gold",
                )}
              >
                {mod.label}
              </PrimaryNavLink>
            );
          })}
        </div>
      </div>
    </div>
  );
}
