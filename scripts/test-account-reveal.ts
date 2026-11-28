/**
 * Account reveal drawer — X-style left reveal armor.
 * Isolated. No browser. No production data.
 * Run: node --experimental-strip-types scripts/test-account-reveal.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ACCOUNT_REVEAL_DIM_OPACITY,
  ACCOUNT_REVEAL_EDGE_LOCK_PX,
  ACCOUNT_REVEAL_NARROW_EDGE_PX,
  ACCOUNT_REVEAL_OPEN_FRACTION,
  ACCOUNT_REVEAL_OPEN_START_FRACTION,
  ACCOUNT_REVEAL_OPEN_THRESHOLD,
  ACCOUNT_REVEAL_RADIUS_PX,
  ACCOUNT_REVEAL_SETTLE_S,
  accountRevealOpenStartPx,
  clamp01,
  isAccountRevealConflictTarget,
  isAccountRevealEdgeStart,
  isAccountRevealOpenStart,
  revealDimOpacity,
  revealRadiusPx,
  revealTranslatePx,
  shouldCloseReveal,
  shouldOpenReveal,
} from "../src/lib/navigation/account-reveal.ts";

const root = process.cwd();
const read = (rel: string) => readFileSync(join(root, rel), "utf8");

assert.equal(ACCOUNT_REVEAL_OPEN_FRACTION, 0.8);
assert.equal(ACCOUNT_REVEAL_RADIUS_PX, 32);
assert.ok(ACCOUNT_REVEAL_SETTLE_S <= 0.36 && ACCOUNT_REVEAL_SETTLE_S >= 0.28);
assert.ok(ACCOUNT_REVEAL_DIM_OPACITY > 0.2 && ACCOUNT_REVEAL_DIM_OPACITY < 0.55);
assert.equal(ACCOUNT_REVEAL_OPEN_START_FRACTION, 0.33);
assert.equal(ACCOUNT_REVEAL_NARROW_EDGE_PX, 28);
assert.equal(accountRevealOpenStartPx(390), 390 * 0.33);

assert.equal(clamp01(-1), 0);
assert.equal(clamp01(2), 1);
assert.equal(revealTranslatePx(1, 390), 390 * 0.8);
assert.equal(revealRadiusPx(0), 0);
assert.equal(revealRadiusPx(1), 32);
assert.equal(revealDimOpacity(0), 0);
assert.equal(revealDimOpacity(1), ACCOUNT_REVEAL_DIM_OPACITY);

assert.equal(
  shouldCloseReveal({
    progress: 1,
    dx: -200,
    velocityPxPerMs: 0,
    viewportWidth: 390,
  }),
  true,
);
assert.equal(
  shouldCloseReveal({
    progress: 1,
    dx: -10,
    velocityPxPerMs: 0,
    viewportWidth: 390,
  }),
  false,
);
assert.equal(
  shouldCloseReveal({
    progress: 1,
    dx: -20,
    velocityPxPerMs: -0.6,
    viewportWidth: 390,
  }),
  true,
);

assert.ok(ACCOUNT_REVEAL_EDGE_LOCK_PX >= 8 && ACCOUNT_REVEAL_EDGE_LOCK_PX <= 20);
assert.ok(
  ACCOUNT_REVEAL_OPEN_THRESHOLD >= 0.25 && ACCOUNT_REVEAL_OPEN_THRESHOLD <= 0.5,
);

// Ordinary page: leftmost 33% of usable width is the start region.
assert.equal(
  isAccountRevealOpenStart({
    clientX: 0,
    viewportWidth: 390,
    conflict: false,
    continuumEdgeOwns: false,
  }),
  true,
);
assert.equal(
  isAccountRevealOpenStart({
    clientX: Math.floor(390 * 0.33),
    viewportWidth: 390,
    conflict: false,
    continuumEdgeOwns: false,
  }),
  true,
);
assert.equal(
  isAccountRevealOpenStart({
    clientX: Math.floor(390 * 0.33) + 1,
    viewportWidth: 390,
    conflict: false,
    continuumEdgeOwns: false,
  }),
  false,
);

// Conflict surface: only narrow edge (avatar still opens separately).
assert.equal(
  isAccountRevealOpenStart({
    clientX: 20,
    viewportWidth: 390,
    conflict: true,
    continuumEdgeOwns: false,
  }),
  true,
);
assert.equal(
  isAccountRevealOpenStart({
    clientX: 80,
    viewportWidth: 390,
    conflict: true,
    continuumEdgeOwns: false,
  }),
  false,
);

// Continuum / iOS-back owns the narrow left strip on deep routes.
assert.equal(
  isAccountRevealOpenStart({
    clientX: 10,
    viewportWidth: 390,
    conflict: false,
    continuumEdgeOwns: true,
  }),
  false,
);
assert.equal(
  isAccountRevealOpenStart({
    clientX: 80,
    viewportWidth: 390,
    conflict: false,
    continuumEdgeOwns: true,
  }),
  true,
);

assert.equal(isAccountRevealEdgeStart(0), true);
assert.equal(isAccountRevealEdgeStart(28), true);
assert.equal(isAccountRevealEdgeStart(29), false);

assert.equal(
  shouldOpenReveal({
    progress: 0,
    dx: 200,
    velocityPxPerMs: 0,
    viewportWidth: 390,
  }),
  true,
);
assert.equal(
  shouldOpenReveal({
    progress: 0,
    dx: 20,
    velocityPxPerMs: 0,
    viewportWidth: 390,
  }),
  false,
);
assert.equal(
  shouldOpenReveal({
    progress: 0,
    dx: 30,
    velocityPxPerMs: 0.6,
    viewportWidth: 390,
  }),
  true,
);

// Conflict helper is structural (Element.closest) — null target is safe.
assert.equal(isAccountRevealConflictTarget(null), false);

const layout = read("src/app/layout.tsx");
assert.match(layout, /AccountRevealShell/);

const nav = read("src/components/GlobalNav.tsx");
assert.match(nav, /open-account-reveal/);
assert.match(nav, /Open account menu/);
assert.match(nav, /useAccountRevealOptional/);
assert.match(nav, /story-account-reveal-trigger/);
assert.match(nav, /\.blur\(\)/);
assert.doesNotMatch(nav, /FederatedNavDrawer/);
assert.doesNotMatch(nav, /Open network menu/);
assert.match(nav, /xl:hidden/);

const shell = read("src/components/nav/AccountRevealShell.tsx");
assert.match(shell, /data-account-reveal-surface/);
assert.match(shell, /data-account-reveal-scroll/);
assert.match(shell, /data-account-reveal-dim/);
assert.match(shell, /h-dvh/);
assert.match(shell, /chrome/);
assert.match(shell, /overflow-y-auto/);
assert.match(shell, /AccountRevealMenu/);
assert.doesNotMatch(shell, /data-account-reveal-edge/);
assert.doesNotMatch(shell, /touchAction:\s*"none"/);
/* Transform surface must not be the vertical scroll owner (fixed chrome bug). */
assert.match(
  shell,
  /data-account-reveal-surface[\s\S]*?overflow-hidden[\s\S]*?data-account-reveal-scroll/,
);

const layoutShell = read("src/app/layout.tsx");
assert.match(layoutShell, /AccountRevealShell\s+chrome=\{/);
assert.match(layoutShell, /chrome=\{<GlobalNav\s*\/>\}/);

const menu = read("src/components/nav/AccountRevealMenu.tsx");
assert.match(menu, /buildAccountRevealDestinations/);
assert.match(menu, /Settings and support/);
assert.match(menu, /xl:hidden/);
assert.match(menu, /swipe left or tap the exposed strip/i);
assert.match(menu, /tabIndex=\{-1\}/);
assert.doesNotMatch(menu, /Close account menu/);
assert.doesNotMatch(menu, /close-account-reveal/);
assert.doesNotMatch(menu, /GhostExamplesControl|Animated search examples/);
assert.doesNotMatch(menu, /map layers|Toolbox|Measure/);

const dest = read("src/lib/navigation/account-reveal-destinations.ts");
assert.match(dest, /mayUseStoryPro/);
assert.match(dest, /mayManageBrokerage/);
assert.match(dest, /Story Pro/);
assert.match(dest, /id:\s*"home"/);
assert.match(dest, /label:\s*"Home"/);
assert.match(dest, /label: "Settings"/);
assert.match(dest, /label: "Contact"/);
assert.match(dest, /label: "Accessibility"/);
assert.match(dest, /archie\.modules/);
assert.doesNotMatch(dest, /Subscription|Creator Studio|Grok Bot/);
const networks = read("src/lib/navigation/networks.ts");
assert.match(networks, /Market Study/);
assert.doesNotMatch(networks, /label: "Study Vault"/);
assert.doesNotMatch(networks, /label: "Farms"/);
assert.match(networks, /label: "Prospect"/);
assert.match(networks, /id:\s*"market-study"/);

const haptic = read("src/lib/feedback/soft-haptic.ts");
assert.match(haptic, /softSettleHaptic/);
assert.match(haptic, /SETTLE_COOLDOWN_MS/);
assert.doesNotMatch(haptic, /vibrate\(100/);

const provider = read("src/components/nav/AccountRevealProvider.tsx");
assert.match(provider, /softSettleHaptic/);
assert.match(provider, /data-account-reveal/);
assert.match(provider, /reducedMotion/);
assert.match(provider, /isAccountRevealOpenStart/);
assert.match(provider, /isAccountRevealConflictTarget/);
assert.match(provider, /shouldOpenReveal/);
assert.match(provider, /ACCOUNT_REVEAL_NARROW_EDGE_PX/);
assert.match(provider, /routeDepth/);
assert.match(provider, /capture:\s*true/);
assert.match(provider, /preventDefault/);
assert.match(provider, /data-account-reveal", "edge"/);
assert.doesNotMatch(provider, /playStorySound|data-story-sound/);

const swipe = read("src/components/motion/SwipeBack.tsx");
assert.match(swipe, /data-account-reveal/);

const css = read("src/app/globals.css");
assert.match(css, /\.story-account-reveal-surface/);
assert.match(css, /\.story-account-reveal-menu/);
assert.match(css, /\.story-account-reveal-trigger/);
assert.match(css, /scrollbar-width:\s*none/);
assert.match(
  css,
  /html\[data-account-reveal="open"\] \.story-account-reveal-surface/,
);
assert.match(
  css,
  /html\[data-account-reveal="busy"\] \.story-account-reveal-surface/,
);

const stub = read("src/components/nav/FederatedNavDrawer.tsx");
assert.match(stub, /xl:hidden/);
assert.match(stub, /return null/);

console.log("account-reveal: ok");
