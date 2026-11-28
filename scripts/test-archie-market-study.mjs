/**
 * Archie simplification — Market Study + map entry + one draw path + page tiles.
 * Run: node scripts/test-archie-market-study.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

const memory = read("src/lib/navigation/archieMemory.ts");
assert.match(memory, /ARCHIE_MAP_HREF/);
assert.match(memory, /market-study/);
assert.match(memory, /canonicalizeArchieModule/);
assert.match(memory, /section === "vault"/);
assert.match(memory, /section === "farms"/);

const entry = read("src/hooks/useArchieEntryHref.ts");
assert.match(entry, /ARCHIE_MAP_HREF/);
assert.doesNotMatch(entry, /readLastArchieModule/);

const networks = read("src/lib/navigation/networks.ts");
assert.match(networks, /Market Study/);
assert.match(networks, /label: "Prospect"/);
assert.doesNotMatch(networks, /label: "Farms"/);
assert.doesNotMatch(networks, /label: "Study Vault"/);

/* Fixed Archie ribbon retired — page tiles only. */
assert.equal(
  existsSync(join(root, "src/components/nav/NetworkContextRibbon.tsx")),
  false,
);
const globalNav = read("src/components/GlobalNav.tsx");
assert.doesNotMatch(globalNav, /NetworkContextRibbon/);

const tiles = read(
  "src/components/broker/intelligence/ArchieModuleTiles.tsx",
);
assert.match(tiles, /data-archie-module-tiles/);
assert.match(tiles, /Research/);
assert.match(tiles, /Market Study/);
assert.match(tiles, /Prospect/);
assert.match(tiles, /min-h-11/);
assert.doesNotMatch(tiles, /overflow-x-auto/);

const workspace = read("src/components/broker/intelligence/ShiWorkspace.tsx");
assert.doesNotMatch(workspace, /ShiResearchModeSelector/);
assert.doesNotMatch(workspace, /pickingMode/);
assert.match(workspace, /ShiMarketStudyView/);
assert.match(workspace, /ArchieModuleTiles/);
assert.match(workspace, /sec !== "farms"/);
assert.match(workspace, /sec !== "vault"/);
assert.match(workspace, /market-study/);

const study = read(
  "src/components/broker/intelligence/ShiMarketStudyView.tsx",
);
assert.match(study, /data-market-study/);
assert.match(study, /ShiStudyVaultView/);
assert.match(study, /ShiFarmsView/);
assert.match(study, /Open on map/);

const panel = read(
  "src/components/broker/intelligence/ShiMarketFramesPanel.tsx",
);
assert.match(panel, /Market Study/);
assert.doesNotMatch(panel, /Save as Farm/);
assert.doesNotMatch(panel, /Save to Vault/);
assert.doesNotMatch(panel, /Box · Freehand · Radius/);
assert.doesNotMatch(panel, /Draw a Box, Freehand, or Radius/);
assert.match(panel, /Draw a Market Frame on the map/);

const map = read("src/components/broker/intelligence/ShiResearchMap.tsx");
assert.match(map, /data-map-draw-path="freehand"/);
assert.doesNotMatch(map, /title="Draw a market box"/);
assert.doesNotMatch(map, /title="Radius frame"/);

const prospects = read(
  "src/components/broker/intelligence/ShiProspectsView.tsx",
);
assert.doesNotMatch(prospects, /data-archie-prospect-tiles/);
assert.match(prospects, /data-archie-prospect/);

console.log("archie-market-study armor: ok");
