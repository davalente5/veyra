# stats.fm vs Veyra (checked 2026-12-30)

Veyra = imported plays with `ms_played > 30000`. stats.fm = public API counts for `demavid`. UTC.
Total: 214,270 vs 210,575, a difference of 3,695. stats.fm's figure includes a few plays made after the export.

| Year | Veyra | stats.fm | Difference |
| --- | --- | --- | --- |
| 2022 | 17 | 17 | +0 |
| 2023 | 12,389 | 12,332 | +57 |
| 2024 | 73,737 | 73,481 | +256 |
| 2025 | 65,670 | 65,439 | +231 |
| 2026 | 62,457 | 59,306 | +3,151 |

| 2026 month | Veyra | stats.fm | Difference |
| --- | --- | --- | --- |
| Jan | 8,070 | 7,996 | +74 |
| Feb | 4,477 | 4,432 | +45 |
| Mar | 5,307 | 5,262 | +45 |
| Apr | 4,991 | 4,946 | +45 |
| May | 3,609 | 3,821 | -212 |
| Jun | 3,395 | 3,551 | -156 |
| Jul | 3,008 | 3,037 | -29 |
| Aug | 6,800 | 6,712 | +88 |
| Sep | 6,540 | 6,477 | +63 |
| Oct | 3,934 | 2,863 | +1,071 |
| Nov | 6,191 | 5,054 | +1,137 |
| Dec | 6,135 | 5,155 | +980 |

2022 matches exactly, in count and in total milliseconds.

## Event-level samples (matched by hand on end minute)
| Window (2026) | stats.fm source | Veyra >30 s | stats.fm | Matched | Only stats.fm | Only Veyra |
| --- | --- | --- | --- | --- | --- | --- |
| 28 May 14:00-16:00 | import 25 + sync | 28 | 29 | 28 | 1 | 0 |
| 10 Sep 14:00-16:00 | import 26 + sync | 41 | 46 | 41 | 5 | 0 |
| 10 Oct 12:00-16:00 | sync only | 7 | 9 | 6 | 3 | 1 |
| 10 Nov 14:00-16:00 | sync only | 19 | 20 | 16 | 4 | 3 |
| Total | | 95 | 104 | 91 | 13 | 4 |

"Import N" and "sync" are read from `importId`: positive ids carry the export's millisecond values, `-1` entries
do not. That meaning is inferred; stats.fm does not document it here.

## What explains the difference
The total is a net figure: export plays stats.fm lacks, minus extra entries stats.fm has.
- **Extras:** all 13 sit on an export row of 30 s or less (mostly a few seconds) at the same minute. stats.fm's
  sync appears to record skips as longer plays, and its import does not always merge them.
- **Lacking:** Oct-Dec 2026 account for +3,188. The October and November samples contain only synced entries,
  so the export seemingly was never imported into stats.fm for those months.
- May-Jul are negative, consistent with extras outnumbering missing plays.

## Missing from Veyra
None found: every stats.fm entry in the samples had an export row. This covers four windows only, so it does
not prove completeness. 2023-2025 differences were not sampled.

## Consequences
- Do not backfill Veyra from stats.fm automatically; synced entries include phantom plays and estimated durations.
- Importing the same export into stats.fm would likely close much of the Oct-Dec difference (untested).

