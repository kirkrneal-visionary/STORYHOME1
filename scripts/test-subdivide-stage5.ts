/**
 * Subdivide Stage 5 — terrain / roads / NRCS CN hydro honesty (no pond invent).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_SUBDIVIDE_COMMERCIAL,
  DEFAULT_SUBDIVIDE_PRIORITIES,
  SUBDIVIDE_CONCEPT_ENGINE,
  aspectToDownhillUnit,
  generateSubdivideConcepts,
} from "../src/lib/shi/subdivide-concept.ts";
import { DEFAULT_SUBDIVIDE_LOT_GOALS } from "../src/lib/shi/subdivide-desk.ts";
import { SUBDIVIDE_CONCEPT_LABEL } from "../src/lib/shi/subdivide-honesty.ts";
import {
  SUBDIVIDE_HYDRO_ENGINE,
  SCS_STORM_DISTRIBUTION,
  curveNumberFor,
  evaluateSubdivideHydro,
  nlcdClassToCoverKey,
  nrcsRunoffDepthIn,
} from "../src/lib/shi/subdivide-hydro.ts";

assert.equal(SUBDIVIDE_CONCEPT_ENGINE, "layout_v2");
assert.equal(SUBDIVIDE_HYDRO_ENGINE, "hydro_cn_v1");
assert.equal(SCS_STORM_DISTRIBUTION.honesty, "Assumption");
assert.match(SUBDIVIDE_CONCEPT_LABEL, /Development concept/);

// CN tables + runoff math
assert.equal(nlcdClassToCoverKey(41), "woods");
assert.equal(nlcdClassToCoverKey(82), "crops");
assert.equal(curveNumberFor("woods", "C"), 73);
const q = nrcsRunoffDepthIn(7.77, 73);
assert.ok(q > 0 && q < 7.77);

// Incomplete hydro → reservation, no pond volume
const incomplete = evaluateSubdivideHydro({
  hydgrp: null,
  hydgrpHonesty: null,
  nlcdClass: null,
  nlcdImperviousPct: null,
  nlcdHonesty: null,
  atlasDepthIn: null,
  atlasAriYr: 10,
  atlasDuration: "24-hr",
  atlasHonesty: null,
  onsiteAcres: 40,
  offsiteAcres: null,
  cnOverride: null,
});
assert.equal(incomplete.pondVolumeReady, false);
assert.equal(incomplete.pondVolumeAcFt, null);
assert.equal(incomplete.runoffDepthReady, false);
assert.equal(incomplete.usePreliminaryReservation, true);
assert.ok(incomplete.unresolved.some((u) => u.code === "hydgrp"));
assert.ok(incomplete.unresolved.some((u) => u.code === "routing_storage"));
assert.match(incomplete.status, /Preliminary drainage reservation/i);
assert.doesNotMatch(incomplete.status, /acreage.?×.?slope|acreage x slope/i);

// Complete CN inputs → runoff depth Calculated; volume still Unresolved
const complete = evaluateSubdivideHydro({
  hydgrp: "C",
  hydgrpHonesty: "Observed",
  nlcdClass: 41,
  nlcdImperviousPct: 5,
  nlcdHonesty: "Observed",
  atlasDepthIn: 7.77,
  atlasAriYr: 10,
  atlasDuration: "24-hr",
  atlasHonesty: "Observed",
  onsiteAcres: 40,
  offsiteAcres: null,
  cnOverride: null,
});
assert.equal(complete.runoffDepthReady, true);
assert.ok(complete.runoffDepthIn != null && complete.runoffDepthIn > 0);
assert.equal(complete.pondVolumeReady, false);
assert.equal(complete.honesty, "Calculated");
assert.ok(complete.unresolved.some((u) => u.code === "offsite_catchment"));
assert.ok(complete.unresolved.some((u) => u.code === "time_of_concentration"));
assert.match(complete.status, /Runoff depth/i);
assert.match(complete.status, /Detention volume Unresolved/i);

assert.deepEqual(aspectToDownhillUnit("southeast"), {
  dLng: 0.707,
  dLat: -0.707,
});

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

const withSite = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: 40,
  parentHonesty: "Calculated",
  lotGoals: { ...DEFAULT_SUBDIVIDE_LOT_GOALS, targetAcres: 2, minAcres: 1 },
  goal: "residential",
  commercial: DEFAULT_SUBDIVIDE_COMMERCIAL,
  priorities: { ...DEFAULT_SUBDIVIDE_PRIORITIES, followTerrain: true },
  site: {
    terrain: {
      source: "usgs-3dep",
      honesty: "Calculated",
      meanSlopePct: 4.2,
      maxSlopePct: 12,
      reliefFt: 38,
      minFt: 280,
      maxFt: 318,
      meanFt: 299,
      aspectSummary: "south",
      visualExaggerationUsed: false,
    },
    roads: {
      roads: [{ routeId: "US-59", approxFrontageFt: 620, aadt: 12000 }],
      totalApproxFrontageFt: 620,
      honesty: "Observed",
      note: "Observed mapped TxDOT/corridor frontage — not legal access or driveway permit.",
    },
    hydro: {
      hydgrp: "C",
      hydgrpHonesty: "Observed",
      nlcdClass: 41,
      nlcdImperviousPct: 3,
      nlcdHonesty: "Observed",
      atlasDepthIn: 7.77,
      atlasAriYr: 10,
      atlasDuration: "24-hr",
      atlasHonesty: "Observed",
      offsiteAcres: null,
    },
  },
});
assert.ok(!("error" in withSite));
if ("error" in withSite) throw new Error("unreachable");
const alt = withSite.alternatives[0]!;
assert.equal(alt.summary.hydroEngine, SUBDIVIDE_HYDRO_ENGINE);
assert.ok(alt.summary.runoffDepthIn != null);
assert.equal(alt.summary.drainageHonesty, "Calculated");
assert.match(alt.summary.drainageStatus, /Runoff depth|Detention volume Unresolved/i);
assert.equal(alt.summary.terrainMeanSlopePct, 4.2);
assert.equal(alt.summary.mappedRoadFrontageFt, 620);
assert.ok(
  alt.explanation.some((l) =>
    l.toLowerCase().includes("basic layout without terrain analysis"),
  ),
  "summary stats without a grid are not terrain analysis",
);
assert.ok(
  !alt.features.some((f) => f.properties.kind === "drainage_reservation"),
  "US-59 summary does not invent a drainage polygon",
);
assert.ok(
  alt.explanation.some((l) => /3DEP|Visual exaggeration/i.test(l)),
);
assert.ok(
  alt.assumptions.some((l) => /highway/i.test(l)) ||
    alt.gaps.some((l) => /highway/i.test(l)),
  "highway frontage is not automatic access",
);
assert.ok(alt.explanation.some((l) => /mapped ≠ legal access|≠ legal access/i.test(l)));
assert.ok(alt.assumptions.some((a) => /Type III|SCS/i.test(a)));
assert.ok(
  alt.gaps.some((g) => /offsite|Tc|routing|Detention|pond/i.test(g)),
);
// Never invent pond volume from acreage×slope
assert.ok(
  !alt.explanation.some((l) => /pond volume.*acreage/i.test(l)),
);
assert.doesNotMatch(JSON.stringify(alt), /pondVolumeAcFt":[1-9]/);

const noHydro = generateSubdivideConcepts({
  parcels: [parcel],
  parentAcres: 20,
  parentHonesty: "Calculated",
  lotGoals: DEFAULT_SUBDIVIDE_LOT_GOALS,
  goal: "residential",
  commercial: DEFAULT_SUBDIVIDE_COMMERCIAL,
  priorities: DEFAULT_SUBDIVIDE_PRIORITIES,
  site: null,
});
assert.ok(!("error" in noHydro));
if (!("error" in noHydro)) {
  const a0 = noHydro.alternatives[0]!;
  assert.equal(a0.summary.drainageHonesty, "Unresolved");
  assert.match(a0.summary.drainageStatus, /Preliminary drainage reservation/i);
}

const root = join(process.cwd());
const hydroLib = readFileSync(join(root, "src/lib/shi/subdivide-hydro.ts"), "utf8");
assert.match(hydroLib, /hydro_cn_v1/);
assert.match(hydroLib, /never size ponds from acreage/i);
assert.doesNotMatch(hydroLib, /native-ios/);

const conceptLib = readFileSync(join(root, "src/lib/shi/subdivide-concept.ts"), "utf8");
assert.match(conceptLib, /evaluateSubdivideHydro/);
assert.match(conceptLib, /visualExaggerationUsed/);
assert.match(conceptLib, /Mapped.*≠ legal access|not legal access/i);

const desk = readFileSync(
  join(root, "src/components/broker/intelligence/ShiSubdivideDesk.tsx"),
  "utf8",
);
assert.match(desk, /data-subdivide-drainage-status/);
assert.match(desk, /data-subdivide-terrain/);
assert.match(desk, /data-subdivide-mapped-roads/);
assert.match(desk, /data-subdivide-stage5-note/);
assert.match(desk, /SUBDIVIDE_CONCEPT_LABEL/);
assert.doesNotMatch(desk, /drainage sizing UI|pond sizing UI/i);
assert.doesNotMatch(desk, /native-ios/);

const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
assert.match(map, /buildSubdivideSiteInputs|site: buildSubdivideSiteInputs/);
assert.match(map, /shiCorridorsParcelLocation/);
assert.match(map, /\/api\/map\/lidar\/parcel/);
assert.doesNotMatch(map, /native-ios/);

const pkg = readFileSync(join(root, "package.json"), "utf8");
assert.match(pkg, /test:subdivide-stage5/);

const tsconfig = readFileSync(join(root, "tsconfig.json"), "utf8");
assert.match(tsconfig, /scripts\/test-subdivide-stage5\.ts/);

console.log("test-subdivide-stage5: ok");
