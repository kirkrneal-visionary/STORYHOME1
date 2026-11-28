# Contract — Market Study (was Farms + Study Vault)

**Who / why:** Story Pro researching a drawn market.

**Intended (founder GO 2026-11-28):** One destination — **Market Study**. Save from Research with a map snapshot and a way back to the map to see the drawing. Farms and Study Vault are retired as separate destinations; old `?section=farms` / `?section=vault` links redirect to Market Study.

**Do not invent backends.** Same tables and RLS:

- Snapshot studies: `shi_study_folders` / `shi_market_frames` / `shi_frame_snapshots` (former Study Vault path)
- Watched territories: `shi_farms` / `shi_farm_baselines` (former Farms — still listed under Market Study for existing rows)

## Preconditions

- Story Pro session (`requireStoryPro`)
- County selected; frame analyzed before save

## Save Market Study

- **Input:** name, folder, boundary, analysis, optional JPEG snap
- **Source of truth:** `saveMarketFrame` → studies tables; photo optional in `shi-studies`
- **Durable:** frame + snapshot; photo optional
- **Success:** study remains after a new read; **Save stays on the map**
- **Open Market Study:** separate control (`Market Study →`)
- **Snap / storage failure:** study remains (`saveMarketFrame` does not delete the frame if upload fails)
- **Reopen:** `queueOpenSavedFrame` + `loadSavedFrame` / `?openFrame=` → Research map
- **Tests:** `test-vault-snap-save.ts`, vault error formatter hides `LngLatLike`
- **Unverified:** end-to-end card photo on production for a new save

## Legacy Farms (read / reopen only from Market Study)

- **Source of truth:** `shi_farms` + `shi_farm_baselines`; photo path `shi-studies/{agent}/farms/{id}.jpg`
- **Open on map:** `buildFarmHandoffFrame` + `queueOpenSavedFrame` + `?openFarm=`
- **Tests:** `scripts/test-farm-map-memory.ts`, `test-shi-farms.mjs`, `test-wave-2-isolation.ts`
- New UI no longer offers “Save as Farm”; existing farms keep permissions

## Related

- Analyze: `POST /api/shi/area` — server recomputes parcels; never trust client totals
- Corridors handoff uses the same open-frame queue; do not rebuild Corridors
- Archie page tiles (Prospects + Market Study): Research · Market Study · Prospect only — no fixed ribbon
