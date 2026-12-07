# Archie V44G.5 Gate 0 correction continuity

The previous Gate 0 checkpoint failed independent QA. V44G.4B remains the last checkpoint QA executed successfully before that failure. This correction replaces only the G.5 trusted-import entry. It does not replace the G.4B controller, and it is not itself a QA acceptance.

## Failed revision, kept

Do not delete `/tmp/archie-v44g5/failed-gate0-archive/`. It was written before the edit.

| File | SHA-256 |
| --- | --- |
| `failed-gate0-archive/source/controller_v44g5.py` | `c5009b0cb02be49d67f2b2e103263c706cfa89878f7c09dfbb910a0bd485f8a8` |
| `failed-gate0-archive/source/test_v44g5_gate0.py` | `78b536225833d7caf12cb7e7355988792edc7ef29e7af4fbd944c3b46aabff8a` |

That archive also holds the independent QA probe, `probe.json`, both QA JUnit files, the probe stdout, and the earlier Gate 0 report, QA note, results, and JUnit. The failed controller is history. It is not the execution path. The live file was replaced.

## Corrected overlay

Copy these two files onto a tree that already contains the untouched V44G.4B work directory:

- `controller_v44g5.py` → `/tmp/archie-v44g5/work/controller_v44g5.py`
- `test_v44g5_gate0_correction.py` → `/tmp/archie-v44g5/work/test_v44g5_gate0_correction.py`

Leave `test_v44g5_gate0.py` as the original eight tests. Its hash is `78b536225833d7caf12cb7e7355988792edc7ef29e7af4fbd944c3b46aabff8a`. Do not copy the failed `controller_v44g5.py` back over the corrected one.

Corrected `controller_v44g5.py` SHA-256: `db0999c0d13d37a19334005a9021fca2a53594894b6eac76c8ea87382c0a4325`.

Corrected `test_v44g5_gate0_correction.py` SHA-256: `0a68d84b83749cd6e0bdbb450aaedc011cad4305c529546cd772807aa777aa36`.

Unchanged, and required to stay unchanged:

| File | SHA-256 |
| --- | --- |
| `controller_v44g4b.py` | `9f0ce0ca66ca4a3b15c6af8e52f9070219ddfd148c7dc30c87a2e8ffab36a61d` |
| `controller_v44g4a.py` | `2738225634dd22b4043482d935a64c1e1a020be0e04d4e1aea9c6940af4d5140` |
| `controller_v44g4.py` | `64772d79e16ae5c7d121b9d935fe327540e57ed6738c0e7d03c56339b13979bd` |
| `api_v44c.py` | `d08b7d50fa30d72ad3831babc158a6c60e17eb1098f24733255dad6a6bcfe18c` |

The pre-edit tree manifest is `pre-v44g5-sha256-manifest.txt`, 2363 files, SHA-256 `5e631d798096e7336fc0bfd0989136e8a5af0de086a6fc6b5a3df0f284f3863a`. It describes the tree before the first Gate 0 edit. The failed Gate 0 files are not in that manifest.

## Restore and rerun

From the work directory, with `PYTHONPATH` unset:

```
cd /tmp/archie-v44g5/work
PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 \
  /tmp/archie-v44g2a/venv/bin/python -m pytest -q -p no:warnings -p no:cacheprovider \
  test_v44g5_gate0.py test_v44g4b_controller.py test_v44g5_gate0_correction.py
```

Expected on this machine: 22 passed, 0 failed. The original file is 8 tests, the G.4B file is 5, and the correction file is 9. One of those 9 runs all 19 isolated mutations.

`benchmark_v43_43a.py` reads `results/` from the process working directory. Run pytest from `/tmp/archie-v44g5/work`.

## Stop

Infrastructure-first development has not started. V44G.6 has not started. Nothing was deployed. The next step is an independent QA probe against this source, including a rewrite of the issued 2.5-acre record and a caller-built job. Do not treat this implementer pass as that QA result.
