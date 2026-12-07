# Archie V44G.5 Gate 0 correction

Implementer verdict: pass.

Independent QA has not accepted this checkpoint. The previous independent QA failed. This package is the correction for that failure. It is not a QA sign-off, not an infrastructure result, and not a release.

## What failed

`issue()` returned a `TrustedJob` whose `payload` was the authoritative dict. `_compare` read that dict at call time. Editing `payload['request']['hard_min_ac']` from 2.5 to 1.5 and setting `payload['response_digest']` to the rebuilt digest made a rewritten strict-eight result match. The historical controller then ran with an effective floor of 2.0, kept the original geometry, and the stamp still said 2.5. A `TrustedJob` built with `Ledger` and `_ISSUER`, never passed through `issue()`, was accepted the same way. A minted job with no `effective_bounds` raised `KeyError` after the historical controller had already run.

## What changed

The failed source was copied to `/tmp/archie-v44g5/failed-gate0-archive/` before the edit. Those bytes are unchanged:

- `controller_v44g5.py` SHA-256 `c5009b0cb02be49d67f2b2e103263c706cfa89878f7c09dfbb910a0bd485f8a8`
- `test_v44g5_gate0.py` SHA-256 `78b536225833d7caf12cb7e7355988792edc7ef29e7af4fbd944c3b46aabff8a`

The corrected entry is `/tmp/archie-v44g5/work/controller_v44g5.py`, SHA-256 `db0999c0d13d37a19334005a9021fca2a53594894b6eac76c8ea87382c0a4325`. The original eight tests were not edited. Their file hash is still `78b536225833d7caf12cb7e7355988792edc7ef29e7af4fbd944c3b46aabff8a`. New tests are `/tmp/archie-v44g5/work/test_v44g5_gate0_correction.py`, SHA-256 `0a68d84b83749cd6e0bdbb450aaedc011cad4305c529546cd772807aa777aa36`.

`controller_v44g4.py`, `controller_v44g4a.py`, `controller_v44g4b.py`, and `api_v44c.py` were not edited. The public worker still calls `engine_v44g3.execute`.

## Issuer record

`issue()` validates the request, runs the existing worker, and stores one byte string plus the pinned terrain, parcel union, and overlay bytes. The handle's `payload` is a detached copy. Reading it twice does not return the same dict. Editing the copy, or editing the handle's informational view, does not change the stored bytes.

On import, the entry reads those bytes back, checks their hash, reloads the pinned source, and recomputes the hard bounds from the issued request and the pinned rules. It compares the candidate to that record: request, identity, provenance, CRS, parcel scope, parcel geometry, baseline geometry, assessment, and response digest. A caller-built `TrustedJob`, a plain dict, an unknown id, a mismatched transaction, a malformed record, and a record whose bytes no longer match their hash are withheld. Those paths do not call `controller_v44g4b.opt_in_result` and they return an empty FeatureCollection. A missing field is a `MALFORMED_RECORD` hold, not an exception.

`_ISSUER` is not an authorization token. `Ledger(_ISSUER)` and `TrustedJob(_ISSUER, ...)` do not register a job.

A different user request is a new `issue()`. A genuine 1.5-acre request gets its own job. The pinned rule floor on that job is 2.0. The 2.5-acre job stays 2.5.

This process cannot stop code that already runs here from reading private memory. The boundary is the caller-visible handle and the public constructors. It is not a claim of hostile-process isolation.

## Confirmed failure, after the correction

Editing the issued 2.5-acre job's exposed request to 1.5, including a rebuilt identity, assessment, and digest, is withheld. `trusted_bounds.hard_min_ac` stays 2.5. Evaluations are 0. The feature collection is empty. The historical controller is not called. The same rewrite is still accepted by `controller_v44g4b.opt_in_result` when that function is called directly. That historical entry is unchanged and is not used for an untrusted import.

If the issuer bytes are replaced during evaluation, the return is `RECORD_CHANGED` and the geometry is empty.

## Preserved runs

Strict eight, hard minimum 2.5: held baseline, geometry unchanged, 6 evaluations, 0 accepts, score 6055.97920239839 m², L001 still missing on the proposed surface, drainage hold left in place, approvals false.

Eleven-lot obstacle: 11 of 11 lots, 4 evaluations, 2 accepts, score 5646.794956751386 m² to 4562.620646392737 m², drainage hold true, 120 offsite accumulation changes, 13 new or redirected channel edges, approvals false.

## Tests

Interpreter `/tmp/archie-v44g2a/venv/bin/python`, Python 3.12.3, numpy 2.5.5, Shapely 2.2.0, pyproj 3.8.0, pytest 9.2.0. Working directory `/tmp/archie-v44g5/work`. `PYTHONPATH` unset. `PYTHONDONTWRITEBYTECODE=1`.

| Suite | Result | JUnit time | Finished |
| --- | --- | --- | --- |
| `test_v44g5_gate0.py` | 8 passed, 0 failed, 0 skipped, 0 errors | 11.781 s | 7:11 PM CT |
| `test_v44g4b_controller.py` | 5 passed, 0 failed, 0 skipped, 0 errors | 7.793 s | 7:11 PM CT |
| `test_v44g5_gate0_correction.py` | 9 passed, 0 failed, 0 skipped, 0 errors | 16.756 s | 7:12 PM CT |

The correction file includes the 19 isolated mutations. Each was withheld with an empty collection, 0 evaluations, and no call into the historical controller. The issued floor on those rejections stayed 2.5.

No approval flag was set true. Parcel `polk_cad:203415` was not repaired. The 55-estate benchmark was not rerun. Infrastructure-first development was not started. V44G.6 was not started. Nothing was deployed.
