"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { useMotionOptional } from "@/components/motion/MotionProvider";
import { softSettleHaptic } from "@/lib/feedback/soft-haptic";
import {
  ACCOUNT_REVEAL_EASE,
  ACCOUNT_REVEAL_OPEN_FRACTION,
  ACCOUNT_REVEAL_SETTLE_S,
  ACCOUNT_REVEAL_VERTICAL_CANCEL_PX,
  clamp01,
  revealDimOpacity,
  revealRadiusPx,
  revealTranslatePx,
  shouldCloseReveal,
} from "@/lib/navigation/account-reveal";

type AccountRevealContextValue = {
  open: boolean;
  progress: number;
  /** True while a finger is dragging the open surface. */
  dragging: boolean;
  openReveal: () => void;
  closeReveal: () => void;
  toggleReveal: () => void;
  /** Bind to the sliding surface for drag-to-close. */
  surfaceHandlers: {
    onTouchStart: (e: React.TouchEvent) => void;
    onTouchMove: (e: React.TouchEvent) => void;
    onTouchEnd: (e: React.TouchEvent) => void;
    onTouchCancel: (e: React.TouchEvent) => void;
  };
  surfaceStyle: React.CSSProperties;
  dimOpacity: number;
  reducedMotion: boolean;
};

const AccountRevealContext = createContext<AccountRevealContextValue | null>(
  null,
);

export function useAccountReveal(): AccountRevealContextValue {
  const ctx = useContext(AccountRevealContext);
  if (!ctx) {
    throw new Error("useAccountReveal must be used within AccountRevealProvider");
  }
  return ctx;
}

export function useAccountRevealOptional(): AccountRevealContextValue | null {
  return useContext(AccountRevealContext);
}

function viewportWidth(): number {
  if (typeof window === "undefined") return 390;
  return window.innerWidth || 390;
}

/**
 * Root-level X-style account reveal state + drag physics.
 * Keeps main screen mounted; animates translate + radius + dim together.
 */
export function AccountRevealProvider({ children }: { children: ReactNode }) {
  const motion = useMotionOptional();
  const pathname = usePathname();
  const reducedMotion = Boolean(motion?.reducedMotion);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const progressRef = useRef(0);
  const openRef = useRef(false);
  const settleTimer = useRef<number | null>(null);
  const lastSettled = useRef<0 | 1>(0);
  const pathRef = useRef(pathname);

  // Drag tracking
  const tracking = useRef(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const startProgress = useRef(0);
  const lastX = useRef(0);
  const lastT = useRef(0);
  const velocity = useRef(0);
  const animating = useRef(false);

  const setProgressBoth = useCallback((p: number) => {
    const next = clamp01(p);
    progressRef.current = next;
    openRef.current = next >= 0.999;
    setProgress(next);
  }, []);

  const clearSettleTimer = useCallback(() => {
    if (settleTimer.current != null) {
      window.clearTimeout(settleTimer.current);
      settleTimer.current = null;
    }
  }, []);

  const settleTo = useCallback(
    (target: 0 | 1) => {
      clearSettleTimer();
      animating.current = true;
      setDragging(false);

      if (reducedMotion) {
        setProgressBoth(target);
        animating.current = false;
        if (lastSettled.current !== target) {
          lastSettled.current = target;
          softSettleHaptic({ reducedMotion: true });
        }
        return;
      }

      setProgressBoth(target);
      const ms = ACCOUNT_REVEAL_SETTLE_S * 1000;
      settleTimer.current = window.setTimeout(() => {
        animating.current = false;
        settleTimer.current = null;
        if (lastSettled.current !== target) {
          lastSettled.current = target;
          softSettleHaptic({ reducedMotion: false });
        }
      }, ms);
    },
    [clearSettleTimer, reducedMotion, setProgressBoth],
  );

  const openReveal = useCallback(() => {
    if (openRef.current && progressRef.current >= 0.999) return;
    settleTo(1);
  }, [settleTo]);

  const closeReveal = useCallback(() => {
    if (!openRef.current && progressRef.current <= 0.001) return;
    settleTo(0);
  }, [settleTo]);

  const toggleReveal = useCallback(() => {
    if (openRef.current) closeReveal();
    else openReveal();
  }, [closeReveal, openReveal]);

  // Sync html data attr for CSS / SwipeBack gating
  useEffect(() => {
    const root = document.documentElement;
    if (progress > 0.001) {
      root.setAttribute("data-account-reveal", progress >= 0.999 ? "open" : "busy");
    } else {
      root.removeAttribute("data-account-reveal");
    }
    return () => {
      root.removeAttribute("data-account-reveal");
    };
  }, [progress]);

  // Route change closes without navigating as a side effect of open/close alone.
  useEffect(() => {
    if (pathRef.current === pathname) return;
    pathRef.current = pathname;
    if (progressRef.current > 0.001) {
      settleTo(0);
    }
  }, [pathname, settleTo]);

  // Escape closes
  useEffect(() => {
    if (progress < 0.5) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeReveal();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [progress, closeReveal]);

  // Block body scroll while open (surface still scrolls its own content)
  useEffect(() => {
    if (progress < 0.5) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [progress]);

  const onTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (progressRef.current < 0.05) return;
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      if (!t) return;
      // Don't steal from interactive controls inside the menu (menu is outside surface).
      tracking.current = true;
      startX.current = t.clientX;
      startY.current = t.clientY;
      startProgress.current = progressRef.current;
      lastX.current = t.clientX;
      lastT.current = performance.now();
      velocity.current = 0;
      clearSettleTimer();
      animating.current = false;
    },
    [clearSettleTimer],
  );

  const onTouchMove = useCallback(
    (e: React.TouchEvent) => {
      if (!tracking.current) return;
      const t = e.touches[0];
      if (!t) return;
      const dx = t.clientX - startX.current;
      const dy = Math.abs(t.clientY - startY.current);
      if (dy > ACCOUNT_REVEAL_VERTICAL_CANCEL_PX && dy > Math.abs(dx)) {
        tracking.current = false;
        setDragging(false);
        settleTo(startProgress.current >= 0.5 ? 1 : 0);
        return;
      }
      const now = performance.now();
      const dt = Math.max(1, now - lastT.current);
      velocity.current = (t.clientX - lastX.current) / dt;
      lastX.current = t.clientX;
      lastT.current = now;

      const openPx = revealTranslatePx(1, viewportWidth());
      const deltaProgress = openPx > 0 ? dx / openPx : 0;
      const next = clamp01(startProgress.current + deltaProgress);
      setDragging(true);
      setProgressBoth(next);
    },
    [setProgressBoth, settleTo],
  );

  const endDrag = useCallback(
    (e: React.TouchEvent) => {
      if (!tracking.current) return;
      tracking.current = false;
      const t = e.changedTouches[0];
      const dx = t ? t.clientX - startX.current : 0;
      const close = shouldCloseReveal({
        progress: startProgress.current,
        dx,
        velocityPxPerMs: velocity.current,
        viewportWidth: viewportWidth(),
      });
      settleTo(close ? 0 : 1);
    },
    [settleTo],
  );

  const surfaceHandlers = useMemo(
    () => ({
      onTouchStart,
      onTouchMove,
      onTouchEnd: endDrag,
      onTouchCancel: endDrag,
    }),
    [onTouchStart, onTouchMove, endDrag],
  );

  const radius = revealRadiusPx(progress);
  const dim = revealDimOpacity(progress);
  const open = progress >= 0.999;
  // vw-based translate keeps strip width correct across resize without measuring.
  const txVw = progress * ACCOUNT_REVEAL_OPEN_FRACTION * 100;

  const surfaceStyle = useMemo((): React.CSSProperties => {
    const useTransition = !dragging && !reducedMotion;
    return {
      transform: `translate3d(${txVw}vw,0,0)`,
      borderTopLeftRadius: `${radius}px`,
      borderBottomLeftRadius: `${radius}px`,
      transition: useTransition
        ? `transform ${ACCOUNT_REVEAL_SETTLE_S}s ${ACCOUNT_REVEAL_EASE}, border-radius ${ACCOUNT_REVEAL_SETTLE_S}s ${ACCOUNT_REVEAL_EASE}`
        : "none",
      willChange: progress > 0 ? "transform" : undefined,
    };
  }, [txVw, radius, dragging, reducedMotion, progress]);

  const value = useMemo<AccountRevealContextValue>(
    () => ({
      open,
      progress,
      dragging,
      openReveal,
      closeReveal,
      toggleReveal,
      surfaceHandlers,
      surfaceStyle,
      dimOpacity: dim,
      reducedMotion,
    }),
    [
      open,
      progress,
      dragging,
      openReveal,
      closeReveal,
      toggleReveal,
      surfaceHandlers,
      surfaceStyle,
      dim,
      reducedMotion,
    ],
  );

  return (
    <AccountRevealContext.Provider value={value}>
      {children}
    </AccountRevealContext.Provider>
  );
}
