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
 * Left-edge exclusive zone (px) for swipe-to-open.
 * Slightly wider than Continuum’s 28px so Home / tall pages stay reliable;
 * still edge-only so Research map pan is not stolen mid-canvas.
 */
export const ACCOUNT_REVEAL_EDGE_OPEN_PX = 36;

/** Horizontal lock before open drag mutates progress (avoids stealing map pan). */
export const ACCOUNT_REVEAL_EDGE_LOCK_PX = 10;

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
 * After a left-edge drag while closed: open or snap shut.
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

/** True when the touch began in the left-edge open strip. */
export function isAccountRevealEdgeStart(
  clientX: number,
  edgePx: number = ACCOUNT_REVEAL_EDGE_OPEN_PX,
): boolean {
  return clientX >= 0 && clientX <= edgePx;
}
