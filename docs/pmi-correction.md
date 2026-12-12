# Manufacturing PMI employment correction · 12 December 2026

The [prior snapshot](https://github.com/ZhanZiyuan/china-unemployment-watch/tree/4df985ffe6ff5ddb1250100c9695a3b7a251bd22) used new orders for manufacturing employment in all 47 months from January 2023 through November 2026. The date and headline PMI span two header rows. The old parser used the physical index in the shorter second row to read the full data row. Both fields passed numeric range checks.

The correction expands header spans and selects the unique 从业人员 column in the manufacturing table. It also uses the logical columns for production and orders. Every observation retains its original body hash, URL, retrieval time, publication date and timestamp. Evidence changed for all 47 manufacturing readings, with 46 numeric changes. Both columns read 48.8 in April 2023. March 2024 changed from 53.0 to 48.1. October and November 2026 changed from 49.4 to 48.4 and 48.3 respectively.

The 47 non-manufacturing readings, both sets of 42 unemployment observations, all 994 research observations and the four January gaps per unemployment series are unchanged. Two manufacturing jump flags disappeared. This corrects extraction. The official revision ledger is unchanged.

| Core publication | Dataset version | SHA-256 of latest.json |
|---|---|---|
| Superseded | `cbeb2444058d0fb8377597a41b4eb446fdfb7272abe158e8ad14f3f0e4b90170` | `6bd10bf86621ae8d7ca493b7db2e81e0a5767e39e84e76f04d5fb62738c78106` |
| Corrected | `d9136561ffb4e4000cfe6b3300e9b00eed55d5a1a33fe01cc3916c1f1dda2386` | `70062756f5e8e8f7757d19837c3642f06918bccc11dc8369161c58b0e1a31aa2` |

The publication timestamp records offline generation. The existing collection status retains the actual attempt, result and workflow URL. Its dataset pointer follows the corrected publication. No network collection or deployment is part of the repair.

## Reproduction and safeguards

Run in a dedicated checkout with the original ledgers, sidecars, archives and publication files.

1. Run `node --import tsx scripts/correct-pmi.ts` to preview the one-time correction. It uses each manufacturing record's own SHA-256 and period, checks the original publication fields, and builds a temporary candidate. It retains gaps and aborts on duplicate keys, missing evidence or invalid revision chains. The two fixed calibrations are rebuilt only for this correction. The existing algorithms, transforms and weights remain unchanged.
2. Run the same command with `--apply` to copy back the eight verified outputs. The script compares the originals before replacing files and restores earlier writes on an ordinary write error. Repeating it on the corrected checkout changes no bytes. Starting from the old publication produces the same dataset version with a fresh generation timestamp and file checksum.
3. Run `pnpm test` and `pnpm validate-data`. The independent [test fixture](../tests/fixtures/manufacturing-employment.json) records Table 1 employment from [December 2023](https://www.stats.gov.cn/sj/zxfb/202312/t20231229_1946102.html), [September 2024](https://www.stats.gov.cn/xxgk/sjfb/zxfb2020/202409/t20240930_1956802.html), [October 2025](https://www.stats.gov.cn/zwfwck/sjfb/202510/t20251031_1961740.html) and [November 2026](https://www.stats.gov.cn/xxgk/sjfb/zxfb2020/202611/t20261130_1965955.html). Archive replay separately checks the issue month's table against the manufacturing section of each original release, including future issues. The cross-month references supply no production values or dates.

`--rebuild-initial` ends on 17 November 2026. `pnpm fetch-data --from-archive` uses the already processed rows. Neither replaces this one-time extraction. Ordinary updates continue to use the frozen calibrations.

## Derived results and recovery

For the same 20 test months, equal-weight MAE changed from 0.0960 to 0.0963 percentage points. Persistence remained at 0.1000. Equal weights beat persistence in 9 months and lost in 11. The [classic experiment](methodology.md) and [sector comparison](multidimensional-methodology.md) remain exploratory. November 2026 demand is 0.0337 and sector pressure is −0.0181.

Keep parser, calibrations, observations, reports and publication files together during recovery. The old files remain in Git for audit and contain the known column error. Retain the last verified corrected snapshot if a future refresh fails. After a manual merge and deployment, independently check the served employment values against the reference series and any later original releases. Also hash the exact served JSON bytes and compare with the public manifest for that version. Both checks are required before reporting a live correction.
