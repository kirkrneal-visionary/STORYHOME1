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
  ACCOUNT_REVEAL_EDGE_OPEN_PX,
  ACCOUNT_REVEAL_OPEN_FRACTION,
  ACCOUNT_REVEAL_OPEN_THRESHOLD,
  ACCOUNT_REVEAL_RADIUS_PX,
  ACCOUNT_REVEAL_SETTLE_S,
  clamp01,
  isAccountRevealEdgeStart,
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

assert.equal(ACCOUNT_REVEAL_EDGE_OPEN_PX, 36);
assert.ok(ACCOUNT_REVEAL_EDGE_LOCK_PX >= 8 && ACCOUNT_REVEAL_EDGE_LOCK_PX <= 20);
assert.ok(
  ACCOUNT_REVEAL_OPEN_THRESHOLD >= 0.25 && ACCOUNT_REVEAL_OPEN_THRESHOLD <= 0.5,
);
assert.equal(isAccountRevealEdgeStart(0), true);
assert.equal(isAccountRevealEdgeStart(36), true);
assert.equal(isAccountRevealEdgeStart(37), false);
assert.equal(isAccountRevealEdgeStart(-1), false);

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

const layout = read("src/app/layout.tsx");
assert.match(layout, /AccountRevealShell/);

const nav = read("src/components/GlobalNav.tsx");
assert.match(nav, /open-account-reveal/);
assert.match(nav, /Open account menu/);
assert.match(nav, /useAccountRevealOptional/);
assert.doesNotMatch(nav, /FederatedNavDrawer/);
assert.doesNotMatch(nav, /Open network menu/);
assert.match(nav, /xl:hidden/);

const shell = read("src/components/nav/AccountRevealShell.tsx");
assert.match(shell, /data-account-reveal-surface/);
assert.match(shell, /data-account-reveal-dim/);
assert.match(shell, /data-account-reveal-edge/);
assert.match(shell, /touchAction:\s*"none"/);
assert.match(shell, /h-dvh/);
assert.match(shell, /overflow-y-auto/);
assert.match(shell, /AccountRevealMenu/);

const menu = read("src/components/nav/AccountRevealMenu.tsx");
assert.match(menu, /buildAccountRevealDestinations/);
assert.match(menu, /Settings and support/);
assert.match(menu, /xl:hidden/);
assert.match(menu, /swipe left or tap the exposed strip/i);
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
assert.match(networks, /Study Vault/);
assert.match(networks, /id:\s*"vault"/);

const haptic = read("src/lib/feedback/soft-haptic.ts");
assert.match(haptic, /softSettleHaptic/);
assert.match(haptic, /SETTLE_COOLDOWN_MS/);
assert.doesNotMatch(haptic, /vibrate\(100/);

const provider = read("src/components/nav/AccountRevealProvider.tsx");
assert.match(provider, /softSettleHaptic/);
assert.match(provider, /data-account-reveal/);
assert.match(provider, /reducedMotion/);
assert.match(provider, /isAccountRevealEdgeStart/);
assert.match(provider, /shouldOpenReveal/);
assert.match(provider, /ACCOUNT_REVEAL_EDGE_OPEN_PX/);
assert.match(provider, /capture:\s*true/);
assert.match(provider, /preventDefault/);
assert.match(provider, /data-account-reveal", "edge"/);
assert.doesNotMatch(provider, /playStorySound|data-story-sound/);

const swipe = read("src/components/motion/SwipeBack.tsx");
assert.match(swipe, /data-account-reveal/);

const css = read("src/app/globals.css");
assert.match(css, /\.story-account-reveal-surface/);
assert.match(css, /\.story-account-reveal-menu/);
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
