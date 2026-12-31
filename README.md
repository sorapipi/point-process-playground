# Point Process Playground

[![Live Demo](https://img.shields.io/badge/Live_Demo-Launch_Playground-4f46e5?style=for-the-badge)](https://sorapipi.github.io/point-process-playground/)
[![Deploy to GitHub Pages](https://github.com/sorapipi/point-process-playground/actions/workflows/deploy.yml/badge.svg)](https://github.com/sorapipi/point-process-playground/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-slate.svg)](LICENSE)

Explore how events trigger one another over time, across networks, and in space. **Point Process Playground** is a 100% client-side, zero-backend interactive sandbox for temporal and spatiotemporal point processes — running seeded simulations, exact Ogata thinning, multi-basis EM inference, and goodness-of-fit diagnostics directly in your browser using React, TypeScript, Web Workers, Canvas, and KaTeX.

**[Try it live → https://sorapipi.github.io/point-process-playground/](https://sorapipi.github.io/point-process-playground/)**

![Hidden Confounder and Spurious Granger Edges in Point Process Playground](docs/screenshots/lab3-confounder.png)

<table>
  <tr>
    <td width="50%">
      <img src="docs/screenshots/lab1-univariate.png" alt="Lab 1: Univariate Hawkes, Branching Genealogy, and Time-Rescaling Diagnostics" />
      <br />
      <sub><strong>Lab 1 · Univariate Hawkes &amp; Branching Tree</strong> — live conditional intensity, family genealogy arcs, click-to-shock, and Time-Rescaling Q–Q / KS test.</sub>
    </td>
    <td width="50%">
      <img src="docs/screenshots/lab4-spatiotemporal.png" alt="Lab 4: 2D Spatiotemporal ETAS Aftershock Cascades" />
      <br />
      <sub><strong>Lab 4 · 2D Spatiotemporal ETAS</strong> — interactive fault-line aftershock heatmap, spatial genealogy arrows, epicenter drops, and marginal intensity playback.</sub>
    </td>
  </tr>
</table>

| Experiment | Try this |
| --- | --- |
| 1 · Univariate & Tree | Compare a Poisson baseline with a bursty process, inject a shock and follow its descendants. |
| 2 · Multivariate E–I | Edit a signed network and compare excitation, inhibition and stability. |
| 3 · Hidden Confounder | Reveal a common driver and watch an apparent X → Y link change. |
| 4 · 2D Spatiotemporal | Drop an epicenter on a fault, scrub through aftershocks and trace a spatial family. |
| Fit CSV | Compare homogeneous Poisson and five-basis Hawkes fits on local timestamps, with Q–Q and KS diagnostics. |

> Looking for a sister sandbox or production Python engines? Explore Level-3 order-book cascades and market making in **[Microstructure Playground](https://sorapipi.github.io/microstructure-playground/)** ([source](https://github.com/sorapipi/microstructure-playground)), or see **[streamhawkes](https://github.com/sorapipi/streamhawkes)** (`O(1)` streaming Hawkes burst detection) and **[spatio-ab](https://github.com/sorapipi/spatio-ab)** (switchback and spatio-temporal A/B experimentation).

## Local development

Use Node.js 24 and npm to match CI. Local development also works with Node.js 26.

```sh
npm ci
npm run dev
```

```sh
npm test
npm run typecheck
npm run build
npm run preview
```

The production output in `dist/` can be served from a static HTTP server. The application runs locally in the browser. Fonts and KaTeX assets are bundled. No data service or external scripts are needed at runtime.

## Reproduce and export an experiment

**Share** copies a snapshot of the active lab as a `#s=` URL fragment. It stores the lab number, seed, parameters and view settings, including manual shocks. Opening the link replays the seed. Lab 4 opens paused at the saved time. Malformed links fall back to Lab 1. Use Share again after changing parameters. If clipboard access is unavailable, copy the updated address directly.

**Export** saves the primary canvas plots as a white-background PNG, the full simulated event table as CSV or the reproducible snapshot as JSON. Network node indices start at zero. Lab 3 exports the simulated Z events even when the estimator cannot see them. In Labs 1 and 4, event IDs survive chronological sorting and an empty parent field denotes a root. A truncated simulation exports only its retained events.

## Experiments

### Lab 1 · Univariate & Tree

The initial Bursty Hawkes preset uses seed 101. Select a preset or adjust a parameter to recompute the realization. Resimulate increments the seed. The shuffle button chooses a random seed. The reset icon restores the most recently selected preset and clears shocks.

- Hover or click an event in the rug to inspect its family. With the canvas focused, use left and right arrows to move between events and Escape to unpin.
- Click the intensity plot to add a forced event. This switches the simulator to thinning, so the whole realization can change. Clear shocks to reproduce the original unforced path with the same parameters and seed.
- Compare the two sequences of transformed waiting times in the diagnostics drawer. A point near the diagonal has an observed PIT close to its theoretical uniform quantile.

### Lab 2 · Multivariate E–I

Select an edge or edit its matrix cell. Column j sends to row i. The signed weight is the integral of the normalized exponential kernel. The editor accepts weights from −2 to 2 and applies a common decay rate. The engine also accepts a full matrix of decay rates. Move across the tracks to compare rates at one time, then open the KS drawer for tests on each node's own compensator.

The simulator drops inhibition from the proposal bound because the rate can rise as negative contributions decay. The 2,500-event limit ends the displayed time window and disables diagnostics. The spectral gauge shows the radii of A and its entrywise absolute value. Only the latter being below one is used to certify stability. A higher value is inconclusive for a signed network.

### Lab 3 · Hidden Confounder

Start with seed 101 and the classic preset. Z has baseline 0.8 and self-weight 0.45. It drives X through an exponential of rate 4 and Y through an Erlang-2 pulse peaking at time 1. Both paths have mass 0.7. X and Y have baselines 0.08. The direct X → Y weight starts at zero. Both the optional direct edge and Z self-edge use rate 2. Reveal Z to refit the same realization. The timeline shows generating intensities, while the estimated graph uses only the selected event streams.

With the wave preset the default direct weight is zero, giving independent inhomogeneous Poisson processes. Revealing the wave supplies its known phase, period and amplitude to the estimator, which fits a separate baseline multiplier for each node. Raising the direct weight adds an exponential response in Y. This experiment illustrates adjustment with a known driver. It does not estimate the wave from data.

The edge table reports all row-wise likelihood-ratio tests, including self-links. Each compares the full row against a refit with one source masked. The five nonnegative basis weights use a conservative χ²₅ Wilks reference without multiplicity correction. A predictive edge need not be causal. Results vary with seed and horizon, and p-values need not decrease monotonically.

### Lab 4 · 2D Spatiotemporal

The ETAS sandbox uses an exponential time kernel and isotropic Gaussian spatial offsets. Compare **Aftershock Clustering**, **Epidemic Wave Diffusion**, **Urban Hotspot Cascade** and the **Spatial Poisson Null**. Play from the initial snapshot at t = 24, reset to zero or drag across the rate strip. Click empty space to add a shock, click a marker to pin its family or Shift-click to place a shock on a marker. Clear shocks to recover the seeded background.

```math
\lambda(t,x,y)=\mu_0 f(x,y)+
\sum_{t_i \lt t} n\beta e^{-\beta(t-t_i)}
\frac{\exp\!\left(-\frac{(x-x_i)^2+(y-y_i)^2}{2\sigma^2}\right)}{2\pi\sigma^2}.
```

The background density integrates to one on the unit square. Immigrants are uniform, concentrated around three Gaussian centers or drawn along a diagonal fault with perpendicular standard deviation 0.05. The map uses the lower-left corner as (0, 0). Color encodes intensity on a square-root scale. Ring size indicates event age.

Each parent proposes a Poisson number of children with mean `n × (1 − exp(−β(T − tᵢ)))`. The simulator samples delays by the truncated exponential inverse CDF and offsets by Box–Muller. Children landing outside the square disappear. Thus n describes reproduction in unbounded space and time. Values at or above one are allowed. The breadth-first simulation stops at 1,500 events and flags incomplete paths.

The map evaluates a 64 × 64 grid and drops terms whose temporal decay factor is at most 10⁻⁴. The strip uses the full temporal sum `μ₀ + Σ nβ exp(−β(t − tᵢ))` before spatial losses. Its values can exceed the integral of the displayed field near a boundary.

### Fit CSV · Offline diagnostics

Select **Fit CSV** and try either sample, paste one numeric timestamp per line or drop a local `.csv` or `.txt` file up to 2 MB. A header is optional.

```csv
timestamp
100.2
101.7
101.9
103.5
```

The worker sorts finite values, keeps the earliest 5,000 with a warning if needed, and subtracts the first time. Use at least two distinct timestamps. The first-to-last span defines T. The Poisson MLE uses N/T, while the Hawkes fit uses the same five nonnegative bases as Lab 3. Choose time units appropriate to their fixed decay rates. The reported branching ratio sums the fitted kernel weights.

The likelihood-ratio verdict uses a χ²₅ reference at 5%. The Q–Q plot compares transformed successive waits with uniform quantiles, excluding the artificial wait to time zero. Ties can introduce zero waits. Both the KS band and likelihood-ratio calibration are approximate. A significant result can also reflect a changing baseline or a missing driver.

The fit runs locally. File contents and pasted text stay out of the URL, downloads and network requests. Closing the dialog clears the input and its fitted results.

## Deploy to GitHub Pages

1. In the GitHub repository, open **Settings → Pages** and select **GitHub Actions** as the publishing source. See [GitHub’s custom Pages workflow guide](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).
2. Push to `main` or run **Deploy playground to GitHub Pages** manually from the Actions tab.
3. [The workflow](.github/workflows/deploy.yml) runs `npm ci`, `npm test`, `npm run typecheck` and `npm run build`. Only a successful build uploads `dist/`. The deployment job publishes the artifact to the `github-pages` environment.
4. Open the URL from the deployment job: [https://sorapipi.github.io/point-process-playground/](https://sorapipi.github.io/point-process-playground/). Relative asset URLs support project subpaths and custom domains.

## Design

- `src/engine/prng.ts` provides seeded Mulberry32 sampling. The general Poisson helper uses a normal approximation from mean 30. The cluster sampler instead sums independent draws of mean at most 25 to retain the exact Poisson law.
- `src/engine/kernels.ts` defines the three causal kernels, their integrated masses and inverse sampling on the observation window. Erlang-2 uses bisection to floating-point precision.
- `src/engine/simulate1d.ts` implements breadth-first clusters and Ogata thinning. Event IDs remain stable through time sorting. The intensity grid includes left and right limits at every event. Exponential and Erlang sweeps cache zeroth and first exponentially weighted moments.
- `src/engine/diagnostics.ts` integrates linear nonnegative intensities analytically and uses adaptive composite Simpson quadrature on each continuous interval otherwise. The two-sided KS distance checks both sides of each empirical CDF step.
- `src/engine/simulateMulti.ts` implements marked thinning, event-aligned curves and per-node quadrature. `spectrum.ts` splits the directed graph into strongly connected components and applies double-shift QR and analytic 2×2 eigenvalues.
- `src/engine/confounder.ts` reuses marked thinning with a future bound at the delayed response's maximum. A 12,000-event safeguard prevents fitting an incomplete Lab 3 sample.
- `src/engine/estimatorEm.ts` caches predictable exponential (rates 0.6, 2, 4) and Erlang-2 (rates 1, 2.2) responses in O(NKM) space. EM uses exact finite-window exposures and O(NKM) work per full sweep, with extra row refits for the tests. Each fit stops at a log-likelihood change below 1e−8 or 500 updates. Overlapping bases can converge slowly. The reported estimates are finite-iteration fits.
- `src/engine/__tests__/` contains reproducible analytic and Monte Carlo checks. Run `npm test -- --reporter=verbose --silent=false` to see numerical summaries. A separate TypeScript configuration checks the engine without DOM types.
- `src/simulation.worker.ts` and `src/useSimulation.ts` dispatch typed requests, cancel superseded workers and discard stale replies. React keeps lab state across tab changes. SVG networks and high-DPI canvas plots share the same seeded simulations.

## Interpretation and limits

The process starts with empty history at zero. The stationary mean is a long-window approximation. A nonnegative linear model has an immigrant/offspring representation. With shocks, positive linear thinning assigns a parent using the accepted proposal's intensity mark. Physical shocks are roots. For clipped inhibition and Softplus there is no such tree. The displayed integral then describes the kernel only. The near-critical display interval is [0.9, 1).

Thinning omits negative terms in the upper bound. Each Erlang pulse is bounded by its maximum over all remaining ages. Deterministic arrivals interrupt the proposal interval. A limit of 2,000 events includes forced arrivals. The capped branching sample may omit earlier events from unexplored families, so it is incomplete and diagnostics are suppressed.

The compensator includes forced arrivals in history but evaluates waiting times only at stochastic events, starting at zero. The homogeneous comparison uses the stochastic count divided by T. The band uses the requested asymptotic 1.36/√N cutoff. Its interpretation is approximate for small N and for the fitted baseline. A pass means that the test did not reject uniformity.

## Related projects

- **[Microstructure Playground](https://sorapipi.github.io/microstructure-playground/)** ([source](https://github.com/sorapipi/microstructure-playground)) — Sister zero-backend interactive sandbox coupling a FIFO Level-3 limit order book and 6D Hawkes order flow to Avellaneda–Stoikov market making, Almgren–Chriss execution, and local CSV stylized-facts diagnostics.
- **[streamhawkes](https://github.com/sorapipi/streamhawkes)** — Production Python `O(1)` streaming multivariate Hawkes burst detection and cascade attribution engine (`pip install streamhawkes`).
- **[spatio-ab](https://github.com/sorapipi/spatio-ab)** — Python design, simulation, and audit toolkit for switchback, cluster, and spatio-temporal A/B experiments (`pip install spatio-ab`).

## License

MIT. Third-party packages and fonts retain their respective licenses.
