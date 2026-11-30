import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  WORKSPACE_DRAWER_MIN_PX,
  defaultMapToolGroup,
  sheetSnapAfterDraw,
  sheetSnapAfterSelect,
} from "../src/lib/shi/research-workspace.ts";
import {
  mapChromeHiddenForSnap,
  toggleMapChromePanel,
} from "../src/lib/shi/research-destinations.ts";

assert.equal(sheetSnapAfterSelect("sheet", "peek"), "peek");
assert.equal(sheetSnapAfterSelect("sheet", "collapsed"), "peek");
assert.equal(sheetSnapAfterSelect("sheet", "expanded"), "expanded");
assert.equal(sheetSnapAfterSelect("drawer", "peek"), "expanded");
assert.equal(sheetSnapAfterDraw("sheet"), "peek");
assert.equal(sheetSnapAfterDraw("drawer"), "expanded");
assert.equal(defaultMapToolGroup(390), null);
assert.equal(defaultMapToolGroup(WORKSPACE_DRAWER_MIN_PX), "terrain");
assert.equal(mapChromeHiddenForSnap("full"), true);
assert.equal(mapChromeHiddenForSnap("peek"), false);
assert.equal(toggleMapChromePanel(null, "map"), "map");
assert.equal(toggleMapChromePanel("map", "map"), null);
assert.equal(toggleMapChromePanel("map", "tools"), "tools");

const root = process.cwd();
const map = readFileSync(
  join(root, "src/components/broker/intelligence/ShiResearchMap.tsx"),
  "utf8",
);
assert.match(map, /data-map-mode="2d"/);
assert.match(map, /data-map-mode="3d"/);
assert.match(map, /data-map-tools/);
assert.match(map, /setLidar3d\(false\)/);
assert.match(map, /setLidar3d\(true\)/);
assert.match(map, /setTerrainExpanded/);
assert.match(map, /data-map-chrome-dock/);
assert.match(map, /data-map-chrome="map"/);
assert.match(map, /data-map-chrome="tools"/);
assert.match(map, /data-map-toolbox/);
assert.match(map, /data-map-chrome-cluster/);
assert.match(map, /data-map-tool="hand"/);
assert.match(map, /data-map-tool="measure"/);
assert.match(map, /data-map-tool="draw"/);
assert.match(map, /data-map-tool="subdivide"/);
assert.match(map, /data-map-locate/);
assert.doesNotMatch(map, /data-map-lidar-cut/);
assert.match(map, /data-map-measure-undo/);
assert.match(map, /data-map-measure-redo/);
assert.match(map, /data-map-measure-clear/);
assert.doesNotMatch(map, /CadOverlayControl/);
assert.match(map, /pitch: 0/);
assert.doesNotMatch(map, /lidar3d \? "3D" : "2D"/);

const factory = readFileSync(
  join(root, "src/lib/shi/create-research-map.ts"),
  "utf8",
);
assert.match(factory, /pitch: 0/);
assert.match(factory, /bearing: 0/);

const css = readFileSync(join(root, "src/app/globals.css"), "utf8");
assert.match(css, /display-mode: standalone/);
assert.match(css, /max-width: 1079px/);
assert.match(css, /data-map-chrome-dock/);

const view = readFileSync(
  join(root, "src/components/broker/intelligence/PropertyIntelligenceView.tsx"),
  "utf8",
);
assert.match(view, /sheetSnapAfterSelect/);
assert.match(view, /sheetSnapAfterDraw/);
assert.match(view, /ShiResearchDestinationNav/);
assert.match(view, /data-research-destination-panel/);
assert.match(view, /chromeHidden/);
assert.match(view, /data-research-subdivide-panel/);
assert.match(view, /onSubdivideDeskChange/);

console.log("research-phone-chrome: ok");
