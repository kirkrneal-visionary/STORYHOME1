# Contract — Shared navigation

**Who / why:** Anyone moving between Home, Marketplace, Story Pro, Archie, Profile.

**Intended:** One deliberate tap starts one navigation. The whole control is the target.

## Preconditions

- Auth and Pro gates unchanged (`requireStoryPro`, `mayUseStoryPro`). Archie stays Pro-only.
- Seller routes still unmount `GlobalNav`.

## Primary dock (Home / Pro / Archie / Profile)

- **Input:** tap or keyboard on a dock cell
- **Source of truth:** `next/link` href. Active only from the real URL (`aria-current`)
- **Durable:** none (chrome only)
- **Success:** pending clears when the path changes; destination is usable
- **Snap / miss:** travel &gt; 10px is a scroll, not a navigation
- **Retry:** last tap wins. An older in-flight href must not look active
- **Refresh:** dock stays mounted in root layout except seller
- **Tests:** `scripts/test-nav-touch.ts`, `scripts/test-story-shell-nav.mjs`
- **Intentional hide:** Research live + sheet layout (`html[data-research-live][data-workspace-layout="sheet"]`) hides dock and header. Use the on-map workspace bar.

## Account reveal (phone / iOS)

- **Input:** avatar tap (logged-in) or menu tap (logged-out) in the overlay header; **or** swipe-right starting in the leftmost **33%** of usable width (start region only — not drawer width). No blocking gesture overlay. Avatar/menu still opens. Intentional horizontal lock before engage; taps and vertical scroll stay free until then.
- **Motion:** whole main surface (header + page + floating controls + bottom dock) slides right as one unit (~80% width, ~0.3s spring). Surface is viewport-tall and transforms only; an inner scroll pane owns vertical scroll; header/dock stay chrome siblings outside that pane so the dock stays anchored to the surface bottom + safe-area / `--story-vv-bottom` while content scrolls behind — never rides mid-page, duplicates, or jumps when the drawer opens. Left corners square→rounded; slight dim on the surface (no blur). Scrollbars hidden; natural scroll still works. Drag left or tap the exposed strip to close — no X control. One progress value drives translate + radius + dim (no reflow mid-drag). Reduce Motion → instant. Soft settle haptic only.
- **Open gesture:** capture-phase recognizer. Conflicts (maps, carousels / County Stories rail, draw map, sliders, Continuum / iOS-back edge) win — use avatar or the narrow ~28px edge instead of the full 33%. Continuum edge is left alone on deep routes until the reveal locks; then `data-account-reveal="edge"` so SwipeBack yields. Seller routes skipped. Phone/tablet only (`<1024`).
- **Menu:** one shared left drawer — profile/identity top; **Home** row always; role-gated destinations as icon rows; Settings/support near bottom. Preserves prior federated drawer destinations. Does not invent features or dump Archie map/toolbox controls. No automatic blue account outline on open (pointer blur + `:focus-visible` only); keyboard a11y focus kept.
- **State:** main screen stays mounted (map/research preserved). Opening/closing alone does not navigate. Soft settle haptic only (no drag vibrate; no double sound+haptic). No new borders/trim. Colors unchanged.
- **Tests:** `scripts/test-account-reveal.ts`
- Desktop (`xl+`) keeps the top-bar links; reveal is `xl:hidden`.

## Archie modules

No fixed Archie sub-menu / ribbon under the header. Page tiles on Prospects and Market Study: **Research · Market Study · Prospect** (`ArchieModuleTiles` in `ShiWorkspace`). Account reveal Archie cluster + `?section=` / `?mode=`. Same tap rules. Last module is sessionStorage only for chrome active state.

**Logo / dock Archie mark** always opens the Research map (`?researchMode=general`) — no research-mode stack. Old `?section=farms` / `?section=vault` redirect to Market Study.

## Header and viewport (Wave 2)

- Overlay header stays a light scrim — never a solid black band. Not a type-size change.
- Homepage only (`html:has([data-home-hero])`, so it holds from first paint): the header is clear over the hero and never blurred, per Kirk’s County Stories design. Reduced transparency keeps the solid fallback. Other pages are unchanged.
- Homepage hero sits on the plain dark page background (no photo, no shade, per Kirk). The headline is paper; on phones it scales with width (26–28px), stays two lines, and keeps its 3.5rem layout height so Search never moves.
- The hero is only as tall as its content: the headline, Search and the County Stories row sit together on every screen. Opening Filters pushes the row down.
- Draw map sits next to Filters with the same look (per Kirk). It opens a map in the Filters frame at the same size. One finger or the mouse draws a loop, two fingers zoom, Apply closes it. Search then puts the area in the results link (`area=`) and the results keep only listings inside it, with every filter still applied. The area belongs to the search (the link and this tab's search row), never saved data. City shortcuts ignore it. Detail → Back keeps it; a new search brings its own area or none. Test: `npm run test:home-draw-map`.
- Homepage has no trim (per Kirk): no borders or rings on the search box, its pills and field, the Filters panel boxes, the cards and wells (`[data-home-page]`), or the county popup badge. Solid dark fills carry each box. Focus rings stay; the search field shows a thin gold ring while focused. Shared cards keep their borders on every other page.
- No Motion button in the header and no animated-examples switch in the menu. The search box typing examples follow the device’s Reduce Motion setting (a still hint when it is on).
- Research mode stack removed. Live map sheet still hides chrome.
- Dock `bottom` uses `max(safe-area, --story-vv-bottom)`. Keyboard and browser chrome move the dock. No one-phone offset.
- Active tab comes from `primaryDockId` / `archieModuleFromSearch` only after the URL matches.

## Dock bubble (Wave 3) and frost (Wave 6)

- Bottom dock is a smoked-glass capsule (`--dock-*` tokens). Active cell is filled navy with a thin gold ring.
- Wave 6: stronger see-through frost + top-rim only. No outline. No shadow puddle.
- Archie dock mark uses official `ARCHIE_MARK_SRC`. Do not redraw the face.
- Honor reduced motion and reduced transparency. No header restyle beyond the homepage exception above.

## Marketplace canvas and edges (Waves 4–5)

- Marketplace page is one `--env-0` canvas. Search/filters are not a glass strip.
- Listing cards and toolbar controls use quieter `--market-edge`. No raise puddle.
- Overlay header and dock stay as they are.
- Marketplace map help card and +/− lift above `--story-bottom-clearance` so they do not sit on Suites/Search. Map canvas stays under the pill. Fullscreen map does not lift.

## Do not

- Navigate on pointer-down
- Debounce, fake delay, or extreme z-index to “fix” misses
- Reintroduce Farms / Study Vault as separate destinations (use Market Study)
- Bring back the research-mode landing stack in front of the map
- Cover the map dock by raising chrome over expanded map
- Shrink site typography
