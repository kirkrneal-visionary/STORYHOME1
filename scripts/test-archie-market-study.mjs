/**
 * Archie simplification — Market Study + map entry + one draw path.
 * Run: node scripts/test-archie-market-study.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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

const ribbon = read("src/components/nav/NetworkContextRibbon.tsx");
assert.match(ribbon, /data-archie-module-tiles/);
assert.doesNotMatch(ribbon, /overflow-x-auto/);

const workspace = read("src/components/broker/intelligence/ShiWorkspace.tsx");
assert.doesNotMatch(workspace, /ShiResearchModeSelector/);
assert.doesNotMatch(workspace, /pickingMode/);
assert.match(workspace, /ShiMarketStudyView/);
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
assert.match(prospects, /data-archie-prospect-tiles/);
assert.match(prospects, /Market Study/);
assert.match(prospects, /Prospect/);

console.log("archie-market-study armor: ok");
