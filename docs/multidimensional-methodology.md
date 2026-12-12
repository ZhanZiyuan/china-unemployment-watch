# Multidimensional employment pressure study

## Tasks and archived evidence

The monthly exploratory sector pressure score, descriptive correlations, same-month estimates and next-period estimates are distinct outputs. The published baseline remains `pmi-demand-1.0.0`. The research score is `sector-pressure-1.0.0`, and its calibration and research JSON are versioned separately. Neither GDP contributions nor unemployment headcounts are estimated.

The score reverses the sign of the equal-weight average of manufacturing, construction and services PMI employment robust z-scores. Each component uses median and 1.4826 × median absolute deviation from January 2023 through December 2024, with 18 usable months minimum. Each z-score is capped at ±5. A missing component leaves the month unscored. The frozen release archive digest and parameters are in `data/metadata/multidimensional-calibration-v1.json`. Scores in the calibration window are retrospective. Larger numbers indicate weaker surveyed staffing. This is a standardized score with no percent unit. The official unemployment rate is a separate outcome. The surveys supply their published adjustment, and the study fits no further seasonal model.

For forecast evaluation, only dated original evidence strictly before the forecast origin is eligible. For an article carrying only a date, availability starts at the following midnight in China. For values changed under the same release date, the distinct body must have been retrieved before use, and archived versions are retained. Targets use the first evidenced national urban surveyed unemployment value. Monthly model cases are reconstructed from their own origins before training. These are retrospective simulations using available release archives, with incomplete real-time vintages for some dates. Annual observations are used only to examine sector structure.

## Model specification and testing

| ID | Method |
|---|---|
| M0 | Persistence of the most recent officially available unemployment rate. |
| M1 | M0 plus a ridge adjustment based on equal-weight standardized manufacturing and nonmanufacturing employment PMI. This fold-specific benchmark uses the baseline specification and has no effect on the published baseline. |
| M2 | M0 plus equal-weight standardized manufacturing, construction and services employment PMI. Removing aggregate nonmanufacturing PMI prevents overlap with the two sector components. |
| M3 | M2 with one property feature, comparable-basis cumulative year-over-year growth in new starts. Preserving the original January-to-end period keeps joint January–February data intact. |
| M4 | M3 with manufacturing PMI production. |
| M5 | Financial model unavailable pending a licensed, verified dataset. |

Same-month estimates are made at 00:00 Shanghai on the 20th of the target month. They use prior-month PMI and property releases if already eligible. The next-period decision is made at 00:00 on the first day of its target month, immediately after the prior month closes. It uses prior-month PMI and the property release ending two months before the target, where available. M0 may need an earlier release when the immediately preceding outcome is unavailable. Missing exact PMI or property inputs exclude the case for all models in that horizon.

Each expanding training window contains at least 18 common earlier eligible months with outcomes published strictly before the forecast origin. Centering, scaling and feature selection are fitted on that window. Zero-MAD features are excluded. A later feature with absolute Pearson correlation of 0.9 or higher against a retained column is excluded. The sector aggregate comes first, then property and production. Ridge uses the fixed sum-of-squares penalty of 1 on coefficients and an unpenalized intercept. Its target is the difference from persistence. The three-feature cap avoids fitting many correlated property proxies. No seasonal effects, elastic net, PCA, dynamic factor model or tuned hyperparameters were fitted in this release. The public report records each held-out forecast, actual outcome, input, train range and size, fitted transforms, exclusions, intercept and coefficients.

MAE and RMSE are in percentage points. Direction accuracy compares the sign of the predicted and realized change from the available persistence value. An exactly flat move is a third category. Pearson correlation uses forecasts versus outcomes on identical held-out months. Stability uses early and late test halves and reported per-fold coefficients. Approximate paired intervals on absolute error differences against M1 use Bartlett-weighted lag-2 serial covariance and a normal 95% multiplier. Excluded months make this an observed-case interval and the small sample makes it descriptive. The separate ±3-month Pearson analysis compares first-reported levels on shared observation months and records its sample and range. Positive lag means the feature period was earlier. Publication-constrained prediction is assessed only in the rolling backtests.

## Corrected results through October 2026

The [input correction](pmi-correction.md) reset the manufacturing calibration to a median of 48.1 and a scale of 0.14826 across 24 observations. The construction and services parameters are unchanged. The following results include the [year-end property backfill](real-estate-year-end.md).

| Model | Same month MAE | RMSE | Direction | Next period MAE | RMSE | Direction |
|---|---:|---:|---:|---:|---:|---:|
| M0 | 0.10000 | 0.11921 | 21.1% | 0.17222 | 0.20138 | 16.7% |
| M1 | 0.09972 | 0.11795 | 42.1% | 0.17730 | 0.21083 | 50.0% |
| M2 | 0.09993 | 0.11727 | 42.1% | 0.17978 | 0.20960 | 50.0% |
| M3 | 0.09443 | 0.11540 | 47.4% | 0.18616 | 0.20956 | 44.4% |
| M4 | 0.09409 | 0.11588 | 52.6% | 0.16912 | 0.19049 | 50.0% |
| M5 | Unavailable | | | Unavailable | | |

Each horizon has 37 eligible cases. Same-month testing covers 19 months from November 2024 through October 2026. Next-period testing covers 18 months from February 2025 through October 2026. Incomplete features excluded four and three cases respectively. Forecast origins, outcomes, training windows and persistence estimates match the pre-correction comparisons on those months.

M4's next-period MAE was 0.00818 percentage points below M1's. The paired interval for M4 minus M1 spans −0.06567 to +0.04931. M4 had higher error in the first half (0.19772 versus 0.19020) and lower error in the second (0.14051 versus 0.16440). All five next-period level correlations were negative. These short, unstable comparisons provide insufficient evidence to change the benchmark. M1 uses the study's own origins and ridge fitting, so its results differ from the [classic 20-fold PMI experiment](methodology.md).

[Out-of-sample folds and metrics](../public/data/research-models.json) · [Research series and their provenance](multidimensional-data.md)
