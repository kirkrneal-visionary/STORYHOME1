/**
 * Subdivide Stage 4+ — layout_v1 concept geometry + overlay chrome.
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
import { pointInPolygon } from "../src/lib/geo.ts";

assert.equal(SUBDIVIDE_CONCEPT_ENGINE, "layout_v1");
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

const parentRing = [
  { lng: -95.0, lat: 30.7 },
  { lng: -94.96, lat: 30.7 },
  { lng: -94.96, lat: 30.74 },
  { lng: -95.0, lat: 30.74 },
];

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
  commercial: {
    ...DEFAULT_SUBDIVIDE_COMMERCIAL,
    mode: "frontage",
    frontage: null,
  },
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
assert.ok(
  bundle.alternatives.every((a) =>
    a.features.some((f) => f.properties.kind === "parent"),
  ),
);
assert.ok(
  bundle.alternatives.some((a) =>
    a.features.some((f) => f.properties.kind === "drainage_reservation"),
  ),
);
assert.ok(
  bundle.alternatives.some((a) =>
    a.features.some((f) => f.properties.kind === "road"),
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
// Lot count must match residential polygons
const resPolys = alt.features.filter(
  (f) => f.properties.kind === "residential_lot",
);
assert.equal(alt.summary.residentialLotCount, resPolys.length);
// Lots stay inside parent — no overhanging grid cells
for (const lot of resPolys) {
  assert.equal(lot.geometry.type, "Polygon");
  if (lot.geometry.type !== "Polygon") continue;
  const ring = lot.geometry.coordinates[0]!;
  for (const c of ring.slice(0, -1)) {
    assert.ok(
      pointInPolygon({ lng: c[0]!, lat: c[1]! }, parentRing),
      "lot corner outside parent",
    );
  }
}
assert.ok(alt.summary.roadLengthFt > 0, "road length from geometry");

const fc = conceptFeaturesToGeoJSON(alt.features, "satellite", "kind:residential_lot");
assert.ok(
  fc.features.some(
    (f) =>
      f.properties.kind === "residential_lot" && f.properties.highlighted,
  ),
);
assert.ok(
  fc.features.some((f) => f.properties.kind === "road"),
  "satellite presentation keeps roads",
);
const conceptView = conceptFeaturesToGeoJSON(alt.features, "concept", null);
assert.ok(
  conceptView.features.some((f) => f.properties.kind === "drainage_reservation") ||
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
  assert.ok(
    a0.features.some((f) => f.geometry.type === "LineString"),
    "roads are LineString geometry",
  );
}

const root = join(process.cwd());
const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
assert.match(map, /shi-subdivide-concept/);
assert.match(map, /generateSubdivideConcepts/);
assert.match(map, /fitSubdivideConceptOnce|padding: \{ top:/);
assert.match(map, /onSubdivideMapActionChangeRef\.current\?\.\("edit"\)/);
assert.match(
  map,
  /data-subdivide-generate|onGenerate: handleSubdivideGenerate|onGenerate=\{handleSubdivideGenerate\}/,
);
assert.doesNotMatch(map, /native-ios/);

const desk = readFileSync(
  join(root, "src/components/broker/intelligence/ShiSubdivideDesk.tsx"),
  "utf8",
);
assert.match(desk, /data-subdivide-dev-goal/);
assert.match(desk, /data-subdivide-generate/);
assert.match(desk, /data-subdivide-results/);
assert.match(desk, /data-subdivide-explanation/);
assert.match(desk, /Why this layout/);
assert.match(desk, /data-subdivide-presentation/);
assert.match(desk, /\["satellite", "Satellite"\]/);
assert.match(desk, /\["concept", "Concept"\]/);
assert.match(desk, /data-subdivide-legend/);
assert.match(desk, /data-subdivide-concept-label/);
assert.match(desk, /SUBDIVIDE_CONCEPT_LABEL/);
assert.match(desk, /Mapped frontage ≠ legal access|Mapped frontage/);
assert.match(desk, /data-subdivide-commercial-alloc/);
assert.match(desk, /data-subdivide-priorities/);
assert.match(desk, /Mixed use/);
assert.match(desk, /Needs updating/);
assert.match(desk, /Update layout/);
assert.match(desk, /Adjust layout/);
assert.match(desk, /Save concept/);
assert.match(desk, /data-subdivide-map-action-done/);
assert.match(desk, /data-subdivide-map-action-cancel/);
assert.doesNotMatch(desk, /ESC clears|Esc clears/);
assert.doesNotMatch(desk, /drainage sizing UI|pond sizing UI/i);
assert.match(
  desk,
  /not pond volume|not a sized pond|not sized from|detention volume stays Unresolved|Detention volume stays Unresolved/i,
);
assert.doesNotMatch(desk, /native-ios/);

const conceptLib = readFileSync(
  join(root, "src/lib/shi/subdivide-concept.ts"),
  "utf8",
);
assert.match(conceptLib, /layout_v1/);
assert.match(conceptLib, /Preliminary drainage reservation|drainage/);
assert.match(conceptLib, /Mapped frontage|legal access/);

const layoutLib = readFileSync(
  join(root, "src/lib/shi/subdivide-layout.ts"),
  "utf8",
);
assert.match(layoutLib, /layout_v1/);
assert.match(layoutLib, /allCornersInside/);
assert.match(layoutLib, /buildSiteRoadGrid/);
assert.match(layoutLib, /Open space/);

// Irregular two-parcel (~59.71 ac workflow): sparse spine must not leave most of the site empty.
const irregA = {
  source: "polk_cad",
  propId: "demo-a",
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-94.9425, 30.6955],
        [-94.9393, 30.6955],
        [-94.9393, 30.7003],
        [-94.9415, 30.7003],
        [-94.9415, 30.6987],
        [-94.9425, 30.6987],
        [-94.9425, 30.6955],
      ],
    ],
  },
};
const irregB = {
  source: "polk_cad",
  propId: "demo-b",
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-94.9393, 30.6955],
        [-94.9367, 30.6955],
        [-94.9367, 30.6991],
        [-94.9381, 30.6991],
        [-94.9381, 30.7003],
        [-94.9393, 30.7003],
        [-94.9393, 30.6955],
      ],
    ],
  },
};
const irreg = generateSubdivideConcepts({
  parcels: [irregA, irregB],
  parentAcres: 59.71,
  parentHonesty: "Calculated",
  lotGoals: DEFAULT_SUBDIVIDE_LOT_GOALS,
  goal: "residential",
  commercial: DEFAULT_SUBDIVIDE_COMMERCIAL,
  priorities: DEFAULT_SUBDIVIDE_PRIORITIES,
});
assert.ok(!("error" in irreg));
if (!("error" in irreg)) {
  const bal = irreg.alternatives[0]!;
  assert.ok(
    bal.summary.residentialLotCount >= 20,
    `expected dense lot yield on irregular parent, got ${bal.summary.residentialLotCount}`,
  );
  assert.ok(
    bal.summary.unallocatedAcres < 12,
    `expected leftover filled, unallocated=${bal.summary.unallocatedAcres}`,
  );
  assert.ok(bal.summary.greenAcres > 2, "green reserves visible");
  assert.ok(bal.summary.roadLengthFt > 4000, "site-wide road grid");
  const yieldAlt = irreg.alternatives[1]!;
  const greenAlt = irreg.alternatives[2]!;
  assert.ok(
    yieldAlt.summary.residentialLotCount !== greenAlt.summary.residentialLotCount ||
      Math.abs(yieldAlt.summary.roadLengthFt - greenAlt.summary.roadLengthFt) > 500,
    "alternatives must differ geometrically",
  );
  const irregRings = [
    [
      { lng: -94.9425, lat: 30.6955 },
      { lng: -94.9393, lat: 30.6955 },
      { lng: -94.9393, lat: 30.7003 },
      { lng: -94.9415, lat: 30.7003 },
      { lng: -94.9415, lat: 30.6987 },
      { lng: -94.9425, lat: 30.6987 },
    ],
    [
      { lng: -94.9393, lat: 30.6955 },
      { lng: -94.9367, lat: 30.6955 },
      { lng: -94.9367, lat: 30.6991 },
      { lng: -94.9381, lat: 30.6991 },
      { lng: -94.9381, lat: 30.7003 },
      { lng: -94.9393, lat: 30.7003 },
    ],
  ];
  for (const lot of bal.features.filter(
    (f) => f.properties.kind === "residential_lot",
  )) {
    assert.equal(lot.geometry.type, "Polygon");
    if (lot.geometry.type !== "Polygon") continue;
    for (const c of lot.geometry.coordinates[0]!.slice(0, -1)) {
      const pt = { lng: c[0]!, lat: c[1]! };
      assert.ok(
        irregRings.some((r) => pointInPolygon(pt, r)),
        "irregular-parent lot corner outside",
      );
    }
  }
}

const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
assert.match(tsconfig, /scripts\/test-subdivide-stage4\.ts/);

console.log("test-subdivide-stage4: ok");
