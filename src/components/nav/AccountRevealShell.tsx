"use client";

import { Suspense, type ReactNode } from "react";
import {
  AccountRevealProvider,
  useAccountReveal,
} from "@/components/nav/AccountRevealProvider";
import { AccountRevealMenu } from "@/components/nav/AccountRevealMenu";
import { ACCOUNT_REVEAL_EDGE_OPEN_PX } from "@/lib/navigation/account-reveal";

/**
 * Root container: menu under + main surface that slides as one unit
 * (header, page, floating controls, bottom dock).
 *
 * Surface is viewport-tall with internal scroll so `position: fixed` chrome
 * stays floating (not buried at the document footer) and still translates
 * with the page when the reveal opens.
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

  const closed = progress <= 0.001;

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

        {/*
          Left-edge gesture lane — touch-action:none so Home/page scroll cannot
          claim the strip before the reveal locks. Fixed to the surface (viewport
          panel) so it does not scroll away. Below header z-50 so avatar taps
          still work. Removed while open (dim owns close).
        */}
        {closed ? (
          <div
            aria-hidden
            data-account-reveal-edge
            className="pointer-events-auto fixed inset-y-0 left-0 z-40 xl:hidden"
            style={{
              width: ACCOUNT_REVEAL_EDGE_OPEN_PX,
              touchAction: "none",
            }}
          />
        ) : null}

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
