/**
 * Soft settle haptic — facade for web + optional Capacitor Haptics.
 * Fire once when a surface fully opens OR fully closes.
 * No continuous drag vibrate. Silent when unavailable / reduced motion.
 */

type HapticsPlugin = {
  impact?: (opts: { style: string }) => Promise<void> | void;
  selectionChanged?: () => Promise<void> | void;
};

function capacitorHaptics(): HapticsPlugin | null {
  if (typeof window === "undefined") return null;
  const cap = (
    window as Window & {
      Capacitor?: { Plugins?: { Haptics?: HapticsPlugin } };
    }
  ).Capacitor;
  return cap?.Plugins?.Haptics ?? null;
}

let lastSettleAt = 0;
const SETTLE_COOLDOWN_MS = 280;

/**
 * Soft impact when a reveal settles fully open or fully closed.
 * Dedupes rapid reverse-threshold multi-fires.
 */
export function softSettleHaptic(opts?: { reducedMotion?: boolean }): void {
  if (opts?.reducedMotion) return;
  const now = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (now - lastSettleAt < SETTLE_COOLDOWN_MS) return;
  lastSettleAt = now;

  const plugin = capacitorHaptics();
  if (plugin?.impact) {
    try {
      void plugin.impact({ style: "Light" });
      return;
    } catch {
      /* fall through */
    }
  }

  // iOS WKWebView often ignores vibrate; keep as soft web fallback only.
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(8);
    }
  } catch {
    /* ignore */
  }
}
