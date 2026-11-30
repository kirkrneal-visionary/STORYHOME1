# Current work

**Recorded:** 2026-09-16  
**Base:** `main` after Waves 1–6 live (`d656960`)

## In progress

- Native iOS SwiftUI migration (SHCS-54 / SHCS-61): `native-ios/` (`app.storyhome.native`) Home / Market / Profile / Research now use live listings, profile, Suites, My Home, and Archie APIs (Bearer JWT). Capacitor PR 298 stays. **Cannot build/sign iOS on Linux cloud VM** — Mac/Xcode device proof still required.
- Archie county camera + boundaries (SHCS-84, founder GO 2026-11-29): One generation-keyed county fit (header/desk padding); dropdown/same-county/style load do not re-fly; user pan wins mid-transition. Restore 7-county TIGER outlines + “Polk County” labels (independent of parcels) on Map+Imagery; OpenFreeMap planet country/state ladder; session restore from #361 kept. Simulator/iPhone unverified on Linux.
- Archie map control/session (SHCS-82, founder GO 2026-11-29): Center header = county button (7-county tap list); ‹ Back opens shared left drawer (no map reset); in-session restore of county/camera/layers/parcel/desk/drawings via `AppNavigation.researchSession`; compass below overflow; Map credits in ⋯. Preserves #360 full-bleed. Simulator/iPhone unverified on Linux.
- Archie map shell letterbox repair (SHCS-81, founder GO 2026-11-29): MainTabShell Research full-bleed stage + clip only when drawer open; ResearchWorkspaceView pads floor with window safe area. Keeps #357–#359 desk/tools; tiles stay off live map. Device/Simulator still unverified on Linux cloud.
- Archie map chrome + county Back (SHCS-79, founder GO 2026-11-29): Research map hides Market Study/Prospect tiles; county list (now on center button); map full-bleed under chrome; MAP/TOOLS/DESK clears safe area; imagery maxzoom/prefetch/dark void. MapLibre/Avaris only — no Phase 4.
- Archie Market Study + Prospects tiles (SHCS-51, founder GO 2026-11-28): logo opens map (no research-mode stack); Draw Market Frame = one freehand path; save → Market Study (snap + reopen); Farms/Vault destinations retired with redirect; Archie tiles Research · Market Study · Prospect. Same backends.
- Anchor bottom nav to viewport (SHCS-50): dock was riding mid-page over County Stories because transform + overflow shared one node; chrome is now outside the reveal scroll pane so the dock stays at the surface bottom + safe-area while content scrolls behind; drawer slide unchanged. Builds on #329–#332.
- Drawer gestures + bottom nav structure (SHCS-49): swipe-open start = leftmost 33% usable width (intentional horizontal lock; no blocking overlay); conflicts (map/carousel/draw/slider/Continuum back) → avatar or narrow edge; dock overlays content; whole surface (incl. dock) slides; no blue account outline on open. Builds on #329–#331.
- Archie Research iOS panel reorg (SHCS-45): Property | Area | Saved | Ask Archie destinations; Map | Tools | Locate dock above sheet; Property drill-ins (Ownership / Values & tax / Roads & traffic / Analysis / Sources); no new backends. Builds on parcel one-sheet (#327).
- Archie parcel one-sheet (founder GO 2026-11-28): one Research bottom sheet with proven Archie only; utilities = PUCT water/sewer provider rows only (omit unknown). Destinations supersede the old mega-scroll for phone/iOS.
- Imagery first pass (founder GO 2026-11-28): **Google-only** satellite for Imagery/Hybrid (world coverage when key+flag on; fail soft / no USGS·NAIP·Esri stack under Google). Premium dual-stroke country/state/county + highway overlays. Admin lines **always on Imagery/Hybrid** (Parcels toggles CAD lot lines only; Texas counties = 7 CAD). Research 3D + Imagery: DEM drape only (no soft hillshade wash); no auto zoom-out while the desk zooms. Map polish (SHCS-43): CAD seats/majors on Imagery+Streets, brighter 7-county borders, parcel select = premium border (no yellow wash). See `docs/shi/ARCHIE-LAUNCH7-MAP.md`.
- Texas sharp imagery (PR 306): `LAUNCH7_TOP15_ENABLED` stays **off**. TxGIO ImageServer is too slow for live maps.

- iPhone Capacitor shell zooms like Safari when a text field is tapped (founder, TestFlight). Fix is web-only: viewport `maximumScale=1` / `userScalable=false` plus a 16px floor on form controls so iOS does not focus-zoom. Shell already loads the live site, so eqmg deploy is enough — no TestFlight rebuild for this. Physical device confirmation still pending.
- Password-only sign-in (2026-11-25, founder request after the first iPhone app test): no 2FA anywhere; the password field shows one rule (“At least 6 characters”) with a check mark instead of a strength meter. After the PR is live, the founder pastes `0088` (deletes saved authenticators, drops the `aal2` profile check), then turns off the authenticator app in Supabase Auth. Until `0088` runs, an account that had 2FA signs in with just the password but cannot save Story Pro settings or change its password or email.
- County Stories Wave 6 is the professional composer on the owner’s own Agent World. Each composer step has Back and Save and exit. An unfinished Story stays in this browser until Continue or Discard. A draft does not hold a County seat or use the replacement. The rules box is not saved as already checked. The sample state selector stays on the non-production preview route. `0087` is hosted. Public publish stays off. The homepage County Stories row and consumer viewer (Kirk’s approved design) are in review; until publish is on, the row shows county covers and county links only.
- Canonical prepared playback is secured Mux HLS (signed/private playback id), not a static MP4 rendition.
- County Stories Wave 4 is on `main` (`0084`, hosted). Public publish stays off.
- County Stories Waves 1–3 are on `main` (hosted and verified).
- Harden Wave 5: Archie workspace is route-split; DevPass is out of the login bundle; source maps stay off and `.map` 404s. CSP left compatible with Mapbox/auth.
- Harden Waves 1–4 stay stacked. `0056` / `0057` are repo-only until pasted.
- Public live: https://www.storyhome.app. Ship on `storyhome-1-eqmg`.
- Account emails: branded reset and sign-up confirmation templates (`supabase/templates/`), `/auth/confirm` tap-to-verify, and a Check your email step. After merge, Kirk sets up the Resend sender, pastes the templates, and turns on Confirm email in Supabase, in that order.

## Just shipped (do not rewind)

- PR 192 — farm map photo + Open on map (live). Old farms show Photo pending until saved again.
- PR 193 — hide LngLat errors; snap failure keeps the save; Save stays on the map (live)
- PR 194 — Cursor rules + project memory + isolated `test:project-memory`
- Founder save on eqmg 2026-09-15: new farm shows a map photo, not Photo pending
- PR 197 Wave 2 — active tabs + viewport dock. Solid header reverted.

## Open defects (do not treat as intended)

- Old farms / empty Vault folders from failed snaps before PR 193 — need a **new** save to get a photo or a study row
- Liberty + San Jacinto CAD last pull timed out (live `/api/cad/status` 2026-09-15); last good data remains
- Montgomery CAD not ingested
- `docs/SITE-SYSTEM-MAP-FOR-CHATGPT.md` still says pages are not middleware-gated (stale)
- Two-user RLS isolation against a **hosted** spare Supabase is not run here. Wave 2 proves the same owner/broker rules on a disposable in-memory store and refuses the live project.
- Study Vault card photo on a new production save is still **unverified**
- Menu tap repair founder-confirmed GOOD on a physical iPhone 2026-09-15. Live with Waves 1–6.
- Until the custom email sender is set up, Supabase's built-in mail reaches only project team members (2/hour), so real users get no reset or confirmation email
- Contact and Terms pages list `@storyhome.com` addresses; storyhome.com is a parked domain with no mail

## Do not do

- Phase 4, company redesign, runtime AI orchestrator
- Production reset / CAD wipe
- Billing
- People-copy between accounts
- Rebuilding Corridors
- Restyling the overlay header (founder rejected the solid band). The homepage-only clear header with no blur is Kirk’s County Stories design.

## Next concrete action

1. Harden waves stay sequential. Do not merge unless you say MERGE.
2. Do not rename the `verify` job — that would drop the merge lock.
3. Do not add Montgomery to the daily CAD keys.
4. Do not fire a load test at www or eqmg.
5. Do not claim selection lock is security.
