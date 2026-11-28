/**
 * Armor — iOS/phone Research destinations + Map/Tools dock (SHCS-45).
 * Run: node scripts/test-archie-research-destinations.mjs
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

const dest = read("src/lib/shi/research-destinations.ts");
assert.match(dest, /"property"/);
assert.match(dest, /"area"/);
assert.match(dest, /"saved"/);
assert.match(dest, /"ask"/);
assert.match(dest, /Ownership/);
assert.match(dest, /Values & tax history/);
assert.match(dest, /Roads & traffic/);
assert.match(dest, /Analysis/);
assert.match(dest, /Sources & updates/);
assert.match(dest, /ownership/);
assert.match(dest, /roads_traffic/);
assert.match(dest, /mapChromeHiddenForSnap/);
assert.match(dest, /toggleMapChromePanel/);
assert.match(dest, /property: "Property"/);

const nav = read(
  "src/components/broker/intelligence/ShiResearchDestinationNav.tsx",
);
assert.match(nav, /data-research-destinations/);
assert.match(nav, /RESEARCH_DESTINATION_LABEL/);
assert.match(nav, /data-research-destination=\{id\}/);

const menu = read(
  "src/components/broker/intelligence/ShiParcelSectionMenu.tsx",
);
assert.match(menu, /PROPERTY_DETAIL_LABEL/);
assert.match(menu, /data-property-detail-rows/);
assert.match(menu, /data-parcel-section-menu/);

const body = read(
  "src/components/broker/intelligence/ShiParcelRecordBody.tsx",
);
assert.match(body, /data-property-detail-back/);
assert.match(body, /roads_traffic/);
assert.match(body, /data-parcel-section-panel="utilities"/);
assert.match(body, /ShiCadEvidencePanel/);

const view = read(
  "src/components/broker/intelligence/PropertyIntelligenceView.tsx",
);
assert.match(view, /ShiResearchDestinationNav/);
assert.match(view, /ShiResearchSavedPanel/);
assert.match(view, /askScopeLocked/);
assert.match(view, /destination === "ask"/);
assert.match(view, /chromeHidden/);

const map = read("src/components/broker/intelligence/ShiResearchMap.tsx");
assert.match(map, /data-map-chrome-dock/);
assert.match(map, /chromeHidden/);
assert.match(map, /data-map-panel="map"/);
assert.match(map, /data-map-panel="tools"/);

const sheet = read(
  "src/components/broker/intelligence/ShiResearchBottomSheet.tsx",
);
assert.match(sheet, /data-sheet-expand/);
assert.match(sheet, /data-sheet-collapse/);

const saved = read(
  "src/components/broker/intelligence/ShiResearchSavedPanel.tsx",
);
assert.match(saved, /data-research-saved/);
assert.match(saved, /Market Study/);
assert.doesNotMatch(saved, /Study Vault/);
assert.doesNotMatch(saved, /Farms/);

const pkg = read("package.json");
assert.match(pkg, /test:archie-research-destinations/);

console.log("archie-research-destinations: ok");
