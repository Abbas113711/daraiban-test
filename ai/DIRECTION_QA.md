# Direction benchmark — research only

The task is to estimate a stock's direction from its own history and the rest of the market, not calculate hypothetical portfolio P/L. This experiment is not hooked up to the app, market alerts, or orders.

Pinned data: [Tehran Stock Analysis — analytics panel](https://github.com/mahdi-khayyatipour/tehran-stock-analysis/blob/c15f9c4db94ed4b2bad4ed72456aa51763671026/dashboard/Data/analytics_panel.csv). Download the raw CSV and run `OPENBLAS_NUM_THREADS=1 python ai/direction_benchmark.py analytics_panel.csv` (pandas 2.2.3, scikit-learn 1.8.0). The script checks the source checksum. It does not read any precomputed forward-return columns.

Target: adjusted close above/below the anchor by more than 1%, otherwise neutral. The 1/3/5/10/20 steps are sessions in the panel's union trading calendar, not the count of an individual symbol's trades. Missing endpoints are excluded. Training ends in 1401, calibration in 1402, test starts in 1403. Labels crossing a split are excluded from training and calibration. Compare event frequencies, symbol-only logistic model and the same logistic model augmented with breadth, mean returns and retail flows from *other* shares. Reports are mean multiclass Brier loss (lower is better). Dates, not individual rows, are grouped by month for exploratory resampling.

| Sessions | Test windows | Constant | Symbol only | With market context | 95% monthly bootstrap gain vs symbol only |
|---:|---:|---:|---:|---:|---:|
| 1 | 5,337 | .665419 | .630999 | .613108 | .008649 to .026913 |
| 3 | 5,232 | .629325 | .619032 | .608951 | .003211 to .016921 |
| 5 | 5,169 | .599398 | .591913 | .590741 | -.004044 to .006470 |
| 10 | 5,048 | .570806 | .560101 | .557150 | -.007836 to .013852 |
| 20 | 4,878 | .537907 | .535243 | .527784 | -.005155 to .020710 |

Market context helped most at 1 and 3 sessions in this sample; the longer-horizon intervals include zero. This is 15 stocks in three sectors from a secondary historical archive ending 1404/11/29, not whole-market coverage, new independent validation, profit or win rate. The horizons overlap and the resampling intervals are descriptive, not release criteria. Suspended or missing endpoints and survivorship can bias the test. Corporate-action adjustments, live availability, and disclosure history were not verified.

Live readiness check from this environment on 2026-12-15: the configured TSETMC endpoints for market watch, one instrument's closing history and its adjustment list returned HTTP 403; the checked Codal search route returned HTTP 503. This does not establish a service-wide outage. A permitted source with timestamped whole-market sessions, verified adjustments and a new chronological validation period is still required for a live probability feature.

## Historical inference build

To regenerate the small browser artifact, add `direction-artifact.js` as the second argument to `ai/direction_benchmark.py`. It contains the scaler and logistic coefficients for 1 and 3 sessions, validation temperature, and market-context features from the fixed out-of-sample anchor 1404/10/28. Runtime inference is computed from these weights when a symbol is selected, not a lookup of its realized move. It does not display the results of the validation dates as today's action. The JS tests compare the computed probabilities to the independent Python reference, and verify abstention on unavailable live data, missing or invalid features and ambiguous symbols.

The portable app continues to store data locally. The sample runs without a real holding, does not send it anywhere, and cannot emit live forecasts. A trustworthy production feed must supply dated adjusted closes, verified instrument identities, trading session calendar, sufficient market coverage, and retail flows; a separately validated model and calibrated out-of-time test are needed before opening a live inference route.
