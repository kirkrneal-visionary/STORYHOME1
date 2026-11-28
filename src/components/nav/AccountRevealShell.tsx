"use client";

import { Suspense, type ReactNode } from "react";
import {
  AccountRevealProvider,
  useAccountReveal,
} from "@/components/nav/AccountRevealProvider";
import { AccountRevealMenu } from "@/components/nav/AccountRevealMenu";

/**
 * Root container: menu under + main surface that slides as one unit
 * (header, page, floating controls, bottom dock).
 *
 * Scroll owner is the surface (viewport-tall). Fixed header/dock stay
 * anchored to that viewport so content scrolls behind the dock; the whole
 * surface still translates horizontally for the reveal. No gesture overlay —
 * open-start is handled by capture listeners (33% zone).
 */
export function AccountRevealShell({ children }: { children: ReactNode }) {
  return (
    <AccountRevealProvider>
      <AccountRevealShellInner>{children}</AccountRevealShellInner>
    </AccountRevealProvider>
  );
}

function AccountRevealShellInner({ children }: { children: ReactNode }) {
  const {
    progress,
    open,
    dragging,
    closeReveal,
    surfaceHandlers,
    surfaceStyle,
    dimOpacity,
    reducedMotion,
  } = useAccountReveal();

  return (
    <div className="story-account-reveal-root relative h-dvh w-full overflow-hidden">
      <Suspense fallback={null}>
        <AccountRevealMenu />
      </Suspense>

      <div
        data-account-reveal-surface
        className="story-account-reveal-surface relative z-[50] h-dvh max-h-dvh w-full overflow-y-auto overscroll-y-contain bg-[var(--background)]"
        style={surfaceStyle}
        {...surfaceHandlers}
      >
        {children}

        {/* Dim + tap-to-close on the exposed strip / covered content (no blur) */}
        {progress > 0.001 ? (
          <button
            type="button"
            aria-label="Close account menu"
            tabIndex={open ? 0 : -1}
            data-account-reveal-dim
            className="story-account-reveal-dim absolute inset-0 z-[80] xl:hidden"
            style={{
              opacity: dimOpacity,
              pointerEvents: progress > 0.15 ? "auto" : "none",
              background: "#000",
              border: "none",
              borderRadius: "inherit",
              transition:
                dragging || reducedMotion
                  ? "none"
                  : "opacity 0.3s cubic-bezier(0.22, 1.05, 0.36, 1)",
            }}
            onClick={closeReveal}
          />
        ) : null}
      </div>
    </div>
  );
}
