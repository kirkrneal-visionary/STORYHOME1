/**
 * Research Workspace armor — map-first room, same data wiring.
 * Run: node scripts/test-research-workspace.mjs
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const read = (rel) => readFileSync(join(root, rel), "utf8");

const ws = read("src/lib/shi/research-workspace.ts");
assert.match(ws, /research-workspace-v2/);
assert.match(ws, /collapsed/);
assert.match(ws, /peek/);
assert.match(ws, /expanded/);
assert.match(ws, /full/);
assert.doesNotMatch(ws, /"half"/);
assert.match(ws, /WORKSPACE_DRAWER_MIN_PX/);
assert.match(ws, /snapFromRelease/);
assert.match(ws, /workspaceLayout/);
assert.match(ws, /writeWorkspaceSnapshot/);
assert.match(ws, /sheetSnapAfterSelect/);
assert.match(ws, /sheetSnapAfterDraw/);
assert.match(ws, /defaultMapToolGroup/);

const view = read(
  "src/components/broker/intelligence/PropertyIntelligenceView.tsx",
);
assert.match(view, /data-research-workspace/);
assert.match(view, /data-workspace-layout/);
assert.match(view, /data-map-pane/);
assert.match(view, /ShiResearchPanelHost/);
assert.match(view, /ShiWorkspaceBar/);
assert.match(view, /data-workspace-search/);
assert.match(view, /sheetCompact/);
assert.match(view, /data-sheet-detail/);
assert.match(view, /shiSearch/);
assert.doesNotMatch(view, /Open study/);
assert.doesNotMatch(
  view,
  /setSearchOpen\(\(v\) => !v\);\s*setSheetSnap\("expanded"\)/,
);
assert.match(view, /shiAnalyzeArea/);
assert.match(view, /shiAddProspect/);
assert.match(view, /ShiResearchAccessDesk/);
assert.match(view, /ShiMarketFramesPanel/);
assert.match(view, /ShiCountyChangeFeed/);
assert.match(view, /MultifamilyRead/);
assert.match(view, /Find Strongest Sites|onFindStrongest/);
assert.match(view, /canDrawFrames/);
assert.match(view, /expandedMap/);
assert.match(view, /onToggleExpandedMap/);
assert.match(view, /onViewChange/);
assert.match(view, /data-property-identity/);
assert.doesNotMatch(view, /FIND THE GROUND BEHIND THE DOORS/);
assert.doesNotMatch(view, /xl:grid-cols-\[280px_minmax\(0,1fr\)_340px\]/);

const bar = read(
  "src/components/broker/intelligence/ShiWorkspaceBar.tsx",
);
assert.match(bar, /data-workspace-bar/);
assert.match(bar, /data-workspace-exit/);
assert.match(bar, /data-map-expand-toggle/);
assert.match(bar, /showExpand/);
assert.match(bar, /Search property or area/);
assert.match(bar, /h-11/);
assert.match(bar, /absolute inset-x-0 top-0/);
assert.doesNotMatch(bar, /border-b border-hairline bg-\[color-mix/);

const sheet = read(
  "src/components/broker/intelligence/ShiResearchBottomSheet.tsx",
);
assert.match(sheet, /data-intelligence-sheet/);
assert.match(sheet, /data-sheet-handle/);
assert.match(sheet, /data-sheet-drag/);
assert.match(sheet, /snapFromRelease/);
assert.match(sheet, /visualViewport/);
assert.match(sheet, /setPointerCapture/);
assert.match(sheet, /addEventListener\("pointermove"/);
assert.doesNotMatch(sheet, /onBodyPointerDown/);

const drawer = read(
  "src/components/broker/intelligence/ShiResearchDesktopDrawer.tsx",
);
assert.match(drawer, /data-intelligence-drawer/);
assert.match(drawer, /data-drawer-collapse/);
assert.match(drawer, /ShiResearchPanelHost/);

const frames = read(
  "src/components/broker/intelligence/ShiMarketFramesPanel.tsx",
);
assert.match(frames, /grid-cols-1/);
assert.doesNotMatch(frames, /lg:grid-cols-\[minmax\(220px/);
assert.doesNotMatch(frames, /xl:grid-cols-6/);

const workspace = read(
  "src/components/broker/intelligence/ShiWorkspace.tsx",
);
assert.match(workspace, /inLiveWorkspace/);
assert.match(workspace, /dataset.researchLive/);
assert.doesNotMatch(workspace, /ShiResearchModeSelector/);
assert.match(workspace, /PropertyIntelligenceView/);
assert.match(workspace, /ShiMarketStudyView/);

const css = read("src/app/globals.css");
assert.match(css, /--story-workspace-top/);
assert.match(css, /\[data-research-workspace\]/);
assert.match(css, /data-research-live/);
assert.match(css, /data-workspace-stage/);
assert.match(css, /data-map-pane/);
assert.match(css, /data-map-expanded/);
assert.match(css, /flex-direction: column/);
assert.match(css, /html\[data-research-live\] \.story-route-page/);
assert.match(css, /will-change: auto/);
assert.match(css, /data-workspace-layout="sheet"/);
assert.match(css, /top: 0 !important/);
assert.match(css, /border-radius: 0 !important/);
assert.match(css, /story-bottom-dock/);
assert.match(css, /display: none !important/);
assert.match(css, /--workspace-bar-h/);
assert.match(css, /safe-area-inset-top/);
assert.match(css, /data-map-bottom-chrome/);
assert.match(css, /data-map-hint-kind="idle"/);
assert.match(css, /data-sheet-snap="peek"/);
assert.match(css, /--sheet-h: 26vh/);
assert.match(css, /calc\(100% - 7\.25rem\)/);
assert.match(css, /\[data-intelligence-drawer\] \[data-sheet-body\]/);
assert.match(css, /overflow-x: hidden/);
assert.doesNotMatch(css, /top: 5\.35rem/);
assert.doesNotMatch(css, /5\.75rem/);
assert.match(view, /dataset.workspaceLayout/);
assert.match(view, /data-workspace-stage/);
assert.match(view, /data-sheet-snap/);

const map = read("src/components/broker/intelligence/ShiResearchMap.tsx");
assert.match(map, /rectangle/);
assert.match(map, /freehand/);
assert.match(map, /radius/);
assert.match(map, /data-map-toolbox/);
assert.match(map, /data-map-tool="hand"/);
assert.match(map, /data-map-tool="measure"/);
assert.match(map, /data-map-tool="draw"/);
assert.match(map, /data-map-tool="subdivide"/);
assert.doesNotMatch(map, /data-map-lidar-cut/);
assert.match(map, /data-map-measure-undo/);
assert.match(map, /data-map-measure-redo/);
assert.match(map, /data-map-measure-clear/);
assert.match(map, /data-map-measure-dist-unit/);
assert.match(map, /data-map-measure-area-unit/);
assert.doesNotMatch(map, /CadOverlayControl/);
assert.doesNotMatch(map, /CAD layers/);
assert.match(map, /data-map-locate/);
assert.match(map, /data-map-draw-tools/);
assert.match(map, /data-map-basemap/);
assert.match(map, /data-map-lidar/);
assert.match(map, /data-map-bottom-chrome/);
assert.match(map, /data-map-mode="2d"/);
assert.match(map, /data-map-mode="3d"/);
assert.match(css, /display-mode: standalone/);
assert.match(css, /\[data-shi-map\] \.story-glass/);
assert.match(map, /data-map-hint-kind/);
assert.doesNotMatch(map, /top-\[4\.5rem\]/);
assert.match(map, /resize: \(\) =>/);
assert.match(map, /onViewChange/);
assert.match(map, /moveend/);
assert.match(map, /rounded-none border-0/);
assert.doesNotMatch(map, /xl:right-\[min\(26rem/);

const nav = read("src/components/GlobalNav.tsx");
assert.match(nav, /xl:hidden/);
assert.match(nav, /xl:flex/);
assert.match(nav, /overflow-hidden/);

const footer = read("src/components/Footer.tsx");
assert.match(footer, /\/portal\/intelligence/);

const pkg = read("package.json");
assert.match(pkg, /test:research-workspace/);

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-workspace-math.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `workspace-math\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-lidar.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-lidar\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-terrain.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-terrain\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-map-engine.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-map-engine\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-phone-chrome.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-phone-chrome\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    ["scripts/test-archie-research-destinations.mjs"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(
    r.status,
    0,
    `archie-research-destinations\n${r.stdout}\n${r.stderr}`,
  );
}

{
  const r = spawnSync(
    process.execPath,
    ["--experimental-strip-types", "scripts/test-research-map-paint.ts"],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-map-paint\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(
    process.execPath,
    [
      "--import",
      "./scripts/story-ts-alias.mjs",
      "--experimental-strip-types",
      "scripts/test-research-imagery.ts",
    ],
    { cwd: root, encoding: "utf8" },
  );
  assert.equal(r.status, 0, `research-imagery\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(process.execPath, ["scripts/test-research-modes.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, `research-modes\n${r.stdout}\n${r.stderr}`);
}

{
  const r = spawnSync(process.execPath, ["scripts/test-multifamily.mjs"], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(r.status, 0, `multifamily\n${r.stdout}\n${r.stderr}`);
}

console.log("research-workspace armor: ok");
