/**
 * Account reveal drawer — X-style left reveal physics tokens.
 * Tuned against Kirk’s Nov 28 reference recording (~80% open, ~0.3s spring).
 */

/** Fraction of viewport width the surface translates when fully open. */
export const ACCOUNT_REVEAL_OPEN_FRACTION = 0.8;

/** Left-corner radius (px) of the sliding surface when fully open. */
export const ACCOUNT_REVEAL_RADIUS_PX = 32;

/** Dim overlay opacity on the sliding surface when fully open (no blur). */
export const ACCOUNT_REVEAL_DIM_OPACITY = 0.38;

/** Settling spring duration (seconds). */
export const ACCOUNT_REVEAL_SETTLE_S = 0.3;

/** Soft spring — restrained, not bouncy. */
export const ACCOUNT_REVEAL_EASE =
  "cubic-bezier(0.22, 1.05, 0.36, 1)" as const;

/** Commit close when dragged this fraction back toward closed. */
export const ACCOUNT_REVEAL_CLOSE_THRESHOLD = 0.45;

/** px/ms — decisive leftward flick closes. */
export const ACCOUNT_REVEAL_VELOCITY_CLOSE = 0.45;

/** Vertical cancel while dragging the open surface. */
export const ACCOUNT_REVEAL_VERTICAL_CANCEL_PX = 56;

/**
 * Swipe-open start region = leftmost fraction of usable width.
 * Start region only — not the open drawer width.
 */
export const ACCOUNT_REVEAL_OPEN_START_FRACTION = 0.33;

/**
 * Narrow left strip used when the touch lands on a conflict surface
 * (map / carousel / draw / slider) or when Continuum swipe-back owns the edge.
 * Matches Continuum `edgeWidthPx`.
 */
export const ACCOUNT_REVEAL_NARROW_EDGE_PX = 28;

/** @deprecated Prefer OPEN_START_FRACTION; kept as narrow-edge alias for armor. */
export const ACCOUNT_REVEAL_EDGE_OPEN_PX = ACCOUNT_REVEAL_NARROW_EDGE_PX;

/** Horizontal lock before open drag mutates progress (intentional swipe). */
export const ACCOUNT_REVEAL_EDGE_LOCK_PX = 12;

/** Commit open when dragged this fraction of the open width. */
export const ACCOUNT_REVEAL_OPEN_THRESHOLD = 0.35;

/** px/ms — decisive rightward flick opens. */
export const ACCOUNT_REVEAL_VELOCITY_OPEN = 0.45;

export type AccountRevealProgress = number; // 0 closed … 1 open

export function revealTranslatePx(
  progress: AccountRevealProgress,
  viewportWidth: number,
): number {
  const open = Math.max(0, viewportWidth) * ACCOUNT_REVEAL_OPEN_FRACTION;
  return clamp01(progress) * open;
}

export function revealRadiusPx(progress: AccountRevealProgress): number {
  return clamp01(progress) * ACCOUNT_REVEAL_RADIUS_PX;
}

export function revealDimOpacity(progress: AccountRevealProgress): number {
  return clamp01(progress) * ACCOUNT_REVEAL_DIM_OPACITY;
}

export function clamp01(n: number): number {
  if (n <= 0) return 0;
  if (n >= 1) return 1;
  return n;
}

/** Usable-width px for the ordinary-page open-start region (33%). */
export function accountRevealOpenStartPx(viewportWidth: number): number {
  return Math.max(0, viewportWidth) * ACCOUNT_REVEAL_OPEN_START_FRACTION;
}

/**
 * After a drag on the open surface: stay open or close.
 * dx is finger delta (negative = drag left toward close).
 */
export function shouldCloseReveal(opts: {
  progress: number;
  dx: number;
  velocityPxPerMs: number;
  viewportWidth: number;
}): boolean {
  const openPx = opts.viewportWidth * ACCOUNT_REVEAL_OPEN_FRACTION;
  if (openPx <= 0) return true;
  const draggedClosed = opts.dx < 0 ? -opts.dx / openPx : 0;
  const next = clamp01(opts.progress - draggedClosed);
  if (opts.velocityPxPerMs <= -ACCOUNT_REVEAL_VELOCITY_CLOSE) return true;
  if (opts.velocityPxPerMs >= ACCOUNT_REVEAL_VELOCITY_CLOSE) return false;
  return next <= ACCOUNT_REVEAL_CLOSE_THRESHOLD;
}

/**
 * After a left-start drag while closed: open or snap shut.
 * dx is finger delta (positive = drag right toward open).
 */
export function shouldOpenReveal(opts: {
  progress: number;
  dx: number;
  velocityPxPerMs: number;
  viewportWidth: number;
}): boolean {
  const openPx = opts.viewportWidth * ACCOUNT_REVEAL_OPEN_FRACTION;
  if (openPx <= 0) return false;
  const draggedOpen = opts.dx > 0 ? opts.dx / openPx : 0;
  const next = clamp01(opts.progress + draggedOpen);
  if (opts.velocityPxPerMs >= ACCOUNT_REVEAL_VELOCITY_OPEN) return true;
  if (opts.velocityPxPerMs <= -ACCOUNT_REVEAL_VELOCITY_OPEN) return false;
  return next >= ACCOUNT_REVEAL_OPEN_THRESHOLD;
}

/**
 * Maps, carousels, draw canvases, sliders — horizontal owners that beat
 * the wide open-start zone. Use avatar or narrow edge instead.
 */
export function isAccountRevealConflictTarget(
  target: EventTarget | null,
): boolean {
  // Armor runs in Node — avoid `instanceof Element` (DOM-only).
  const maybe = target as unknown as { closest?: (sel: string) => unknown };
  if (!target || typeof maybe.closest !== "function") {
    return false;
  }
  const el = maybe as { closest: (sel: string) => unknown };
  if (el.closest(".maplibregl-map, .mapboxgl-map, .leaflet-container")) {
    return true;
  }
  if (
    el.closest(
      "[data-map-canvas], [data-shi-map], [data-marketplace-map], [data-draw-map], [data-draw-tool]",
    )
  ) {
    return true;
  }
  if (el.closest('[role="slider"], input[type="range"]')) return true;
  if (
    el.closest(
      "[data-horizontal-scroll], .keen-slider, .carousel, [data-county-stories-row]",
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Whether a touch may begin an open-drag.
 * Ordinary pages: leftmost 33% of usable width.
 * Conflict surfaces / Continuum-back edge: narrow strip only (or avatar).
 */
export function isAccountRevealOpenStart(opts: {
  clientX: number;
  viewportWidth: number;
  conflict: boolean;
  /** Continuum swipe-back can own the leftmost narrow strip on deep routes. */
  continuumEdgeOwns: boolean;
  narrowEdgePx?: number;
  startFraction?: number;
}): boolean {
  const { clientX, viewportWidth, conflict, continuumEdgeOwns } = opts;
  if (clientX < 0) return false;
  const narrow = opts.narrowEdgePx ?? ACCOUNT_REVEAL_NARROW_EDGE_PX;
  const fraction = opts.startFraction ?? ACCOUNT_REVEAL_OPEN_START_FRACTION;
  const widePx = Math.max(0, viewportWidth) * fraction;

  if (conflict) {
    return clientX <= narrow;
  }
  if (continuumEdgeOwns && clientX <= narrow) {
    // Leave Continuum / iOS-back the exclusive left strip.
    return false;
  }
  return clientX <= widePx;
}

/** @deprecated Use isAccountRevealOpenStart — kept for narrow-edge checks. */
export function isAccountRevealEdgeStart(
  clientX: number,
  edgePx: number = ACCOUNT_REVEAL_NARROW_EDGE_PX,
): boolean {
  return clientX >= 0 && clientX <= edgePx;
}
