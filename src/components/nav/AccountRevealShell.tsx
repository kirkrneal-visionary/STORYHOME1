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
 * Transform and scroll must be different nodes. A transform on the same
 * element that scrolls makes `position: fixed` chrome ride with content
 * (dock stuck over County Stories). Surface transforms for the reveal;
 * an inner scroll pane owns vertical scroll; chrome stays a sibling so
 * the dock stays glued to the surface bottom + safe-area / vv inset.
 */
export function AccountRevealShell({
  children,
  chrome,
}: {
  children: ReactNode;
  /** Overlay chrome (header + bottom dock) — outside the scroll pane. */
  chrome?: ReactNode;
}) {
  return (
    <AccountRevealProvider>
      <AccountRevealShellInner chrome={chrome}>
        {children}
      </AccountRevealShellInner>
    </AccountRevealProvider>
  );
}

function AccountRevealShellInner({
  children,
  chrome,
}: {
  children: ReactNode;
  chrome?: ReactNode;
}) {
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
        className="story-account-reveal-surface relative z-[50] h-dvh max-h-dvh w-full overflow-hidden bg-[var(--background)]"
        style={surfaceStyle}
        {...surfaceHandlers}
      >
        <div
          data-account-reveal-scroll
          className="story-account-reveal-scroll absolute inset-0 overflow-y-auto overscroll-y-contain"
        >
          {children}
        </div>

        {chrome}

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
