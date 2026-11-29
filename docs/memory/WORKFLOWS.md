# Workflows

High-risk flows have contracts in `workflows/`. Everything else is inventoried only.

## Contracts (reviewed)

| Workflow | File |
|---|---|
| Registration, login, recovery, Pro access | [workflows/auth-and-access.md](./workflows/auth-and-access.md) |
| Shared dock / Archie chrome taps | [workflows/navigation.md](./workflows/navigation.md) |
| Research → Market Study (snap + reopen; legacy Farms) | [workflows/farms-and-vault.md](./workflows/farms-and-vault.md) |
| Consumer My Home | [workflows/my-home.md](./workflows/my-home.md) |
| CAD ingest and observation | [workflows/cad-observation.md](./workflows/cad-observation.md) |
| Isolation (your stuff is yours) | [workflows/isolation.md](./workflows/isolation.md) |
| Suites (albums on the account) | [workflows/suites.md](./workflows/suites.md) |
| Capacity (isolated simulate) | [workflows/capacity.md](./workflows/capacity.md) |
| County Stories (authority + staging + publish + hide + captions + Mux HLS) | [workflows/county-stories.md](./workflows/county-stories.md) |

## Inventoried, not equally deep

| Area | Notes |
|---|---|
| Marketplace browse / inquire | Public listings. Inquire writes `inquiries`. |
| Suites | **Account-owned** after Wave 4. Local drafts offer import; default Don't add. See [workflows/suites.md](./workflows/suites.md). |
| Seller passcode portal | HMAC passcode; no Archie. |
| Office roster / invites | Managing broker only (`mayManageBrokerage`). |
| Prospects | Pro-only; references CAD; does not write CAD. Archie tiles: Research · Market Study · Prospect. |
| Corridors / Access desk | **Shipped.** Do not move or rebuild. Handoff queues a Research frame. |
| Messages / referrals | Shells exist; do not assume they are complete CRM. |
| Billing / boost | Boundary tables exist. **No provider. Not a paid entitlement engine.** |
| Living Marks | Public bucket by design. |
| Settings Wave 1–3 | Confirmed email before Pro cards (no 2FA since 2026-11-25); buyer preview is local; DB locks follow real purpose. |
| Capacitor iPhone shell | Loads live site URL. Zoom lock is web viewport + 16px form floors (`layout.tsx`, `globals.css`); no TestFlight rebuild for that. Native shell lives on PR 298 until merged (`mobile/`, bundle `app.storyhome.mobile`). Do not delete until native is verified. |
| Native iOS (SwiftUI) | Isolated client in `native-ios/` (bundle `app.storyhome.native`). Genuine native — not a web view. Home / Search / Pro / Profile / Archie against the same backend (Bearer JWT + RLS). MapLibre Native first. Capacitor path stays until cutover. |

Founder rationale that was not supplied is marked **unknown**.
