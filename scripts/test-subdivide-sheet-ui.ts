/**
 * Subdivide bottom-sheet UI repair — layout/readability/interaction contracts.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(process.cwd());
const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
const desk = readFileSync(
  join(root, "src/components/broker/intelligence/ShiSubdivideDesk.tsx"),
  "utf8",
);
const view = readFileSync(
  join(root, "src/components/broker/intelligence/PropertyIntelligenceView.tsx"),
  "utf8",
);

// Desk lives in Research sheet — not a floating map form.
assert.doesNotMatch(map, /data-subdivide-desk-anchor/);
assert.match(map, /onSubdivideDeskChange/);
assert.match(view, /data-research-subdivide-panel/);
assert.match(view, /ShiSubdivideDesk/);
assert.match(view, /subdivideMapAction/);

// Section selector + Mixed use label + header count/acreage wiring.
assert.match(desk, /data-subdivide-sections/);
assert.match(desk, /data-subdivide-section=\{s\.id\}/);
assert.match(desk, /id: "land"/);
assert.match(desk, /id: "layout"/);
assert.match(desk, /id: "options"/);
assert.match(desk, /id: "results"/);
assert.match(desk, /Mixed use/);
assert.doesNotMatch(desk, /Residential \+ Commercial/);
assert.match(desk, /Minimum lot size/);
assert.match(desk, /Target lot size/);
assert.match(desk, /Commercial area/);
assert.match(desk, /Commercial share/);

// Contrast: sheet primary copy uses paper tokens (gold buttons may use text-navy on yellow).
assert.match(desk, /text-\[var\(--paper\)\]/);
assert.doesNotMatch(desk, /font-mono text-\[9px\].*text-navy/);
assert.doesNotMatch(desk, /text-navy\/55/);

// Map actions: collapse chrome with Done/Cancel (no ESC-primary copy).
assert.match(desk, /data-subdivide-select-parcels/);
assert.match(desk, /data-subdivide-frontage-pick/);
assert.match(desk, /data-subdivide-edit-layout/);
assert.match(desk, /data-subdivide-map-action-done/);
assert.match(desk, /data-subdivide-map-action-cancel/);
assert.doesNotMatch(desk, /ESC clears|Esc clears/);
assert.match(map, /Clear in tools|Done \/ Cancel in sheet|Done in sheet/);

// Stale results.
assert.match(desk, /Needs updating/);
assert.match(desk, /data-subdivide-update-layout/);
assert.match(desk, /Adjust layout/);
assert.match(desk, /Save concept/);
assert.match(desk, /Why this layout/);
assert.match(desk, /\["satellite", "Satellite"\]/);
assert.match(desk, /\["concept", "Concept"\]/);
assert.match(map, /subdivideConceptFingerprint|conceptStale/);
assert.match(map, /fitSubdivideConceptOnce|saveSubdivideConceptDraft/);

// Safe-area primary actions.
assert.match(desk, /safe-area-inset-bottom/);

assert.doesNotMatch(map, /native-ios/);
assert.doesNotMatch(desk, /native-ios/);
assert.doesNotMatch(view, /native-ios/);

console.log("test-subdivide-sheet-ui: ok");
