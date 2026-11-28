/**
 * Remember last Archie module for this browser tab.
 * sessionStorage only — no server state.
 *
 * Market Study retires Farms + Study Vault as destinations.
 * Old `section=farms` / `section=vault` links still parse → market-study.
 */

export type ArchieModule =
  | "research"
  | "corridors"
  | "prospects"
  | "market-study"
  /** @deprecated Prefer market-study — kept for redirects / stored sessions */
  | "vault"
  /** @deprecated Prefer market-study — kept for redirects / stored sessions */
  | "farms";

/** Canonical modules shown in Archie chrome (tiles). */
export type ArchieChromeModule = "research" | "market-study" | "prospects";

const STORAGE_KEY = "archie-last-module";

const listeners = new Set<() => void>();

export function subscribeArchieMemory(onStoreChange: () => void): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

function emitArchieMemory() {
  listeners.forEach((l) => l());
}

/** Normalize legacy Farms / Study Vault → Market Study. */
export function canonicalizeArchieModule(module: ArchieModule): ArchieModule {
  if (module === "vault" || module === "farms") return "market-study";
  if (module === "corridors") return "research";
  return module;
}

export function parseArchieModule(
  section: string | null | undefined,
): ArchieModule {
  if (section === "market-study") return "market-study";
  if (section === "vault" || section === "farms") return "market-study";
  if (section === "prospects") return "prospects";
  if (section === "corridors") return "corridors";
  return "research";
}

/** Logo / dock Archie entry — always the Research map (no mode stack). */
export const ARCHIE_MAP_HREF = "/portal/intelligence?researchMode=general";

export function archieHrefForModule(module: ArchieModule): string {
  const canonical = canonicalizeArchieModule(module);
  if (canonical === "market-study") {
    return "/portal/intelligence?section=market-study";
  }
  if (canonical === "prospects") {
    return "/portal/intelligence?section=prospects";
  }
  /* R2 — Access desk lives inside Research */
  if (module === "corridors") return "/portal/intelligence?mode=access&researchMode=general";
  return ARCHIE_MAP_HREF;
}

export function readLastArchieModule(): ArchieModule {
  if (typeof window === "undefined") return "research";
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return canonicalizeArchieModule(parseArchieModule(raw));
  } catch {
    return "research";
  }
}

export function writeLastArchieModule(module: ArchieModule): void {
  if (typeof window === "undefined") return;
  const canonical = canonicalizeArchieModule(module);
  try {
    window.sessionStorage.setItem(STORAGE_KEY, canonical);
  } catch {
    /* private mode / quota — ignore */
  }
  emitArchieMemory();
}

export function rememberArchieFromSearch(
  section: string | null | undefined,
): ArchieModule {
  const module = parseArchieModule(section);
  writeLastArchieModule(module);
  return module;
}
