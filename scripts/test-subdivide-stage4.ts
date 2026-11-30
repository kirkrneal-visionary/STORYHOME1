/**
 * Subdivide Stage 4 — goals, concept_alloc_v1, overlay chrome (honest sketch).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
  SUBDIVIDE_CONCEPT_ENGINE,
  conceptFeaturesToGeoJSON,
  generateSubdivideConcepts,
} from "../src/lib/shi/subdivide-concept.ts";
import { DEFAULT_SUBDIVIDE_LOT_GOALS } from "../src/lib/shi/subdivide-desk.ts";
import { SUBDIVIDE_CONCEPT_LABEL } from "../src/lib/shi/subdivide-honesty.ts";

assert.equal(SUBDIVIDE_CONCEPT_ENGINE, "concept_alloc_v1");
assert.match(SUBDIVIDE_CONCEPT_LABEL, /Development concept/);
assert.equal(DEFAULT_SUBDIVIDE_COMMERCIAL.mode, "percent");
assert.equal(DEFAULT_SUBDIVIDE_PRIORITIES.moreLots, false);

const parcel = {
  source: "polk_cad",
  propId: "1",
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-95.0, 30.7],
        [-94.96, 30.7],
        [-94.96, 30.74],
        [-95.0, 30.74],
        [-95.0, 30.7],
      ],
    ],
  },
};

const err = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: null,
  parentHonesty: "Unresolved",
  lotGoals: DEFAULT_SUBDIVIDE_LOT_GOALS,
  goal: "residential",
  commercial: DEFAULT_SUBDIVIDE_COMMERCIAL,
  priorities: DEFAULT_SUBDIVIDE_PRIORITIES,
});
assert.ok("error" in err);

const frontageErr = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: 40,
  parentHonesty: "Calculated",
  lotGoals: DEFAULT_SUBDIVIDE_LOT_GOALS,
  goal: "mixed",
  commercial: { ...DEFAULT_SUBDIVIDE_COMMERCIAL, mode: "frontage", frontage: null },
  priorities: DEFAULT_SUBDIVIDE_PRIORITIES,
});
assert.ok("error" in frontageErr);

const bundle = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: 40,
  parentHonesty: "Calculated",
  lotGoals: { ...DEFAULT_SUBDIVIDE_LOT_GOALS, targetAcres: 2, minAcres: 1 },
  goal: "mixed",
  commercial: { ...DEFAULT_SUBDIVIDE_COMMERCIAL, mode: "percent", percent: 20 },
  priorities: { ...DEFAULT_SUBDIVIDE_PRIORITIES, moreGreen: true },
});
assert.ok(!("error" in bundle));
if ("error" in bundle) throw new Error("unreachable");
assert.equal(bundle.engine, SUBDIVIDE_CONCEPT_ENGINE);
assert.equal(bundle.label, SUBDIVIDE_CONCEPT_LABEL);
assert.equal(bundle.alternatives.length, 3);
assert.ok(bundle.alternatives.every((a) => a.features.some((f) => f.properties.kind === "parent")));
assert.ok(
  bundle.alternatives.some((a) =>
    a.features.some((f) => f.properties.kind === "drainage_reservation"),
  ),
);
assert.ok(
  bundle.alternatives.some((a) =>
    a.explanation.some((line) => /Commercial|Residential|Drainage/i.test(line)),
  ),
);
assert.ok(bundle.alternatives[0]!.gaps.length > 0);
assert.ok(
  bundle.alternatives[0]!.assumptions.some((a) => /legal access/i.test(a)),
);

const alt = bundle.alternatives[0]!;
const fc = conceptFeaturesToGeoJSON(alt.features, "lots", "kind:residential_lot");
assert.ok(
  fc.features.some(
    (f) =>
      f.properties.kind === "residential_lot" && f.properties.highlighted,
  ),
);
assert.ok(
  !fc.features.some((f) => f.properties.kind === "drainage_reservation"),
  "lots presentation omits drainage reservation",
);
const overview = conceptFeaturesToGeoJSON(alt.features, "overview", null);
assert.ok(
  !overview.features.some((f) => f.properties.kind === "road"),
  "overview omits road sketches",
);
const constraints = conceptFeaturesToGeoJSON(alt.features, "constraints", null);
assert.ok(
  constraints.features.some((f) => f.properties.kind === "drainage_reservation") ||
    !alt.features.some((f) => f.properties.kind === "drainage_reservation"),
);

const residential = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: 20,
  parentHonesty: "Calculated",
  lotGoals: DEFAULT_SUBDIVIDE_LOT_GOALS,
  goal: "residential",
  commercial: DEFAULT_SUBDIVIDE_COMMERCIAL,
  priorities: DEFAULT_SUBDIVIDE_PRIORITIES,
});
assert.ok(!("error" in residential));
if (!("error" in residential)) {
  const a0 = residential.alternatives[0]!;
  assert.equal(a0.summary.commercialLotCount, 0);
  assert.ok(a0.summary.parentAcres === 20);
}

const root = join(process.cwd());
const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
assert.match(map, /shi-subdivide-concept/);
assert.match(map, /generateSubdivideConcepts/);
assert.match(map, /data-subdivide-generate|onGenerate: handleSubdivideGenerate|onGenerate=\{handleSubdivideGenerate\}/);
assert.doesNotMatch(map, /native-ios/);

const desk = readFileSync(
  join(root, "src/components/broker/intelligence/ShiSubdivideDesk.tsx"),
  "utf8",
);
assert.match(desk, /data-subdivide-dev-goal/);
assert.match(desk, /data-subdivide-generate/);
assert.match(desk, /data-subdivide-results/);
assert.match(desk, /data-subdivide-explanation/);
assert.match(desk, /data-subdivide-presentation/);
assert.match(desk, /data-subdivide-legend/);
assert.match(desk, /data-subdivide-concept-label/);
assert.match(desk, /SUBDIVIDE_CONCEPT_LABEL/);
assert.match(desk, /Mapped frontage ≠ legal access|Mapped frontage/);
assert.match(desk, /data-subdivide-commercial-alloc/);
assert.match(desk, /data-subdivide-priorities/);
assert.match(desk, /Mixed use/);
assert.match(desk, /Needs updating/);
assert.match(desk, /Update layout/);
assert.match(desk, /data-subdivide-map-action-done/);
assert.match(desk, /data-subdivide-map-action-cancel/);
assert.doesNotMatch(desk, /ESC clears|Esc clears/);
assert.doesNotMatch(desk, /drainage sizing UI|pond sizing UI/i);
assert.match(desk, /not pond volume|not a sized pond|not sized from|detention volume stays Unresolved/i);
assert.doesNotMatch(desk, /native-ios/);

const conceptLib = readFileSync(
  join(root, "src/lib/shi/subdivide-concept.ts"),
  "utf8",
);
assert.match(conceptLib, /concept_alloc_v1/);
assert.match(conceptLib, /Preliminary drainage reservation/);
assert.match(conceptLib, /Mapped frontage/);

const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
assert.match(tsconfig, /scripts\/test-subdivide-stage4\.ts/);

console.log("test-subdivide-stage4: ok");
