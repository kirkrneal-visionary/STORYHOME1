"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ArchieModuleTiles } from "@/components/broker/intelligence/ArchieModuleTiles";
import { PropertyIntelligenceView } from "@/components/broker/intelligence/PropertyIntelligenceView";
import { ShiMarketStudyView } from "@/components/broker/intelligence/ShiMarketStudyView";
import { ShiProspectsView } from "@/components/broker/intelligence/ShiProspectsView";
import {
  ARCHIE_MAP_HREF,
  canonicalizeArchieModule,
  parseArchieModule,
  writeLastArchieModule,
  type ArchieChromeModule,
  type ArchieModule,
} from "@/lib/navigation/archieMemory";
import { track, type ArchieModuleProp } from "@/lib/analytics";
import { queueOpenSavedFrame } from "@/lib/shi/client";
import { buildFarmHandoffFrame } from "@/lib/shi/farm-map-memory";
import type { ShiAreaAnalysis, ShiFarm, ShiSavedFrame } from "@/lib/shi/types";
import {
  parseResearchMode,
  RESEARCH_MODE_STORAGE_KEY,
  type ResearchModeId,
} from "@/lib/shi/research-modes";
import { SHI_PRODUCT } from "@/lib/shi/waves";
import { cn } from "@/lib/utils";

export type ShiSection = ArchieModule;

const MODULE_COPY: Record<
  "research" | "prospects" | "market-study",
  { title: string; blurb: string }
> = {
  research: {
    title: "Research",
    blurb: "Search · map · property · Access desk. Draw a Market Frame, analyze, save as Market Study.",
  },
  prospects: {
    title: "Prospect",
    blurb:
      "Your property opportunity pipeline. Tap real counts to filter, open Research or Market Study, and keep tags and notes private.",
  },
  "market-study": {
    title: "Market Study",
    blurb:
      "Saved frames with map snapshots, plus watched territories from earlier Farms. Open any study back on the map.",
  },
};

function chromeSection(
  section: ArchieModule,
): "research" | "prospects" | "market-study" {
  const c = canonicalizeArchieModule(section);
  if (c === "prospects") return "prospects";
  if (c === "market-study") return "market-study";
  return "research";
}

/**
 * Archie's Intelligence shell.
 * Modules: Research · Market Study · Prospect.
 * Logo opens the map directly — no research-mode stack.
 */
export function ShiWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const rawSection = parseArchieModule(searchParams.get("section"));
  const section: ShiSection = canonicalizeArchieModule(rawSection);
  /** Keep Research (and its MapLibre map) mounted after first visit. */
  const [researchVisited, setResearchVisited] = useState(
    () => section === "research" || section === "corridors",
  );

  const openedRef = useRef(false);
  const firstModuleRef = useRef(true);

  useEffect(() => {
    if (openedRef.current) return;
    openedRef.current = true;
    track("archie_opened", { network: "archie" });
  }, []);

  useEffect(() => {
    writeLastArchieModule(section);
    if (section === "research" || section === "corridors") {
      setResearchVisited(true);
    }
    if (firstModuleRef.current) {
      firstModuleRef.current = false;
      return;
    }
    const moduleProp: ArchieModuleProp =
      section === "market-study" ? "market-study" : section;
    track("archie_module_selected", { module: moduleProp });
  }, [section]);

  /* R2 — soft-hide Access tab: old Corridors deep links land in Research Access desk */
  useEffect(() => {
    if (rawSection !== "corridors" && searchParams.get("section") !== "corridors") {
      return;
    }
    setResearchVisited(true);
    writeLastArchieModule("research");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("section");
    params.set("mode", "access");
    if (!params.get("researchMode")) params.set("researchMode", "general");
    const q = params.toString();
    router.replace(q ? `/portal/intelligence?${q}` : ARCHIE_MAP_HREF, {
      scroll: false,
    });
  }, [rawSection, router, searchParams]);

  /* Retire Farms + Study Vault destinations → Market Study (preserve data). */
  useEffect(() => {
    const sec = searchParams.get("section");
    if (sec !== "farms" && sec !== "vault") return;
    writeLastArchieModule("market-study");
    const params = new URLSearchParams(searchParams.toString());
    params.set("section", "market-study");
    const q = params.toString();
    router.replace(`/portal/intelligence?${q}`, { scroll: false });
  }, [router, searchParams]);

  const urlMode = parseResearchMode(searchParams.get("researchMode"));
  const effectiveMode: ResearchModeId = urlMode ?? "general";

  /** Ensure Research map entries carry researchMode so live chrome engages. */
  useEffect(() => {
    if (section !== "research" && section !== "corridors") return;
    if (urlMode) return;
    if (searchParams.get("section") === "corridors") return;
    if (searchParams.get("section") === "farms") return;
    if (searchParams.get("section") === "vault") return;
    if (searchParams.get("section") === "market-study") return;
    if (searchParams.get("section") === "prospects") return;
    const params = new URLSearchParams(searchParams.toString());
    let stored: ResearchModeId | null = null;
    try {
      stored = parseResearchMode(
        window.sessionStorage.getItem(RESEARCH_MODE_STORAGE_KEY),
      );
    } catch {
      stored = null;
    }
    params.set("researchMode", stored ?? "general");
    const q = params.toString();
    router.replace(q ? `/portal/intelligence?${q}` : ARCHIE_MAP_HREF, {
      scroll: false,
    });
  }, [section, urlMode, router, searchParams]);

  const setResearchMode = useCallback(
    (id: ResearchModeId) => {
      try {
        window.sessionStorage.setItem(RESEARCH_MODE_STORAGE_KEY, id);
      } catch {
        /* ignore */
      }
      const params = new URLSearchParams(searchParams.toString());
      params.delete("section");
      params.set("researchMode", id);
      const q = params.toString();
      router.replace(q ? `/portal/intelligence?${q}` : ARCHIE_MAP_HREF, {
        scroll: false,
      });
      track("research_mode_changed", { research_mode: id });
    },
    [router, searchParams],
  );

  const selectSection = useCallback(
    (next: ShiSection) => {
      const canonical = canonicalizeArchieModule(next);
      writeLastArchieModule(canonical);
      const params = new URLSearchParams(searchParams.toString());
      if (canonical === "research") {
        params.delete("section");
        if (!params.get("researchMode")) params.set("researchMode", "general");
      } else {
        params.set("section", canonical === "market-study" ? "market-study" : canonical);
        params.delete("openFrame");
        params.delete("openFarm");
        params.delete("folderId");
        params.delete("researchMode");
      }
      const q = params.toString();
      const base = pathname?.includes("/intelligence")
        ? "/portal/intelligence"
        : "/portal/intelligence";
      router.replace(q ? `${base}?${q}` : base, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const openFrameInResearch = useCallback(
    (frame: ShiSavedFrame) => {
      track("archie_study_reopened", { has_folder: Boolean(frame.folderId) });
      writeLastArchieModule("research");
      const params = new URLSearchParams();
      params.set("openFrame", frame.id);
      if (frame.folderId) params.set("folderId", frame.folderId);
      const savedMode = parseResearchMode(
        (frame.snapshot?.metrics as { researchMode?: string } | undefined)
          ?.researchMode,
      );
      params.set("researchMode", savedMode ?? "general");
      const base = pathname?.includes("/intelligence")
        ? "/portal/intelligence"
        : "/portal/intelligence";
      router.replace(`${base}?${params.toString()}`, { scroll: false });
    },
    [pathname, router],
  );

  const openFarmOnMap = useCallback(
    (farm: ShiFarm, live?: ShiAreaAnalysis | null) => {
      const frame = buildFarmHandoffFrame(farm, live);
      queueOpenSavedFrame(frame);
      track("archie_study_reopened", { has_folder: false });
      writeLastArchieModule("research");
      const params = new URLSearchParams();
      params.set("openFarm", farm.id);
      params.set("researchMode", "general");
      const base = pathname?.includes("/intelligence")
        ? "/portal/intelligence"
        : "/portal/intelligence";
      router.replace(`${base}?${params.toString()}`, { scroll: false });
    },
    [pathname, router],
  );

  const copy = MODULE_COPY[chromeSection(section)];

  const inLiveWorkspace =
    section === "research" || section === "corridors";

  useEffect(() => {
    const root = document.documentElement;
    const theme = document.querySelector('meta[name="theme-color"]');
    const prevTheme = theme?.getAttribute("content") ?? "#0b1220";
    if (inLiveWorkspace) root.dataset.researchLive = "true";
    else delete root.dataset.researchLive;
    if (inLiveWorkspace) theme?.setAttribute("content", "#1a2118");
    return () => {
      delete root.dataset.researchLive;
      theme?.setAttribute("content", prevTheme);
    };
  }, [inLiveWorkspace]);

  const chromeActive = chromeSection(section) as ArchieChromeModule;

  return (
    <div className={cn(!inLiveWorkspace && "space-y-5")}>
      {!inLiveWorkspace ? (
        <>
          <header className="flex flex-wrap items-start gap-3">
            <div className="story-surface flex h-12 w-12 items-center justify-center overflow-hidden rounded-[18px]">
              <Image
                src={SHI_PRODUCT.markSrc}
                alt=""
                width={48}
                height={48}
                className="h-full w-full object-cover"
                priority
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[11px] font-bold tracking-[0.16em] text-gold uppercase">
                {SHI_PRODUCT.fullName}
              </p>
              <h2 className="type-section text-ink">{copy.title}</h2>
              <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
                {copy.blurb}
              </p>
            </div>
          </header>
          <ArchieModuleTiles
            active={chromeActive}
            onSelect={(id) => selectSection(id)}
          />
        </>
      ) : null}

      <div className="relative">
        {researchVisited ? (
          <div
            className={cn(
              section === "research" || section === "corridors"
                ? "motion-safe:animate-[archieModuleIn_180ms_ease-out]"
                : "hidden",
            )}
            aria-hidden={section !== "research" && section !== "corridors"}
          >
            <PropertyIntelligenceView
              researchMode={effectiveMode}
              onChangeResearchMode={() => selectSection("prospects")}
              onRestoreResearchMode={(id) => setResearchMode(id)}
              onOpenMarketStudy={() => selectSection("market-study")}
            />
          </div>
        ) : null}

        {section === "prospects" ? (
          <div className="motion-safe:animate-[archieModuleIn_180ms_ease-out]">
            <ShiProspectsView
              onOpenMarketStudy={() => selectSection("market-study")}
              onOpenResearch={() => selectSection("research")}
            />
          </div>
        ) : null}

        {section === "market-study" ? (
          <div className="motion-safe:animate-[archieModuleIn_180ms_ease-out]">
            <ShiMarketStudyView
              onOpenInResearch={openFrameInResearch}
              onOpenOnMap={openFarmOnMap}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
