/**
 * Archie page tiles strip — no fixed ribbon; tiles stay on Prospects + Market Study.
 * Run: node scripts/test-archie-tiles-strip.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

assert.equal(
  existsSync(join(root, "src/components/nav/NetworkContextRibbon.tsx")),
  false,
  "NetworkContextRibbon must be removed",
);

const nav = read("src/components/GlobalNav.tsx");
assert.doesNotMatch(nav, /NetworkContextRibbon/);

const tiles = read(
  "src/components/broker/intelligence/ArchieModuleTiles.tsx",
);
assert.match(tiles, /data-archie-module-tiles/);
assert.match(tiles, /aria-label="Archie destinations"/);
assert.match(tiles, /grid-cols-3/);
assert.match(tiles, /min-h-11/);
assert.match(tiles, /data-archie-tile=\{tile\.dataId\}/);
assert.match(tiles, /label: "Research"/);
assert.match(tiles, /label: "Market Study"/);
assert.match(tiles, /label: "Prospect"/);
assert.doesNotMatch(tiles, /Farms/);
assert.doesNotMatch(tiles, /Study Vault/);
assert.doesNotMatch(tiles, /overflow-x-auto/);

const workspace = read("src/components/broker/intelligence/ShiWorkspace.tsx");
assert.match(workspace, /ArchieModuleTiles/);
assert.match(workspace, /!inLiveWorkspace/);
assert.match(workspace, /onSelect=\{\(id\) => selectSection\(id\)\}/);

const prospects = read(
  "src/components/broker/intelligence/ShiProspectsView.tsx",
);
assert.doesNotMatch(prospects, /data-archie-prospect-tiles/);

const portal = read("src/components/broker/BrokerPortal.tsx");
assert.match(portal, /story-safe-top\)\+0\.75rem/);
assert.doesNotMatch(portal, /story-archie-ribbon-h/);

const css = read("src/app/globals.css");
assert.match(css, /--story-archie-ribbon-h:\s*0px/);
assert.match(css, /--story-workspace-top:\s*var\(--story-safe-top\)/);
assert.doesNotMatch(
  css,
  /\[aria-label="Archie's Intelligence modules"\]/,
);

const networks = read("src/lib/navigation/networks.ts");
assert.match(networks, /ARCHIE_RIBBON_HEIGHT_PX = 0/);

console.log("archie-tiles-strip armor: ok");
