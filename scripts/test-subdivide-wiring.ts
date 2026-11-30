/**
 * Subdivide wiring unit tests — parsers, topology, hydgrp (no live network required).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseAtlas14MeanCsv } from "../src/lib/shi/subdivide-atlas14.ts";
import {
  pickDominantHydgrp,
  SSURGO_LAUNCH7_AREASYMBOLS,
} from "../src/lib/shi/subdivide-ssurgo.ts";
import {
  readTiffUint8Center,
  wgs84ToEpsg5070,
  NLCD_CLASS_LABELS,
} from "../src/lib/shi/subdivide-nlcd.ts";
import { analyzeSubdivideTopology } from "../src/lib/shi/subdivide-topology.ts";
import { SUBDIVIDE_ENGINE } from "../src/lib/shi/subdivide-honesty.ts";

assert.equal(SUBDIVIDE_ENGINE, "subdivide-wiring-v1");
assert.ok(SSURGO_LAUNCH7_AREASYMBOLS.includes("TX617"));

// Atlas 14 CSV fixture (shape from live PFDS)
const csv = `Point precipitation frequency estimates (inches)
NOAA Atlas 14 Volume 11 Version 2
PRECIPITATION FREQUENCY ESTIMATES
by duration for ARI (years):, 1,2,5,10,25,50,100
5-min:, 0.5,0.6,0.7,0.8,0.9,1.0,1.1
24-hr:, 3.66,4.74,6.30,7.77,9.99,11.9,14.1
`;
const parsed = parseAtlas14MeanCsv(csv);
assert.equal(parsed.rows.length, 2);
assert.ok(parsed.depth24hIn);
assert.equal(parsed.depth24hIn!["10"], 7.77);

assert.equal(
  pickDominantHydgrp([
    { hydgrp: "B", majcompflag: "Yes" },
    { hydgrp: "B/D", majcompflag: "Yes" },
  ]),
  "D",
);

const { x, y } = wgs84ToEpsg5070(-94.933, 30.711);
assert.ok(Number.isFinite(x) && Number.isFinite(y));
assert.ok(Math.abs(x - 101951) < 500);
assert.ok(Math.abs(y - 848909) < 500);
assert.equal(NLCD_CLASS_LABELS[41], "Deciduous forest");

// Topology: two adjacent-ish rectangles that do not overlap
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
assert.equal(topo.version, "topo_v1_js");
assert.equal(topo.cadAcresSum, 5);
assert.equal(topo.flags.overlapsDetected, false);
assert.ok(topo.combinedCalculatedAcres != null && topo.combinedCalculatedAcres > 0);
assert.equal(topo.honesty.calculatedAcres, "Calculated");

// Overlap case
const c = {
  ...b,
  propId: "3",
  geometry: {
    type: "Polygon" as const,
    coordinates: [
      [
        [-94.995, 30.7],
        [-94.985, 30.7],
        [-94.985, 30.71],
        [-94.995, 30.71],
        [-94.995, 30.7],
      ],
    ],
  },
};
const overlap = analyzeSubdivideTopology([a, c]);
assert.equal(overlap.flags.overlapsDetected, true);
assert.equal(overlap.combinedCalculatedAcres, null);
assert.equal(overlap.honesty.calculatedAcres, "Unresolved");

// Optional: parse a real NLCD TIFF if present from prior probe
const tiffPath = "/tmp/nlcd2.tif";
try {
  const buf = readFileSync(tiffPath);
  const v = readTiffUint8Center(buf);
  assert.ok(v == null || (v >= 0 && v <= 255));
} catch {
  /* optional */
}

// Routes exist
const root = join(process.cwd());
for (const rel of [
  "src/app/api/shi/subdivide/atlas14/route.ts",
  "src/app/api/shi/subdivide/soils/route.ts",
  "src/app/api/shi/subdivide/nlcd/route.ts",
  "src/app/api/shi/subdivide/topology/route.ts",
]) {
  const src = readFileSync(join(root, rel), "utf8");
  assert.match(src, /requireStoryPro/);
  assert.doesNotMatch(src, /native-ios/);
}

console.log("test-subdivide-wiring: ok");
