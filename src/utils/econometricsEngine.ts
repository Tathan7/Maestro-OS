import type { Pole, ProjectData, SubSphere } from '../types/maestro';

export interface NumericSeries {
  id: string;
  name: string;
  source: string;
  values: number[];
  labels?: string[];
}

export interface OlsParamEstimate {
  name: string;
  estimate: number;
  stdError: number;
  tStat: number;
  pValue: number;
}

export interface OlsResult {
  n: number;
  k: number;
  df: number;
  params: OlsParamEstimate[];
  residuals: number[];
  fitted: number[];
  rss: number;
  tss: number;
  r2: number;
  adjR2: number;
  sigma2: number;
  aic: number;
  bic: number;
  durbinWatson: number;
  fStat: number;
  fPValue: number;
}

export type AdfTrend = 'n' | 'c' | 'ct';

export interface EconometricMessage {
  key: string;
  params?: Record<string, string | number>;
  fallback: string;
}

export interface AdfTestResult {
  ok: boolean;
  seriesName: string;
  nTotal: number;
  nEffective: number;
  lag: number;
  trend: AdfTrend;
  statistic: number;
  gamma: number;
  gammaSe: number;
  pValueApprox: number;
  criticalValues: {
    p1: number;
    p5: number;
    p10: number;
  };
  isStationaryAt1: boolean;
  isStationaryAt5: boolean;
  isStationaryAt10: boolean;
  integrationOrder: 'I(0)' | 'I(1)' | 'I(>=2)' | 'indeterminate';
  diffStatistic?: number;
  r2: number;
  aic: number;
  warnings: string[];
  warningMessages?: EconometricMessage[];
  error?: string;
  errorMessage?: EconometricMessage;
}

export interface GrangerDirectionResult {
  ok: boolean;
  causeName: string;
  effectName: string;
  lag: number;
  nTotal: number;
  nEffective: number;
  fStat: number;
  df1: number;
  df2: number;
  pValue: number;
  rssRestricted: number;
  rssUnrestricted: number;
  r2Restricted: number;
  r2Unrestricted: number;
  sumCauseCoeffs: number;
  causalityAt1: boolean;
  causalityAt5: boolean;
  causalityAt10: boolean;
  warnings: string[];
  warningMessages?: EconometricMessage[];
  error?: string;
  errorMessage?: EconometricMessage;
}

export interface BidirectionalGrangerResult {
  xToY: GrangerDirectionResult;
  yToX: GrangerDirectionResult;
}

export interface ArdlLongRunCoeff {
  name: string;
  multiplier: number;
  shortRunSum: number;
}

export interface ArdlEstimationResult {
  ok: boolean;
  yName: string;
  xNames: string[];
  p: number;
  q: number;
  nTotal: number;
  nEffective: number;
  ols?: OlsResult;
  speedOfAdjustment?: number; // lambda = sum(phi) - 1 (must be < 0 for convergence)
  longRunMultipliers: ArdlLongRunCoeff[];
  boundsFStat?: number;
  boundsDf1?: number;
  boundsDf2?: number;
  boundsCritical5?: { i0: number; i1: number };
  boundsCritical10?: { i0: number; i1: number };
  cointegrationStatus?:
    | 'cointegrated'
    | 'inconclusive'
    | 'no_cointegration'
    | 'unavailable';
  warnings: string[];
  warningMessages?: EconometricMessage[];
  error?: string;
  errorMessage?: EconometricMessage;
}

export interface ProjectEconometricSummary {
  series: NumericSeries[];
  adfResults: AdfTestResult[];
  grangerPairs: GrangerDirectionResult[];
}

/* ============================================================================
 * 1. Exact Mathematical Distributions (Log-Gamma, Beta, Student-t, F-dist)
 * ========================================================================== */

export function logGamma(z: number): number {
  const coeffs = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (z < 0.5) {
    return (
      Math.log(Math.PI) - Math.log(Math.sin(Math.PI * z)) - logGamma(1 - z)
    );
  }
  const shifted = z - 1;
  let x = coeffs[0];
  for (let i = 1; i < coeffs.length; i++) {
    x += coeffs[i] / (shifted + i);
  }
  const t = shifted + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) +
    (shifted + 0.5) * Math.log(t) -
    t +
    Math.log(x)
  );
}

function betacf(a: number, b: number, x: number): number {
  const maxIter = 200;
  const eps = 3e-14;
  const fpMin = 1e-30;

  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < fpMin) d = fpMin;
  d = 1 / d;
  let h = d;

  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    h *= d * c;

    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < fpMin) d = fpMin;
    c = 1 + aa / c;
    if (Math.abs(c) < fpMin) c = fpMin;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < eps) break;
  }
  return h;
}

export function regularizedIncompleteBeta(
  x: number,
  a: number,
  b: number
): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) -
      logGamma(a) -
      logGamma(b) +
      a * Math.log(x) +
      b * Math.log(1 - x)
  );
  if (x < (a + 1) / (a + b + 2)) {
    return Math.min(1, Math.max(0, (bt * betacf(a, b, x)) / a));
  }
  return Math.min(1, Math.max(0, 1 - (bt * betacf(b, a, 1 - x)) / b));
}

export function studentTPValue(tStat: number, df: number): number {
  if (!Number.isFinite(tStat) || df <= 0) return 1;
  const x = df / (df + tStat * tStat);
  return regularizedIncompleteBeta(x, df / 2, 0.5);
}

export function fTestPValue(fStat: number, df1: number, df2: number): number {
  if (!Number.isFinite(fStat) || fStat <= 0 || df1 <= 0 || df2 <= 0) return 1;
  const x = df2 / (df2 + df1 * fStat);
  return regularizedIncompleteBeta(x, df2 / 2, df1 / 2);
}

function normalCdf(z: number): number {
  // Abramowitz & Stegun 7.1.26 erf approximation (max err 1.5e-7)
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) *
      t +
      0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

/* ============================================================================
 * 2. Linear Algebra & OLS Engine
 * ========================================================================== */

export function invertMatrix(matrix: number[][]): number[][] {
  const n = matrix.length;
  if (n === 0) throw new Error('Empty matrix cannot be inverted.');
  const aug: number[][] = matrix.map((row, i) => {
    if (row.length !== n) {
      throw new Error('Matrix must be square for inversion.');
    }
    const idRow = new Array<number>(n).fill(0);
    idRow[i] = 1;
    return [...row, ...idRow];
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(aug[r][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = r;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-12) {
      throw new Error(
        'Collinear or near-singular design matrix (perfect collinearity or constant regressor).'
      );
    }
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = 0; j < 2 * n; j++) {
      aug[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r][col];
      if (factor === 0) continue;
      for (let j = 0; j < 2 * n; j++) {
        aug[r][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

export function olsRegression(
  y: number[],
  X: number[][],
  paramNames?: string[],
  hasIntercept = true
): OlsResult {
  const n = y.length;
  if (n === 0 || X.length !== n) {
    throw new Error('Dependent vector Y and design matrix X must have matching non-zero length.');
  }
  const k = X[0]?.length ?? 0;
  if (k === 0) {
    throw new Error('Design matrix X must have at least one regressor.');
  }
  const df = n - k;
  if (df <= 0) {
    throw new Error(
      `Insufficient degrees of freedom (observations n=${n}, parameters k=${k}).`
    );
  }

  for (let i = 0; i < n; i++) {
    if (!Number.isFinite(y[i])) {
      throw new Error(`Non-finite observation in Y at index ${i}.`);
    }
    if (X[i].length !== k) {
      throw new Error(`Row ${i} of X has ${X[i].length} columns, expected ${k}.`);
    }
    for (let j = 0; j < k; j++) {
      if (!Number.isFinite(X[i][j])) {
        throw new Error(`Non-finite regressor value at X[${i}][${j}].`);
      }
    }
  }

  // XtX (k x k) and Xty (k)
  const xtx: number[][] = Array.from({ length: k }, () =>
    new Array<number>(k).fill(0)
  );
  const xty = new Array<number>(k).fill(0);

  for (let i = 0; i < n; i++) {
    const row = X[i];
    const yi = y[i];
    for (let a = 0; a < k; a++) {
      const xa = row[a];
      xty[a] += xa * yi;
      for (let b = a; b < k; b++) {
        xtx[a][b] += xa * row[b];
      }
    }
  }
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < a; b++) {
      xtx[a][b] = xtx[b][a];
    }
  }

  const xtxInv = invertMatrix(xtx);

  const beta = new Array<number>(k).fill(0);
  for (let a = 0; a < k; a++) {
    let sum = 0;
    for (let b = 0; b < k; b++) {
      sum += xtxInv[a][b] * xty[b];
    }
    beta[a] = sum;
  }

  const fitted = new Array<number>(n);
  const residuals = new Array<number>(n);
  let yMean = 0;
  for (let i = 0; i < n; i++) yMean += y[i];
  yMean /= n;

  let rss = 0;
  let tss = 0;
  let tssUncentered = 0;
  for (let i = 0; i < n; i++) {
    let yHat = 0;
    for (let j = 0; j < k; j++) {
      yHat += X[i][j] * beta[j];
    }
    const res = y[i] - yHat;
    fitted[i] = yHat;
    residuals[i] = res;
    rss += res * res;
    const dMean = y[i] - yMean;
    tss += dMean * dMean;
    tssUncentered += y[i] * y[i];
  }

  const refTss = hasIntercept ? tss : tssUncentered;
  const r2 = refTss > 1e-18 ? Math.max(0, Math.min(1, 1 - rss / refTss)) : 0;
  const adjR2 =
    hasIntercept && n > k && n > 1
      ? 1 - (1 - r2) * ((n - 1) / (n - k))
      : r2;

  const sigma2 = rss / df;

  const params: OlsParamEstimate[] = beta.map((b, j) => {
    const varJ = Math.max(0, sigma2 * xtxInv[j][j]);
    const se = Math.sqrt(varJ);
    const tStat = se > 1e-15 ? b / se : 0;
    const pValue = se > 1e-15 ? studentTPValue(tStat, df) : 1;
    return {
      name: paramNames?.[j] ?? `X${j}`,
      estimate: b,
      stdError: se,
      tStat,
      pValue,
    };
  });

  const safeRssPerN = Math.max(rss / n, 1e-18);
  const aic = n * Math.log(safeRssPerN) + 2 * k;
  const bic = n * Math.log(safeRssPerN) + k * Math.log(n);

  let dwNum = 0;
  for (let i = 1; i < n; i++) {
    const diff = residuals[i] - residuals[i - 1];
    dwNum += diff * diff;
  }
  const durbinWatson = rss > 1e-18 ? dwNum / rss : 2;

  let fStat = 0;
  let fPValue = 1;
  const regressorsDf = hasIntercept ? k - 1 : k;
  if (regressorsDf > 0 && df > 0 && rss > 1e-18 && refTss > rss) {
    fStat = ((refTss - rss) / regressorsDf) / (rss / df);
    fPValue = fTestPValue(fStat, regressorsDf, df);
  }

  return {
    n,
    k,
    df,
    params,
    residuals,
    fitted,
    rss,
    tss: refTss,
    r2,
    adjR2,
    sigma2,
    aic,
    bic,
    durbinWatson,
    fStat,
    fPValue,
  };
}

/* ============================================================================
 * 3. Augmented Dickey-Fuller (ADF) Test with MacKinnon Critical Values
 * ========================================================================== */

// MacKinnon (1994 / 2010) response surface: CV(T) = b_inf + b_1 / T + b_2 / T^2
const MACKINNON_CV: Record<
  AdfTrend,
  {
    p1: [number, number, number];
    p5: [number, number, number];
    p10: [number, number, number];
  }
> = {
  c: {
    p1: [-3.43035, -6.5393, -16.786],
    p5: [-2.86154, -2.8903, -4.234],
    p10: [-2.56677, -1.5384, -2.809],
  },
  ct: {
    p1: [-3.95877, -9.0531, -28.428],
    p5: [-3.41049, -4.3904, -9.036],
    p10: [-3.12705, -2.5856, -3.925],
  },
  n: {
    p1: [-2.56574, -2.2358, -3.627],
    p5: [-1.941, -0.2686, 0],
    p10: [-1.61682, 0.2656, 0],
  },
};

function evalMacKinnon(coeffs: [number, number, number], T: number): number {
  const safeT = Math.max(T, 10);
  return coeffs[0] + coeffs[1] / safeT + coeffs[2] / (safeT * safeT);
}

function approxAdfPValue(
  tau: number,
  cv: { p1: number; p5: number; p10: number }
): number {
  if (!Number.isFinite(tau)) return 1;
  // Piecewise smooth calibration anchored on MacKinnon 1%, 5%, 10% critical values
  if (tau <= cv.p1) {
    const excess = cv.p1 - tau;
    return Math.max(0.0001, 0.01 * Math.exp(-excess * 1.6));
  }
  if (tau <= cv.p5) {
    const ratio = (tau - cv.p1) / Math.max(1e-6, cv.p5 - cv.p1);
    return 0.01 + ratio * 0.04;
  }
  if (tau <= cv.p10) {
    const ratio = (tau - cv.p5) / Math.max(1e-6, cv.p10 - cv.p5);
    return 0.05 + ratio * 0.05;
  }
  // Right tail approximation above 10% CV
  const shift = tau - cv.p10;
  return Math.min(0.9999, Math.max(0.1, 0.1 + 0.9 * (normalCdf(shift * 0.9 - 1.2816) - 0.1) / 0.9));
}

function fitAdfAtLag(
  clean: number[],
  lag: number,
  trend: AdfTrend
): {
  ols: OlsResult;
  gamma: number;
  gammaSe: number;
  tau: number;
} {
  const n = clean.length;
  const startT = lag + 1;
  const yDiff: number[] = [];
  const X: number[][] = [];
  const names: string[] = [];

  if (trend === 'c' || trend === 'ct') names.push('const');
  if (trend === 'ct') names.push('trend');
  names.push('y_{t-1}');
  for (let i = 1; i <= lag; i++) names.push(`dy_{t-${i}}`);

  for (let t = startT; t < n; t++) {
    yDiff.push(clean[t] - clean[t - 1]);
    const row: number[] = [];
    if (trend === 'c' || trend === 'ct') row.push(1);
    if (trend === 'ct') row.push(t);
    row.push(clean[t - 1]);
    for (let i = 1; i <= lag; i++) {
      row.push(clean[t - i] - clean[t - i - 1]);
    }
    X.push(row);
  }

  const ols = olsRegression(yDiff, X, names, trend !== 'n');
  const gammaIdx = trend === 'ct' ? 2 : trend === 'c' ? 1 : 0;
  const gammaParam = ols.params[gammaIdx];
  return {
    ols,
    gamma: gammaParam.estimate,
    gammaSe: gammaParam.stdError,
    tau: gammaParam.tStat,
  };
}

function hasVariance(arr: number[]): boolean {
  if (arr.length < 2) return false;
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  let ss = 0;
  for (const v of arr) ss += (v - mean) * (v - mean);
  return ss / arr.length > 1e-14;
}

export function runAdfTest(
  rawValues: number[],
  options?: {
    name?: string;
    lag?: number;
    maxLag?: number;
    trend?: AdfTrend;
    checkFirstDiff?: boolean;
  }
): AdfTestResult {
  const seriesName = options?.name || 'Series';
  const trend: AdfTrend = options?.trend ?? 'c';
  const warnings: string[] = [];
  const warningMessages: EconometricMessage[] = [];
  const pushWarn = (
    key: string,
    params: Record<string, string | number> | undefined,
    fallback: string
  ) => {
    warnings.push(fallback);
    warningMessages.push({ key, params, fallback });
  };

  const clean = rawValues.filter((v) => Number.isFinite(v));
  const dropped = rawValues.length - clean.length;
  if (dropped > 0) {
    pushWarn(
      'econ.warn.droppedAdf',
      { count: dropped },
      `${dropped} non-finite observation(s) removed before ADF estimation.`
    );
  }

  const emptyResult = (
    error: string,
    errorMessage?: EconometricMessage
  ): AdfTestResult => ({
    ok: false,
    seriesName,
    nTotal: clean.length,
    nEffective: 0,
    lag: options?.lag ?? 0,
    trend,
    statistic: Number.NaN,
    gamma: Number.NaN,
    gammaSe: Number.NaN,
    pValueApprox: 1,
    criticalValues: { p1: Number.NaN, p5: Number.NaN, p10: Number.NaN },
    isStationaryAt1: false,
    isStationaryAt5: false,
    isStationaryAt10: false,
    integrationOrder: 'indeterminate',
    r2: 0,
    aic: Number.NaN,
    warnings,
    warningMessages,
    error,
    errorMessage,
  });

  if (clean.length < 8) {
    const msg = `Minimum 8 valid observations required for ADF test (found ${clean.length}).`;
    return emptyResult(msg, {
      key: 'econ.err.adfMinObs',
      params: { count: clean.length },
      fallback: msg,
    });
  }
  if (!hasVariance(clean)) {
    const msg = 'Series is constant (zero variance); ADF cannot be estimated.';
    return emptyResult(msg, { key: 'econ.err.adfConstant', fallback: msg });
  }
  if (clean.length < 15) {
    pushWarn(
      'econ.warn.adfSmallSample',
      { count: clean.length },
      `Small sample size (n=${clean.length} < 15): asymptotic power of unit-root tests is reduced.`
    );
  }

  const detCols = trend === 'ct' ? 2 : trend === 'c' ? 1 : 0;
  const maxFeasibleLag = Math.max(0, clean.length - detCols - 5);
  const schwertCap = Math.floor(12 * Math.pow(clean.length / 100, 0.25));
  const maxLag = Math.min(
    maxFeasibleLag,
    options?.maxLag !== undefined ? Math.max(0, options.maxLag) : Math.max(1, schwertCap)
  );

  let chosenLag = 0;
  let bestFit: ReturnType<typeof fitAdfAtLag> | null = null;

  if (options?.lag !== undefined) {
    const reqLag = Math.max(0, Math.floor(options.lag));
    if (reqLag > maxFeasibleLag) {
      const msg = `Requested lag p=${reqLag} leaves too few degrees of freedom for n=${clean.length}.`;
      return emptyResult(msg, {
        key: 'econ.err.adfLagTooHigh',
        params: { lag: reqLag, count: clean.length },
        fallback: msg,
      });
    }
    chosenLag = reqLag;
    try {
      bestFit = fitAdfAtLag(clean, chosenLag, trend);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ADF estimation failed.';
      return emptyResult(msg, { key: 'econ.err.adfFailed', fallback: msg });
    }
  } else {
    // Select lag p in [0, maxLag] minimizing AIC on a comparable effective sample or per-fit AIC
    let bestAic = Infinity;
    for (let p = 0; p <= maxLag; p++) {
      try {
        const fit = fitAdfAtLag(clean, p, trend);
        if (fit.ols.aic < bestAic) {
          bestAic = fit.ols.aic;
          chosenLag = p;
          bestFit = fit;
        }
      } catch {
        // Skip collinear lag candidate
      }
    }
    if (!bestFit) {
      const msg = 'ADF regression matrix became singular for all candidate lags.';
      return emptyResult(msg, { key: 'econ.err.adfSingular', fallback: msg });
    }
  }

  const nEff = bestFit.ols.n;
  const cvSpec = MACKINNON_CV[trend];
  const criticalValues = {
    p1: evalMacKinnon(cvSpec.p1, nEff),
    p5: evalMacKinnon(cvSpec.p5, nEff),
    p10: evalMacKinnon(cvSpec.p10, nEff),
  };

  const stat = bestFit.tau;
  const isStationaryAt1 = stat < criticalValues.p1;
  const isStationaryAt5 = stat < criticalValues.p5;
  const isStationaryAt10 = stat < criticalValues.p10;
  const pValueApprox = approxAdfPValue(stat, criticalValues);

  let integrationOrder: AdfTestResult['integrationOrder'] = isStationaryAt5
    ? 'I(0)'
    : 'indeterminate';
  let diffStatistic: number | undefined;

  if (!isStationaryAt5 && (options?.checkFirstDiff ?? true) && clean.length >= 10) {
    const firstDiff = clean.slice(1).map((v, idx) => v - clean[idx]);
    if (hasVariance(firstDiff)) {
      const diffRes = runAdfTest(firstDiff, {
        name: `Δ(${seriesName})`,
        trend: trend === 'ct' ? 'c' : trend,
        maxLag: Math.max(0, Math.min(2, maxLag - 1)),
        checkFirstDiff: false,
      });
      if (diffRes.ok) {
        diffStatistic = diffRes.statistic;
        integrationOrder = diffRes.isStationaryAt5 ? 'I(1)' : 'I(>=2)';
      }
    }
  }

  return {
    ok: true,
    seriesName,
    nTotal: clean.length,
    nEffective: nEff,
    lag: chosenLag,
    trend,
    statistic: stat,
    gamma: bestFit.gamma,
    gammaSe: bestFit.gammaSe,
    pValueApprox,
    criticalValues,
    isStationaryAt1,
    isStationaryAt5,
    isStationaryAt10,
    integrationOrder,
    diffStatistic,
    r2: bestFit.ols.r2,
    aic: bestFit.ols.aic,
    warnings,
    warningMessages,
  };
}

/* ============================================================================
 * 4. Bivariate Granger Causality Test (X -> Y)
 * ========================================================================== */

function alignPair(
  xValues: number[],
  yValues: number[]
): { x: number[]; y: number[]; dropped: number; lengthMismatch: boolean } {
  const lengthMismatch = xValues.length !== yValues.length;
  const len = Math.min(xValues.length, yValues.length);
  const x: number[] = [];
  const y: number[] = [];
  let dropped = 0;

  for (let i = 0; i < len; i++) {
    if (Number.isFinite(xValues[i]) && Number.isFinite(yValues[i])) {
      x.push(xValues[i]);
      y.push(yValues[i]);
    } else {
      dropped++;
    }
  }
  return { x, y, dropped, lengthMismatch };
}

export function runGrangerCausalityTest(
  xValues: number[],
  yValues: number[],
  options?: { xName?: string; yName?: string; lag?: number }
): GrangerDirectionResult {
  const causeName = options?.xName || 'X';
  const effectName = options?.yName || 'Y';
  const lag = Math.max(1, Math.floor(options?.lag ?? 2));
  const warnings: string[] = [];
  const warningMessages: EconometricMessage[] = [];
  const pushWarn = (
    key: string,
    params: Record<string, string | number> | undefined,
    fallback: string
  ) => {
    warnings.push(fallback);
    warningMessages.push({ key, params, fallback });
  };

  const { x, y, dropped, lengthMismatch } = alignPair(xValues, yValues);
  if (lengthMismatch) {
    const common = Math.min(xValues.length, yValues.length);
    pushWarn(
      'econ.warn.lengthMismatchPair',
      { xLen: xValues.length, yLen: yValues.length, common },
      `Series length mismatch (${xValues.length} vs ${yValues.length}); truncated to common ${common} rows.`
    );
  }
  if (dropped > 0) {
    pushWarn(
      'econ.warn.droppedPairs',
      { count: dropped },
      `${dropped} pair(s) with missing/non-finite entries excluded.`
    );
  }

  const fail = (
    error: string,
    errorMessage?: EconometricMessage
  ): GrangerDirectionResult => ({
    ok: false,
    causeName,
    effectName,
    lag,
    nTotal: y.length,
    nEffective: 0,
    fStat: Number.NaN,
    df1: lag,
    df2: 0,
    pValue: 1,
    rssRestricted: Number.NaN,
    rssUnrestricted: Number.NaN,
    r2Restricted: 0,
    r2Unrestricted: 0,
    sumCauseCoeffs: 0,
    causalityAt1: false,
    causalityAt5: false,
    causalityAt10: false,
    warnings,
    warningMessages,
    error,
    errorMessage,
  });

  const minRequired = 2 * lag + 4;
  if (y.length < minRequired) {
    const msg = `Minimum ${minRequired} aligned finite observations required for Granger lag=${lag} (found ${y.length}).`;
    return fail(msg, {
      key: 'econ.err.grangerMinObs',
      params: { min: minRequired, lag, count: y.length },
      fallback: msg,
    });
  }
  if (!hasVariance(x) || !hasVariance(y)) {
    const msg = 'One of the series is constant (zero variance).';
    return fail(msg, { key: 'econ.err.grangerConstant', fallback: msg });
  }

  const nEff = y.length - lag;
  const yTarget: number[] = [];
  const XRestricted: number[][] = [];
  const XUnrestricted: number[][] = [];
  const rNames: string[] = ['const'];
  const uNames: string[] = ['const'];
  for (let i = 1; i <= lag; i++) {
    rNames.push(`${effectName}_{t-${i}}`);
    uNames.push(`${effectName}_{t-${i}}`);
  }
  for (let i = 1; i <= lag; i++) {
    uNames.push(`${causeName}_{t-${i}}`);
  }

  for (let t = lag; t < y.length; t++) {
    yTarget.push(y[t]);
    const rRow: number[] = [1];
    for (let i = 1; i <= lag; i++) rRow.push(y[t - i]);
    const uRow: number[] = [...rRow];
    for (let i = 1; i <= lag; i++) uRow.push(x[t - i]);
    XRestricted.push(rRow);
    XUnrestricted.push(uRow);
  }

  try {
    const resR = olsRegression(yTarget, XRestricted, rNames, true);
    const resU = olsRegression(yTarget, XUnrestricted, uNames, true);

    const df1 = lag;
    const df2 = nEff - (2 * lag + 1);
    if (df2 <= 0) {
      const msg = `Insufficient residual degrees of freedom (df2=${df2}).`;
      return fail(msg, {
        key: 'econ.err.grangerDf',
        params: { df2 },
        fallback: msg,
      });
    }

    const rssDiff = Math.max(0, resR.rss - resU.rss);
    const denom = Math.max(resU.rss / df2, 1e-18);
    const fStat = (rssDiff / df1) / denom;
    const pValue = fTestPValue(fStat, df1, df2);
    const sumCauseCoeffs = resU.params
      .slice(1 + lag)
      .reduce((acc, p) => acc + p.estimate, 0);

    if (nEff < 20) {
      pushWarn(
        'econ.warn.grangerSmallSample',
        { count: nEff },
        `Small effective sample (n_eff=${nEff} < 20): interpret asymptotic F-test cautiously.`
      );
    }

    return {
      ok: true,
      causeName,
      effectName,
      lag,
      nTotal: y.length,
      nEffective: nEff,
      fStat,
      df1,
      df2,
      pValue,
      rssRestricted: resR.rss,
      rssUnrestricted: resU.rss,
      r2Restricted: resR.r2,
      r2Unrestricted: resU.r2,
      sumCauseCoeffs,
      causalityAt1: pValue < 0.01,
      causalityAt5: pValue < 0.05,
      causalityAt10: pValue < 0.1,
      warnings,
      warningMessages,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Granger OLS estimation failed.';
    return fail(msg, { key: 'econ.err.grangerFailed', fallback: msg });
  }
}

export function runBidirectionalGrangerTest(
  xValues: number[],
  yValues: number[],
  options?: { xName?: string; yName?: string; lag?: number }
): BidirectionalGrangerResult {
  const xName = options?.xName || 'X';
  const yName = options?.yName || 'Y';
  const lag = options?.lag ?? 2;
  return {
    xToY: runGrangerCausalityTest(xValues, yValues, { xName, yName, lag }),
    yToX: runGrangerCausalityTest(yValues, xValues, {
      xName: yName,
      yName: xName,
      lag,
    }),
  };
}

/* ============================================================================
 * 5. ARDL(p, q) Estimation & Pesaran-Shin-Smith (2001) Bounds F-Test
 * ========================================================================== */

// Pesaran, Shin & Smith (2001) Table CI(iii) Case III (unrestricted intercept, no trend)
const PSS_BOUNDS_CASE3: Record<
  number,
  { p5: { i0: number; i1: number }; p10: { i0: number; i1: number } }
> = {
  1: { p5: { i0: 4.94, i1: 5.73 }, p10: { i0: 4.04, i1: 4.78 } },
  2: { p5: { i0: 3.79, i1: 4.85 }, p10: { i0: 3.17, i1: 4.14 } },
  3: { p5: { i0: 3.23, i1: 4.35 }, p10: { i0: 2.72, i1: 3.77 } },
  4: { p5: { i0: 2.86, i1: 4.01 }, p10: { i0: 2.45, i1: 3.52 } },
  5: { p5: { i0: 2.62, i1: 3.79 }, p10: { i0: 2.26, i1: 3.35 } },
};

export function runArdlEstimation(
  yValues: number[],
  regressors: Array<{ name: string; values: number[] }>,
  options?: { yName?: string; p?: number; q?: number }
): ArdlEstimationResult {
  const yName = options?.yName || 'Y';
  const p = Math.max(1, Math.floor(options?.p ?? 1));
  const q = Math.max(0, Math.floor(options?.q ?? 1));
  const xNames = regressors.map((r) => r.name);
  const warnings: string[] = [];
  const warningMessages: EconometricMessage[] = [];
  const pushWarn = (
    key: string,
    params: Record<string, string | number> | undefined,
    fallback: string
  ) => {
    warnings.push(fallback);
    warningMessages.push({ key, params, fallback });
  };

  const fail = (
    error: string,
    errorMessage?: EconometricMessage
  ): ArdlEstimationResult => ({
    ok: false,
    yName,
    xNames,
    p,
    q,
    nTotal: 0,
    nEffective: 0,
    longRunMultipliers: [],
    warnings,
    warningMessages,
    error,
    errorMessage,
  });

  if (regressors.length === 0) {
    const msg = 'At least one explanatory regressor X is required for ARDL(p, q).';
    return fail(msg, { key: 'econ.err.ardlNoRegressor', fallback: msg });
  }

  const allLengths = [yValues.length, ...regressors.map((r) => r.values.length)];
  const minLen = Math.min(...allLengths);
  const maxLen = Math.max(...allLengths);
  if (minLen !== maxLen) {
    pushWarn(
      'econ.warn.ardlLengthMismatch',
      { min: minLen, max: maxLen },
      `Series length mismatch (${minLen}..${maxLen}); truncated to ${minLen} rows.`
    );
  }

  const alignedY: number[] = [];
  const alignedX: number[][] = regressors.map(() => []);
  let dropped = 0;

  for (let i = 0; i < minLen; i++) {
    const valid =
      Number.isFinite(yValues[i]) &&
      regressors.every((r) => Number.isFinite(r.values[i]));
    if (valid) {
      alignedY.push(yValues[i]);
      regressors.forEach((r, kIdx) => alignedX[kIdx].push(r.values[i]));
    } else {
      dropped++;
    }
  }
  if (dropped > 0) {
    pushWarn(
      'econ.warn.droppedRows',
      { count: dropped },
      `${dropped} row(s) with missing or non-finite values dropped.`
    );
  }

  const maxLag = Math.max(p, q);
  const paramCount = 1 + p + regressors.length * (q + 1);
  const minNeeded = maxLag + paramCount + 2;
  if (alignedY.length < minNeeded) {
    const msg = `Insufficient observations for ARDL(${p}, ${q}) with ${regressors.length} regressor(s): need at least ${minNeeded}, got ${alignedY.length}.`;
    return fail(msg, {
      key: 'econ.err.ardlMinObs',
      params: { p, q, k: regressors.length, min: minNeeded, count: alignedY.length },
      fallback: msg,
    });
  }
  if (!hasVariance(alignedY)) {
    const msg = `Dependent variable ${yName} has zero variance.`;
    return fail(msg, {
      key: 'econ.err.ardlYConstant',
      params: { name: yName },
      fallback: msg,
    });
  }
  for (let kIdx = 0; kIdx < regressors.length; kIdx++) {
    if (!hasVariance(alignedX[kIdx])) {
      const msg = `Regressor ${regressors[kIdx].name} has zero variance.`;
      return fail(msg, {
        key: 'econ.err.ardlXConstant',
        params: { name: regressors[kIdx].name },
        fallback: msg,
      });
    }
  }

  // Build levels OLS for ARDL(p, q)
  const yTarget: number[] = [];
  const XDesign: number[][] = [];
  const paramNames: string[] = ['const'];
  for (let i = 1; i <= p; i++) paramNames.push(`${yName}_{t-${i}}`);
  for (const r of regressors) {
    for (let j = 0; j <= q; j++) {
      paramNames.push(j === 0 ? `${r.name}_t` : `${r.name}_{t-${j}}`);
    }
  }

  for (let t = maxLag; t < alignedY.length; t++) {
    yTarget.push(alignedY[t]);
    const row: number[] = [1];
    for (let i = 1; i <= p; i++) row.push(alignedY[t - i]);
    for (let kIdx = 0; kIdx < regressors.length; kIdx++) {
      for (let j = 0; j <= q; j++) {
        row.push(alignedX[kIdx][t - j]);
      }
    }
    XDesign.push(row);
  }

  let ols: OlsResult;
  try {
    ols = olsRegression(yTarget, XDesign, paramNames, true);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'ARDL OLS estimation failed.';
    return fail(msg, { key: 'econ.err.ardlFailed', fallback: msg });
  }

  const phiSum = ols.params
    .slice(1, 1 + p)
    .reduce((acc, item) => acc + item.estimate, 0);
  const speedOfAdjustment = phiSum - 1; // lambda = -(1 - sum(phi))
  const denom = 1 - phiSum;

  const longRunMultipliers: ArdlLongRunCoeff[] = [];
  let cursor = 1 + p;
  for (let kIdx = 0; kIdx < regressors.length; kIdx++) {
    const betaSum = ols.params
      .slice(cursor, cursor + q + 1)
      .reduce((acc, item) => acc + item.estimate, 0);
    cursor += q + 1;
    longRunMultipliers.push({
      name: regressors[kIdx].name,
      shortRunSum: betaSum,
      multiplier: Math.abs(denom) > 1e-8 ? betaSum / denom : Number.NaN,
    });
  }

  if (Math.abs(denom) <= 1e-8) {
    pushWarn(
      'econ.warn.ardlUnitRoot',
      undefined,
      'Sum of AR coefficients equals 1 (unit-root boundary): long-run multipliers are undefined.'
    );
  } else if (speedOfAdjustment >= 0) {
    pushWarn(
      'econ.warn.ardlNoConvergence',
      { lambda: speedOfAdjustment.toFixed(4) },
      `Speed of adjustment λ = ${speedOfAdjustment.toFixed(4)} >= 0 (no stable error-correction convergence toward equilibrium).`
    );
  }

  // Pesaran-Shin-Smith Case III ECM Joint Wald F-test on lagged levels:
  // ΔY_t = c + π_y Y_{t-1} + Σ π_{x,k} X_{k,t-1} + Σ_{i=1}^{p-1} γ_i ΔY_{t-i} + Σ_k Σ_{j=0}^{q-1} ω_{k,j} ΔX_{k,t-j} + ν_t
  let boundsFStat: number | undefined;
  let boundsDf1: number | undefined;
  let boundsDf2: number | undefined;
  let cointegrationStatus: ArdlEstimationResult['cointegrationStatus'] = 'unavailable';

  const kReg = regressors.length;
  const boundsCrit = PSS_BOUNDS_CASE3[Math.min(5, Math.max(1, kReg))];

  const ecmStart = Math.max(1, maxLag);
  const ecmDiffCount = (p - 1) + kReg * q;
  const ecmUnresCols = 1 + (1 + kReg) + ecmDiffCount;

  if (alignedY.length - ecmStart > ecmUnresCols + 2) {
    const dY: number[] = [];
    const ecmResX: number[][] = [];
    const ecmUnresX: number[][] = [];

    for (let t = ecmStart; t < alignedY.length; t++) {
      dY.push(alignedY[t] - alignedY[t - 1]);
      const diffPart: number[] = [];
      for (let i = 1; i <= p - 1; i++) {
        diffPart.push(alignedY[t - i] - alignedY[t - i - 1]);
      }
      for (let kIdx = 0; kIdx < kReg; kIdx++) {
        for (let j = 0; j < q; j++) {
          diffPart.push(alignedX[kIdx][t - j] - alignedX[kIdx][t - j - 1]);
        }
      }
      const resRow = [1, ...diffPart];
      const levelPart = [
        alignedY[t - 1],
        ...alignedX.map((arr) => arr[t - 1]),
      ];
      const unresRow = [1, ...levelPart, ...diffPart];
      ecmResX.push(resRow);
      ecmUnresX.push(unresRow);
    }

    try {
      const ecmR = olsRegression(dY, ecmResX, undefined, true);
      const ecmU = olsRegression(dY, ecmUnresX, undefined, true);
      const df1 = 1 + kReg;
      const df2 = ecmU.df;
      if (df2 > 0 && ecmU.rss > 1e-18) {
        const rssDiff = Math.max(0, ecmR.rss - ecmU.rss);
        boundsFStat = (rssDiff / df1) / (ecmU.rss / df2);
        boundsDf1 = df1;
        boundsDf2 = df2;

        if (boundsFStat > boundsCrit.p5.i1) {
          cointegrationStatus = 'cointegrated';
        } else if (boundsFStat < boundsCrit.p5.i0) {
          cointegrationStatus = 'no_cointegration';
        } else {
          cointegrationStatus = 'inconclusive';
        }
      }
    } catch {
      pushWarn(
        'econ.warn.boundsSingular',
        undefined,
        'Bounds ECM F-test matrix was singular; skipped cointegration test.'
      );
    }
  } else {
    pushWarn(
      'econ.warn.boundsShortSample',
      undefined,
      'Sample too short for unrestricted ECM Bounds F-test.'
    );
  }

  if (ols.n < 20) {
    pushWarn(
      'econ.warn.ardlSmallSample',
      { count: ols.n },
      `Small effective sample (n=${ols.n} < 20): Pesaran-Shin-Smith asymptotic bounds require larger samples for strict inference.`
    );
  }

  return {
    ok: true,
    yName,
    xNames,
    p,
    q,
    nTotal: alignedY.length,
    nEffective: ols.n,
    ols,
    speedOfAdjustment,
    longRunMultipliers,
    boundsFStat,
    boundsDf1,
    boundsDf2,
    boundsCritical5: boundsCrit.p5,
    boundsCritical10: boundsCrit.p10,
    cointegrationStatus,
    warnings,
    warningMessages,
  };
}

/* ============================================================================
 * 6. Multi-format Numeric Series Extractor & Project Statistical Summary
 * ========================================================================== */

export function parseNumericToken(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  // Reject ISO/European dates such as 2024-01-15, 2024/01/15, 15/01/2024
  if (/^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(s) || /^\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(s)) {
    return null;
  }
  // Reject strings containing multiple alphabetic words or non-unit letters
  let cleaned = s.replace(/[€$£¥%\s\u00A0]/g, '');
  if (!cleaned || /[a-zA-Z]/.test(cleaned.replace(/e[+-]?\d+$/i, ''))) {
    return null;
  }
  // Handle French decimal comma vs thousands comma
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    // e.g. "1234,56" -> "1234.56" (unless strictly "1,234,567")
    if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) {
      cleaned = cleaned.replace(/,/g, '');
    } else {
      cleaned = cleaned.replace(',', '.');
    }
  } else if (cleaned.includes(',') && cleaned.includes('.')) {
    // Assume comma is thousands separator e.g. "1,234.56"
    cleaned = cleaned.replace(/,/g, '');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

export function extractNumericSeriesFromText(
  text: string,
  sourceName: string
): NumericSeries[] {
  if (!text || text.trim().length === 0) return [];
  const results: NumericSeries[] = [];
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  // Pattern A: Excel/XLSX normalized lines from fileExtractor.ts:
  // "Sheet > Ligne 1 : [ColA = 120] · [ColB = 45.2]"
  const kvRegex = /\[([^=\]]+)\s*=\s*([^\]]+)\]/g;
  const colMap = new Map<string, number[]>();
  let matchedKvLines = 0;

  for (const line of lines) {
    let m: RegExpExecArray | null;
    let foundOnLine = false;
    kvRegex.lastIndex = 0;
    while ((m = kvRegex.exec(line)) !== null) {
      foundOnLine = true;
      const col = m[1].trim();
      const val = parseNumericToken(m[2]);
      if (val !== null) {
        const arr = colMap.get(col) || [];
        arr.push(val);
        colMap.set(col, arr);
      }
    }
    if (foundOnLine) matchedKvLines++;
  }

  if (matchedKvLines > 0) {
    let idx = 0;
    for (const [col, values] of colMap.entries()) {
      if (values.length >= 4 && hasVariance(values)) {
        results.push({
          id: `${sourceName}_kv_${idx++}`,
          name: col,
          source: sourceName,
          values,
        });
      }
    }
  }

  // Pattern B: Delimited CSV / TSV / Semicolon tables
  const delimiterCandidates = [',', ';', '\t', '|'];
  for (const delim of delimiterCandidates) {
    const splitRows = lines
      .filter((l) => !l.startsWith('En-têtes') && !l.startsWith('---') && l.includes(delim))
      .map((l) => l.split(delim).map((c) => c.trim().replace(/^"|"$/g, '')));
    if (splitRows.length < 5) continue;

    const header = splitRows[0];
    const colCount = header.length;
    if (colCount < 1) continue;

    const validDataRows = splitRows.slice(1).filter((r) => r.length === colCount);
    if (validDataRows.length < 4) continue;

    for (let c = 0; c < colCount; c++) {
      const colName = header[c] || `Col_${c + 1}`;
      // Skip if we already added this exact series from KV extraction
      if (results.some((r) => r.name === colName && r.source === sourceName)) continue;

      const vals: number[] = [];
      for (const r of validDataRows) {
        const num = parseNumericToken(r[c]);
        if (num !== null) vals.push(num);
      }
      if (vals.length >= 4 && vals.length >= validDataRows.length * 0.6 && hasVariance(vals)) {
        results.push({
          id: `${sourceName}_csv_${c}`,
          name: colName,
          source: sourceName,
          values: vals,
        });
      }
    }
    if (results.length > 0) break;
  }

  // Pattern C: Inline labeled arrays e.g. "Gold: [100, 102, 105, ...]" or "X = 1, 2, 3, ..."
  const arrayLineRegex = /^([A-Za-z0-9_\u00C0-\u017F\s().-]{1,40})\s*[:=]\s*\[?([\d\s.,+\-;eE-]+)\]?$/;
  let arrIdx = 0;
  for (const line of lines) {
    const m = line.match(arrayLineRegex);
    if (!m) continue;
    const label = m[1].trim();
    const rawParts = m[2].split(/[\s,;]+/).filter(Boolean);
    if (rawParts.length < 4) continue;
    const nums = rawParts.map((p) => parseNumericToken(p)).filter((v): v is number => v !== null);
    if (nums.length >= 4 && hasVariance(nums)) {
      if (!results.some((r) => r.name === label && r.source === sourceName)) {
        results.push({
          id: `${sourceName}_arr_${arrIdx++}`,
          name: label,
          source: sourceName,
          values: nums,
        });
      }
    }
  }

  return results;
}

export function extractNumericSeriesFromProject(
  projectData: ProjectData
): NumericSeries[] {
  const all: NumericSeries[] = [];
  const usedNames = new Map<string, number>();

  const pushUnique = (seriesList: NumericSeries[]) => {
    for (const s of seriesList) {
      const count = usedNames.get(s.name) || 0;
      usedNames.set(s.name, count + 1);
      all.push(
        count === 0
          ? s
          : { ...s, name: `${s.name} (${s.source})`, id: `${s.id}_${count}` }
      );
    }
  };

  const walkSub = (sub: SubSphere, pole: Pole) => {
    if (sub.rawContent && sub.rawContent.trim().length > 0) {
      const srcLabel = sub.file || `${pole.name} · ${sub.name}`;
      pushUnique(extractNumericSeriesFromText(sub.rawContent, srcLabel));
    }
    if (sub.children) {
      for (const child of sub.children) walkSub(child, pole);
    }
  };

  for (const pole of projectData.poles) {
    for (const sub of pole.subSpheres) {
      walkSub(sub, pole);
    }
  }

  if (projectData.importedPlanText) {
    pushUnique(
      extractNumericSeriesFromText(projectData.importedPlanText, projectData.title)
    );
  }

  return all;
}

export function computeProjectEconometricSummary(
  projectData: ProjectData
): ProjectEconometricSummary {
  const series = extractNumericSeriesFromProject(projectData);
  const adfResults: AdfTestResult[] = [];
  const grangerPairs: GrangerDirectionResult[] = [];

  for (const s of series.slice(0, 8)) {
    if (s.values.length >= 8) {
      adfResults.push(runAdfTest(s.values, { name: s.name, trend: 'c' }));
    }
  }

  const eligiblePairs = series.filter((s) => s.values.length >= 10).slice(0, 4);
  for (let i = 0; i < eligiblePairs.length; i++) {
    for (let j = i + 1; j < eligiblePairs.length; j++) {
      const bi = runBidirectionalGrangerTest(
        eligiblePairs[i].values,
        eligiblePairs[j].values,
        {
          xName: eligiblePairs[i].name,
          yName: eligiblePairs[j].name,
          lag: Math.min(2, Math.max(1, Math.floor((Math.min(eligiblePairs[i].values.length, eligiblePairs[j].values.length) - 6) / 3))),
        }
      );
      if (bi.xToY.ok) grangerPairs.push(bi.xToY);
      if (bi.yToX.ok) grangerPairs.push(bi.yToX);
    }
  }

  return { series, adfResults, grangerPairs };
}
