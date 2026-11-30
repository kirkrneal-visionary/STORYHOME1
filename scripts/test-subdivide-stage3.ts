/**
 * Subdivide Stage 3 — Research tool chrome + desk honesty (no Generate).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_SUBDIVIDE_LOT_GOALS,
  SUBDIVIDE_LOT_PRESETS,
  SUBDIVIDE_MAX_SELECTION,
  SUBDIVIDE_SELECTION_LABEL,
  formatSubdivideAcres,
  parseCustomAcres,
  subdivideParcelKey,
  subdivideTopologyFlagRows,
} from "../src/lib/shi/subdivide-desk.ts";
import { analyzeSubdivideTopology } from "../src/lib/shi/subdivide-topology.ts";
import { SUBDIVIDE_CONCEPT_LABEL } from "../src/lib/shi/subdivide-honesty.ts";

assert.deepEqual([...SUBDIVIDE_LOT_PRESETS], [1, 2, 5, 10]);
assert.equal(SUBDIVIDE_MAX_SELECTION, 40);
assert.equal(DEFAULT_SUBDIVIDE_LOT_GOALS.minAcres, 1);
assert.equal(DEFAULT_SUBDIVIDE_LOT_GOALS.targetAcres, 1);
assert.match(SUBDIVIDE_SELECTION_LABEL, /Planning selection/);
assert.match(SUBDIVIDE_CONCEPT_LABEL, /Development concept/);
assert.equal(subdivideParcelKey("polk_cad", "99"), "polk_cad::99");
assert.equal(formatSubdivideAcres(null), "—");
assert.equal(formatSubdivideAcres(12.345), "12.35");
assert.equal(parseCustomAcres("2.5"), 2.5);
assert.equal(parseCustomAcres("-1"), null);
assert.equal(parseCustomAcres(""), null);

const a = {
  source: "polk_cad",
  propId: "1",
  legalAcreage: 2,
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-95.0, 30.7],
        [-94.99, 30.7],
        [-94.99, 30.71],
        [-95.0, 30.71],
        [-95.0, 30.7],
      ],
    ],
  },
};
const b = {
  source: "polk_cad",
  propId: "2",
  legalAcreage: 3,
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-94.99, 30.7],
        [-94.98, 30.7],
        [-94.98, 30.71],
        [-94.99, 30.71],
        [-94.99, 30.7],
      ],
    ],
  },
};
const topo = analyzeSubdivideTopology([a, b]);
const flags = subdivideTopologyFlagRows(topo, 2);
assert.ok(flags.some((f) => f.id === "overlap" && f.tone === "ok"));
assert.ok(flags.some((f) => f.id === "gaps" && f.honesty === "Unresolved"));
assert.ok(flags.some((f) => f.id === "connect"));

// Interior rings (holes) must reduce Calculated acres — do not inflate vs CAD.
const withHole = analyzeSubdivideTopology([
  {
    source: "polk_cad",
    propId: "hole",
    legalAcreage: 10,
    geometry: {
      type: "Polygon",
      coordinates: [
        [
          [-95.0, 30.7],
          [-94.99, 30.7],
          [-94.99, 30.71],
          [-95.0, 30.71],
          [-95.0, 30.7],
        ],
        [
          [-94.997, 30.703],
          [-94.993, 30.703],
          [-94.993, 30.707],
          [-94.997, 30.707],
          [-94.997, 30.703],
        ],
      ],
    },
  },
]);
const noHole = analyzeSubdivideTopology([a]);
assert.ok(
  withHole.perParcel[0]!.calculatedAcres <
    noHole.perParcel[0]!.calculatedAcres - 0.05,
  "hole ring must subtract from calculated acres",
);

const idle = subdivideTopologyFlagRows(null, 0);
assert.equal(idle[0]?.id, "idle");

const root = join(process.cwd());
const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
assert.match(map, /data-map-tool="subdivide"/);
assert.match(map, /Hand · Measure · Draw · Subdivide|Hand, Measure, Draw, Subdivide/);
assert.match(map, /onSubdivideDeskChange/);
assert.doesNotMatch(map, /data-subdivide-desk-anchor/);
assert.match(map, /shiSubdivideTopology/);
assert.match(map, /shiFloodAtPoint/);
assert.match(map, /shiEnvironmentAtPoint/);
assert.match(map, /shiSubdivideSoils/);
assert.match(map, /shiSubdivideAtlas14/);
assert.match(map, /shiSubdivideNlcd/);
assert.doesNotMatch(map, /native-ios/);
// Stage 4 adds Generate — still no hydro pond sizing UI
assert.doesNotMatch(map, /pond volume|drainage sizing UI/i);

const desk = readFileSync(
  join(root, "src/components/broker/intelligence/ShiSubdivideDesk.tsx"),
  "utf8",
);
assert.match(desk, /data-subdivide-desk/);
assert.match(desk, /data-subdivide-count/);
assert.match(desk, /data-subdivide-cad-acres/);
assert.match(desk, /data-subdivide-calc-acres/);
assert.match(desk, /data-subdivide-flags/);
assert.match(desk, /data-subdivide-lot-goals/);
assert.match(desk, /Minimum lot size/);
assert.match(desk, /Target lot size/);
assert.match(desk, /data-subdivide-pin-flags/);
assert.match(desk, /Flood acreage Unresolved/);
assert.match(desk, /Wetland acreage Unresolved/);
assert.match(desk, /SUBDIVIDE_SELECTION_LABEL/);
assert.match(desk, /Mixed use/);
assert.match(desk, /data-subdivide-sections/);
assert.doesNotMatch(desk, /native-ios/);

const view = readFileSync(
  join(root, "src/components/broker/intelligence/PropertyIntelligenceView.tsx"),
  "utf8",
);
assert.match(view, /ShiSubdivideDesk/);
assert.match(view, /data-research-subdivide-panel/);
assert.match(view, /onSubdivideDeskChange/);

const client = readFileSync(join(root, "src/lib/shi/client.ts"), "utf8");
assert.match(client, /shiSubdivideTopology/);
assert.match(client, /\/api\/shi\/subdivide\/topology/);

// Next production typecheck includes scripts/**/*.ts unless excluded (TS5097 on .ts imports).
const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
assert.match(tsconfig, /scripts\/test-subdivide-stage3\.ts/);
assert.match(tsconfig, /scripts\/test-subdivide-wiring\.ts/);
assert.match(tsconfig, /scripts\/test-subdivide-stage4\.ts/);

console.log("test-subdivide-stage3: ok");
