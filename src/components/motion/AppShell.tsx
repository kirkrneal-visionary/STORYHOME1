"use client";

import { RouteTransition } from "@/components/motion/RouteTransition";
import { SwipeBack } from "@/components/motion/SwipeBack";

/**
 * Persistent application content shell.
 * Footer stays with page content in the reveal scroll pane (root layout).
 * GlobalNav is chrome outside that pane so the dock stays viewport-anchored
 * while the whole surface still slides for the account reveal.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="story-app-shell relative flex min-h-0 w-full flex-1 flex-col">
      <SwipeBack />
      <RouteTransition>{children}</RouteTransition>
    </div>
  );
}
