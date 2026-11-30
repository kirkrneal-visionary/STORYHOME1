# Story Home — native iOS (SwiftUI)

Isolated native client. **Does not replace** the Capacitor shell on PR [#298](https://github.com/kirkrneal-visionary/STORYHOME1/pull/298) (`mobile/`, bundle `app.storyhome.mobile`). Keep Capacitor until this native app is verified on a real iPhone.

## What this is

Web-parity slice on top of Research:

1. Supabase email/password sign-in (existing accounts)
2. Secure session persist / refresh / sign-out (Keychain via supabase-swift)
3. Tab navigation with independently preserved tab state — **opens on Home**, not Archie
4. Unified left reveal drawer (Home, Marketplace, Story Pro or My Home/Suites, Archie cluster, Settings, Contact, Sign out)
5. Bottom dock viewport-anchored; content scrolls behind. **Pro:** Home / Pro / Archie / Profile. **Consumer:** Home / Suites / Search / Profile. Dock hides on Research map (same as the website).
6. Drawer + bottom dock move as one surface
7. Story Home colors / identity (tokens + atmosphere aligned with the live site)
8. **Home** — “Find your next place in East Texas.”, Buy/Rent search, County Stories covers (publish stays off), city shortcuts, live listings
9. **Search / Marketplace** — real `listings` rows (RLS public). **Pro** tab — My Listings for this login + Archie shortcuts
10. **Profile** — `profiles.full_name` / phone / website / bio read+save; My Home (`homes`) and Suites (`/api/suites`)
11. Archie tiles **Research · Market Study · Prospect** against the **real** backend (Save as Market Study; no Farms/Vault re-split). Tiles stay off the live Research map (web parity); Market Study / Prospect keep them. Research **center header** is the county button (7-county tap list, no keyboard); **‹ Back** opens the shared left account drawer (same map on close). Overflow keeps Market Study / Prospects / Search property / Map credits.
12. Research sheet: Property | Area | Saved | Ask; Map / Tools (Hand · Measure · Draw) / Locate; Ownership / Values / Roads & traffic / Analysis / Sources from `/api/shi/*`
13. MapLibre Map / Imagery / Hybrid + 3D pitch + DEM source (`/api/map/lidar/dem`); imagery source maxzoom 20 + dark void + tile prefetch; compass below header; attribution via overflow Map credits
14. Research full-bleed shell: `MainTabShell` expands the Research stage under status bar + home indicator and clips only while the account drawer is open (kills env0 letterbox). Workspace chrome pads use window safe-area floors so Back|county and MAP|TOOLS|DESK stay clear. In-session Research restore lives on `AppNavigation.researchSession` (not force-quit).
15. County select = one generation-keyed bounds fit (header/desk padding); launch-7 CAD outlines + “Polk County” labels always on Map/Imagery (independent of Parcels); OpenFreeMap planet country/state context at low zoom.

Not a `WKWebView` wrapper of the website.

## Environment limitation

This cloud Linux agent **cannot** run Xcode, sign, or install on an iPhone. Swift sources here are scaffolding. Proof of compile/sign/device behavior requires a Mac with Xcode.

## Bundle identity

| App | Bundle ID | Role |
|---|---|---|
| Capacitor shell (PR 298) | `app.storyhome.mobile` | Current TestFlight path — do not break |
| This native scaffold | `app.storyhome.native` | Isolated M1 target |

Before App Store cutover: decide whether native reclaims `app.storyhome.mobile` (same ASC record) or ships under `app.storyhome.native`. Audit signing, entitlements, Universal Links, and session cutover first. See the architecture audit in the Project store.

## Open on a Mac (no Homebrew)

You do **not** need Homebrew, XcodeGen, or Terminal for the normal path. The Xcode project is checked in.

### Preferred: edit Info.plist in Xcode

`AppConfig` reads `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `API_BASE_URL` from the app Info.plist (or an optional `Secrets.plist` / `Config.plist` in the bundle first). **Real `https://` URLs are fine in a plist** — do not fight xcconfig for this.

1. In Finder, open `native-ios/StoryHomeNative.xcodeproj` (double-click).
2. In the left file list, open **Info.plist**.
3. Set these three **String** values (replace the placeholders):
   - `SUPABASE_URL` → your project URL (`https://….supabase.co`)
   - `SUPABASE_ANON_KEY` → the public anon key
   - `API_BASE_URL` → `https://www.storyhome.app` (same deployment as `storyhome-1-eqmg`)
4. If Xcode asks to resolve packages, allow it. If packages are missing, add these two Swift packages (File → Add Package Dependencies…):
   - [supabase-swift](https://github.com/supabase/supabase-swift) (from 2.0.0) — product **Supabase**
   - [maplibre-gl-native-distribution](https://github.com/maplibre/maplibre-gl-native-distribution) (from 6.0.0) — product **MapLibre**
5. Select a physical iPhone or simulator → **Run**

Never put the service-role key in the app. Sign-in shows a clear **Not configured** state until the three values are real (placeholders like `YOUR_ANON_KEY` / `YOUR_PROJECT.supabase.co` count as unset).

### Optional: Secrets.plist

Copy `Config/Secrets.example.plist` → `Secrets.plist` (gitignored), fill the same three keys, and add that plist to the **StoryHomeNative** target (Copy Bundle Resources). `AppConfig` loads it **before** Info.plist when present.

### Optional: Secrets.xcconfig (advanced)

xcconfig treats `//` as a comment, so a normal `https://` URL is truncated. Prefer Info.plist. If you still want xcconfig: copy `Config/Secrets.example.xcconfig` → **`Config/Secrets.xcconfig`** (exact name; capital `S`), write URLs as `https:/$()/host.example.com`, leave the file **out** of the Xcode project, and uncomment the `INFOPLIST_KEY_*` lines so values reach the built Info.plist. `Secrets.xcconfig` must exist for the optional `#include?` to do anything.

Simulator / “Any iOS Device” download prompts are Mac/Xcode setup, not this repo.

### Maintainers only (optional regenerate)

`project.yml` remains for XcodeGen if someone already has it installed. Prefer editing the checked-in `StoryHomeNative.xcodeproj` when adding files so Kirk’s open path stays brew-free. Do not ask anyone to install Homebrew for this app.

## Backend auth for native

Website sessions stay cookie-based (`@supabase/ssr`). Native sends `Authorization: Bearer <access_token>`. `getServerSupabase` accepts either. Story Pro gates (`requireStoryPro`) and RLS stay server-enforced. No mocks for the Archie journey.

## MapLibre Native

Research map uses **MapLibre Native** first (not MapLibre GL JS in a web view). Parcel MVT: `{API_BASE_URL}/api/parcels/{z}/{x}/{y}`. Streets / imagery / DEM stay on Story Home launch-7 endpoints. Google satellite remains server-proxied (key never in the app).

Bundled `launch7-m1.style.json` mirrors the web light void-fill approach: paper background `#f8f4f0`, Esri `World_Terrain_Base` underlay, launch-7 vector streets/imagery, OpenFreeMap glyphs/sprite, Terrarium DEM source `story-lidar-dem`.

**3D terrain:** SPM uses [AvarisAS/maplibre-native-distribution](https://github.com/AvarisAS/maplibre-native-distribution) `7.0.0-avaris.9` (drop-in `MapLibre` product with DEM mesh). Official `maplibre-gl-native-distribution` still has no released `setTerrain` / `MLNTerrain`. Research wires mesh via `ResearchTerrainBridge` → `setTerrainWithSourceIdentifier:exaggeration:` on `story-lidar-dem`. **Relief** = DEM exaggeration (land shape). **View height** = camera distance (zoom vs an anchored desk zoom); 2D/3D sets real camera pitch (54° / 0°). View height used to be pitch-only — that fought the DEM mesh and felt like a jump; pitch is no longer the View height lever. `setTerrain` is not re-applied on every slider tick. Streets/Hybrid also show a DEM hillshade wash (off on Imagery, matching web). When the DEM mesh is not wired, copy says tilt-only — we do not fake tilt as terrain. Device/Simulator proof still **unverified** on Linux cloud agents.

**Tools:** Measure (tap points, in/ft/yd/mi + sq ft/acres, Undo/Redo/Clear) and freehand Draw Market Frame (seal → Save as Market Study) are wired on the Research map.

**Honest gaps vs web:** full OpenFreeMap liberty layer stack; marketplace map canvas; listing create/edit; Network directory; Ask Archie generative (out). See the architecture audit / defect-fix report.

## Do not

- Delete or break `mobile/` Capacitor until native is verified
- Embed `SUPABASE_SERVICE_ROLE_KEY` or other server secrets
- Commit filled `Config/Secrets.xcconfig` or `Secrets.plist` (keep the `.example` templates only)
- Silently enable gated-off features (billing, public Stories publish, DevPass, etc.)
- Ask anyone to run npm for this folder — Swift/Xcode only
