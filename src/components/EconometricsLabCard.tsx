import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitCompareArrows,
  Play,
  Sliders,
} from 'lucide-react';
import type { ProjectData } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import {
  extractNumericSeriesFromProject,
  parseNumericToken,
  runAdfTest,
  runArdlEstimation,
  runBidirectionalGrangerTest,
  type AdfTrend,
  type NumericSeries,
} from '../utils/econometricsEngine';

interface EconometricsLabCardProps {
  projectData: ProjectData;
  initialTab?: 'adf' | 'granger' | 'ardl';
}

function parseManualVector(raw: string): number[] {
  return raw
    .split(/[\s,;|\n]+/)
    .map((tok) => parseNumericToken(tok))
    .filter((v): v is number => v !== null);
}

export function EconometricsLabCard({
  projectData,
  initialTab = 'adf',
}: EconometricsLabCardProps) {
  const { t } = useI18n();

  const extractedSeries = useMemo(
    () => extractNumericSeriesFromProject(projectData),
    [projectData]
  );

  const [tab, setTab] = useState<'adf' | 'granger' | 'ardl'>(initialTab);
  const [sourceMode, setSourceMode] = useState<'project' | 'manual'>(
    extractedSeries.length > 0 ? 'project' : 'manual'
  );

  const [selectedYId, setSelectedYId] = useState<string>(
    extractedSeries[0]?.id || ''
  );
  const [selectedXId, setSelectedXId] = useState<string>(
    extractedSeries[1]?.id || extractedSeries[0]?.id || ''
  );

  const [manualYName, setManualYName] = useState('Y');
  const [manualYText, setManualYText] = useState('');
  const [manualXName, setManualXName] = useState('X');
  const [manualXText, setManualXText] = useState('');

  const [adfTrend, setAdfTrend] = useState<AdfTrend>('c');
  const [adfAutoLag, setAdfAutoLag] = useState(true);
  const [adfLag, setAdfLag] = useState(1);

  const [grangerLag, setGrangerLag] = useState(2);

  const [ardlP, setArdlP] = useState(1);
  const [ardlQ, setArdlQ] = useState(1);

  const activeSeriesList: NumericSeries[] = useMemo(() => {
    if (sourceMode === 'project' && extractedSeries.length > 0) {
      return extractedSeries;
    }
    const manualList: NumericSeries[] = [];
    const yVec = parseManualVector(manualYText);
    if (yVec.length > 0) {
      manualList.push({
        id: 'manual_y',
        name: manualYName.trim() || 'Y',
        source: 'Manual',
        values: yVec,
      });
    }
    const xVec = parseManualVector(manualXText);
    if (xVec.length > 0) {
      manualList.push({
        id: 'manual_x',
        name: manualXName.trim() || 'X',
        source: 'Manual',
        values: xVec,
      });
    }
    return manualList;
  }, [sourceMode, extractedSeries, manualYName, manualYText, manualXName, manualXText]);

  const ySeries = useMemo(() => {
    if (sourceMode === 'manual') {
      return {
        id: 'manual_y',
        name: manualYName.trim() || 'Y',
        source: 'Manual',
        values: parseManualVector(manualYText),
      };
    }
    return (
      extractedSeries.find((s) => s.id === selectedYId) ||
      extractedSeries[0] ||
      null
    );
  }, [sourceMode, extractedSeries, selectedYId, manualYName, manualYText]);

  const xSeries = useMemo(() => {
    if (sourceMode === 'manual') {
      return {
        id: 'manual_x',
        name: manualXName.trim() || 'X',
        source: 'Manual',
        values: parseManualVector(manualXText),
      };
    }
    return (
      extractedSeries.find((s) => s.id === selectedXId) ||
      extractedSeries[1] ||
      extractedSeries[0] ||
      null
    );
  }, [sourceMode, extractedSeries, selectedXId, manualXName, manualXText]);

  const adfResult = useMemo(() => {
    if (!ySeries || ySeries.values.length === 0) return null;
    return runAdfTest(ySeries.values, {
      name: ySeries.name,
      trend: adfTrend,
      lag: adfAutoLag ? undefined : adfLag,
    });
  }, [ySeries, adfTrend, adfAutoLag, adfLag]);

  const grangerResult = useMemo(() => {
    if (!xSeries || !ySeries || xSeries.values.length === 0 || ySeries.values.length === 0) {
      return null;
    }
    return runBidirectionalGrangerTest(xSeries.values, ySeries.values, {
      xName: xSeries.name,
      yName: ySeries.name,
      lag: grangerLag,
    });
  }, [xSeries, ySeries, grangerLag]);

  const ardlResult = useMemo(() => {
    if (!ySeries || !xSeries || ySeries.values.length === 0 || xSeries.values.length === 0) {
      return null;
    }
    if (sourceMode === 'project' && ySeries.id === xSeries.id) {
      return null;
    }
    return runArdlEstimation(
      ySeries.values,
      [{ name: xSeries.name, values: xSeries.values }],
      { yName: ySeries.name, p: ardlP, q: ardlQ }
    );
  }, [sourceMode, ySeries, xSeries, ardlP, ardlQ]);

  const loadSampleData = () => {
    setSourceMode('manual');
    setManualYName('Gold_Price');
    setManualYText(
      '865.35, 922.5, 972.35, 1224.5, 1571.5, 1668.9, 1411.2, 1266.4, 1160.1, 1250.8, 1257.2, 1268.5, 1392.6, 1769.6, 1798.6, 1800.1, 1940.5, 2386.2, 2740.5'
    );
    setManualXName('G7_OFDI');
    setManualXText(
      '1420, 910, 1080, 1290, 1180, 1210, 1150, 1240, 1190, 1110, 980, 1040, 790, 1310, 1280, 1260, 1340, 1410, 1490'
    );
  };

  return (
    <div className="rounded-xl border border-sky-400/30 bg-[#080b13] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <div>
            <h4 className="text-xs font-semibold text-white uppercase tracking-[0.12em]">
              {t('econ.labTitle')}
            </h4>
            <p className="text-[11px] text-zinc-400">
              {t('econ.labSubtitle', { count: extractedSeries.length })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(['adf', 'granger', 'ardl'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTab(mode)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular border cursor-pointer transition-colors ${
                tab === mode
                  ? 'bg-sky-400 text-zinc-950 border-sky-400 font-semibold'
                  : 'bg-white/[0.03] border-white/12 text-zinc-300 hover:border-white/35'
              }`}
            >
              {mode === 'adf'
                ? 'ADF'
                : mode === 'granger'
                  ? 'Granger'
                  : 'ARDL (p,q)'}
            </button>
          ))}
        </div>
      </div>

      {/* Data Source Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={extractedSeries.length === 0}
            onClick={() => setSourceMode('project')}
            className={`px-2.5 py-1 rounded-md border cursor-pointer disabled:opacity-40 ${
              sourceMode === 'project'
                ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300 font-semibold'
                : 'border-white/12 bg-white/[0.02] text-zinc-400'
            }`}
          >
            {t('econ.sourceProject', { count: extractedSeries.length })}
          </button>
          <button
            type="button"
            onClick={() => setSourceMode('manual')}
            className={`px-2.5 py-1 rounded-md border cursor-pointer ${
              sourceMode === 'manual'
                ? 'border-sky-400/60 bg-sky-400/15 text-sky-300 font-semibold'
                : 'border-white/12 bg-white/[0.02] text-zinc-400'
            }`}
          >
            {t('econ.sourceManual')}
          </button>
        </div>

        {sourceMode === 'manual' && (
          <button
            type="button"
            onClick={loadSampleData}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-white/15 bg-white/[0.04] text-zinc-200 hover:border-white/40 cursor-pointer"
          >
            <Play className="w-3 h-3 text-emerald-400" />
            <span>{t('econ.loadSample')}</span>
          </button>
        )}
      </div>

      {/* Series Selector or Manual Input */}
      {sourceMode === 'project' && extractedSeries.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[10px] uppercase tracking-wider text-zinc-400">
              {tab === 'adf' ? t('econ.targetSeries') : t('econ.seriesY')}
            </span>
            <select
              value={ySeries?.id || ''}
              onChange={(e) => setSelectedYId(e.target.value)}
              className="mt-1 w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] outline-none"
            >
              {activeSeriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.values.length} obs · {s.source})
                </option>
              ))}
            </select>
          </label>

          {tab !== 'adf' && (
            <label className="block">
              <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                {t('econ.seriesX')}
              </span>
              <select
                value={xSeries?.id || ''}
                onChange={(e) => setSelectedXId(e.target.value)}
                className="mt-1 w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-2 text-xs text-[#E2E8F0] outline-none"
              >
                {activeSeriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.values.length} obs · {s.source})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <input
              value={manualYName}
              onChange={(e) => setManualYName(e.target.value)}
              placeholder="Y"
              className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-[#E2E8F0] outline-none"
            />
            <textarea
              rows={2}
              value={manualYText}
              onChange={(e) => setManualYText(e.target.value)}
              placeholder={t('econ.pasteValuesPh')}
              className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-1.5 font-mono-tabular text-[11px] text-[#E2E8F0] outline-none resize-y"
            />
          </div>
          {tab !== 'adf' && (
            <div className="space-y-1.5">
              <input
                value={manualXName}
                onChange={(e) => setManualXName(e.target.value)}
                placeholder="X"
                className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-1.5 text-xs text-[#E2E8F0] outline-none"
              />
              <textarea
                rows={2}
                value={manualXText}
                onChange={(e) => setManualXText(e.target.value)}
                placeholder={t('econ.pasteValuesPh')}
                className="w-full bg-[#0A0C12]/70 border border-white/[0.10] rounded-lg px-2.5 py-1.5 font-mono-tabular text-[11px] text-[#E2E8F0] outline-none resize-y"
              />
            </div>
          )}
        </div>
      )}

      {/* Parameters Bar */}
      <div className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] text-[11px]">
        <Sliders className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
        {tab === 'adf' && (
          <>
            <label className="flex items-center gap-1.5 text-zinc-300">
              <span>{t('econ.trendLabel')}</span>
              <select
                value={adfTrend}
                onChange={(e) => setAdfTrend(e.target.value as AdfTrend)}
                className="bg-black border border-white/15 rounded px-2 py-1 text-white outline-none"
              >
                <option value="c">Constante (c)</option>
                <option value="ct">Constante + Trend (ct)</option>
                <option value="n">Sans constante (n)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={adfAutoLag}
                onChange={(e) => setAdfAutoLag(e.target.checked)}
              />
              <span>Auto AIC</span>
            </label>
            {!adfAutoLag && (
              <label className="flex items-center gap-1.5 text-zinc-300">
                <span>Lag p:</span>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={adfLag}
                  onChange={(e) => setAdfLag(Math.max(0, Number(e.target.value)))}
                  className="w-14 bg-black border border-white/15 rounded px-2 py-1 text-white font-mono-tabular"
                />
              </label>
            )}
          </>
        )}

        {tab === 'granger' && (
          <label className="flex items-center gap-1.5 text-zinc-300">
            <span>Lag p:</span>
            <input
              type="number"
              min={1}
              max={8}
              value={grangerLag}
              onChange={(e) => setGrangerLag(Math.max(1, Number(e.target.value)))}
              className="w-14 bg-black border border-white/15 rounded px-2 py-1 text-white font-mono-tabular"
            />
          </label>
        )}

        {tab === 'ardl' && (
          <>
            <label className="flex items-center gap-1.5 text-zinc-300">
              <span>AR lag p:</span>
              <input
                type="number"
                min={1}
                max={6}
                value={ardlP}
                onChange={(e) => setArdlP(Math.max(1, Number(e.target.value)))}
                className="w-14 bg-black border border-white/15 rounded px-2 py-1 text-white font-mono-tabular"
              />
            </label>
            <label className="flex items-center gap-1.5 text-zinc-300">
              <span>X lag q:</span>
              <input
                type="number"
                min={0}
                max={6}
                value={ardlQ}
                onChange={(e) => setArdlQ(Math.max(0, Number(e.target.value)))}
                className="w-14 bg-black border border-white/15 rounded px-2 py-1 text-white font-mono-tabular"
              />
            </label>
          </>
        )}
      </div>

      {/* Results Display */}
      {tab === 'adf' && (
        !adfResult ? (
          <div className="text-xs text-zinc-400 p-3 rounded-lg bg-white/[0.02] border border-white/10">
            {t('econ.noSeriesHint')}
          </div>
        ) : !adfResult.ok ? (
          <div className="flex items-start gap-2 text-xs text-amber-300 p-3 rounded-lg bg-amber-500/10 border border-amber-400/35">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{adfResult.error}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">ADF τ-stat</div>
                <div className="font-mono-tabular text-sm font-bold text-white mt-0.5">
                  {adfResult.statistic.toFixed(4)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">p-val approx</div>
                <div className="font-mono-tabular text-sm font-bold text-sky-300 mt-0.5">
                  {adfResult.pValueApprox.toFixed(4)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">MacKinnon 5%</div>
                <div className="font-mono-tabular text-sm font-bold text-zinc-200 mt-0.5">
                  {adfResult.criticalValues.p5.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">{t('econ.orderLabel')}</div>
                <div
                  className={`font-mono-tabular text-sm font-bold mt-0.5 ${
                    adfResult.isStationaryAt5 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {adfResult.integrationOrder} (lag={adfResult.lag})
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular text-zinc-300 px-1">
              <span>
                N={adfResult.nEffective} · γ={adfResult.gamma.toFixed(4)} (SE{' '}
                {adfResult.gammaSe.toFixed(4)}) · R²={adfResult.r2.toFixed(3)}
              </span>
              <span>
                CV 1%: {adfResult.criticalValues.p1.toFixed(3)} · 10%:{' '}
                {adfResult.criticalValues.p10.toFixed(3)}
              </span>
            </div>

            {adfResult.warnings.map((w, idx) => (
              <div key={idx} className="text-[11px] text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'granger' && (
        !grangerResult ? (
          <div className="text-xs text-zinc-400 p-3 rounded-lg bg-white/[0.02] border border-white/10">
            {t('econ.needTwoSeries')}
          </div>
        ) : (
          <div className="space-y-2.5">
            {[grangerResult.xToY, grangerResult.yToX].map((res, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GitCompareArrows className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span className="text-xs font-medium text-white truncate">
                    {res.causeName} → {res.effectName}
                  </span>
                </div>
                {!res.ok ? (
                  <span className="text-[11px] text-amber-300">{res.error}</span>
                ) : (
                  <div className="flex items-center gap-3 font-mono-tabular text-[11px]">
                    <span className="text-zinc-300">
                      F({res.df1},{res.df2})={res.fStat.toFixed(3)}
                    </span>
                    <span className="text-sky-300">p={res.pValue.toFixed(4)}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        res.causalityAt5 ? 'text-emerald-400' : 'text-zinc-400'
                      }`}
                    >
                      {res.causalityAt5 && <CheckCircle2 className="w-3 h-3" />}
                      {res.causalityAt5 ? t('econ.causal5') : t('econ.nonCausal')}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'ardl' && (
        !ardlResult ? (
          <div className="text-xs text-zinc-400 p-3 rounded-lg bg-white/[0.02] border border-white/10">
            {t('econ.needTwoDistinct')}
          </div>
        ) : !ardlResult.ok || !ardlResult.ols ? (
          <div className="flex items-start gap-2 text-xs text-amber-300 p-3 rounded-lg bg-amber-500/10 border border-amber-400/35">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{ardlResult.error}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">R² / Adj. R²</div>
                <div className="font-mono-tabular text-xs font-bold text-white mt-0.5">
                  {ardlResult.ols.r2.toFixed(3)} / {ardlResult.ols.adjR2.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">AIC / DW</div>
                <div className="font-mono-tabular text-xs font-bold text-zinc-200 mt-0.5">
                  {ardlResult.ols.aic.toFixed(1)} / {ardlResult.ols.durbinWatson.toFixed(2)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">ECT λ</div>
                <div
                  className={`font-mono-tabular text-xs font-bold mt-0.5 ${
                    (ardlResult.speedOfAdjustment ?? 0) < 0
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }`}
                >
                  {ardlResult.speedOfAdjustment?.toFixed(4)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08]">
                <div className="text-[10px] text-zinc-400">Bounds F-stat</div>
                <div className="font-mono-tabular text-xs font-bold text-sky-300 mt-0.5">
                  {ardlResult.boundsFStat !== undefined
                    ? `${ardlResult.boundsFStat.toFixed(3)} (${ardlResult.cointegrationStatus})`
                    : '—'}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-lg border border-white/10">
              <table className="w-full text-[11px] font-mono-tabular">
                <thead className="bg-[#0A0C12]/80 text-[#94A3B8]">
                  <tr>
                    <th className="py-1.5 px-2.5 text-left">Param</th>
                    <th className="py-1.5 px-2.5 text-right">Coeff</th>
                    <th className="py-1.5 px-2.5 text-right">Std.Err</th>
                    <th className="py-1.5 px-2.5 text-right">t-stat</th>
                    <th className="py-1.5 px-2.5 text-right">p-val</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {ardlResult.ols.params.map((p) => (
                    <tr key={p.name} className="text-zinc-200">
                      <td className="py-1 px-2.5">{p.name}</td>
                      <td className="py-1 px-2.5 text-right">{p.estimate.toFixed(4)}</td>
                      <td className="py-1 px-2.5 text-right text-zinc-400">
                        {p.stdError.toFixed(4)}
                      </td>
                      <td className="py-1 px-2.5 text-right">{p.tStat.toFixed(3)}</td>
                      <td
                        className={`py-1 px-2.5 text-right ${
                          p.pValue < 0.05 ? 'text-emerald-400 font-semibold' : 'text-zinc-400'
                        }`}
                      >
                        {p.pValue.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ardlResult.longRunMultipliers.length > 0 && (
              <div className="text-[11px] font-mono-tabular text-zinc-300">
                {t('econ.longRunLabel')}:{' '}
                {ardlResult.longRunMultipliers
                  .map(
                    (lr) =>
                      `${lr.name}: θ=${
                        Number.isFinite(lr.multiplier) ? lr.multiplier.toFixed(4) : '∞'
                      }`
                  )
                  .join(' · ')}
              </div>
            )}

            {ardlResult.warnings.map((w, idx) => (
              <div key={idx} className="text-[11px] text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
