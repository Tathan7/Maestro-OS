import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  GitCompareArrows,
  Play,
  Sliders,
} from 'lucide-react';
import type { LangCode, ProjectData } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { SimpleVocabBanner, VocabularyToggle } from './VocabularyToggle';
import { getEconometricsVocabHint, useVocabularyMode } from '../utils/vocabularyMode';
import {
  extractNumericSeriesFromProject,
  parseNumericToken,
  runAdfTest,
  runArdlEstimation,
  runBidirectionalGrangerTest,
  type AdfTrend,
  type ArdlEstimationResult,
  type EconometricMessage,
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

const CARD_SURFACE_STYLE = {
  backgroundColor: 'var(--surface-card)',
  borderColor: 'var(--surface-border)',
  color: 'var(--text-primary)',
};

const INSET_SURFACE_STYLE = {
  backgroundColor: 'var(--surface-canvas)',
  borderColor: 'var(--surface-border)',
  color: 'var(--text-primary)',
};

const FIELD_SURFACE_STYLE = {
  backgroundColor: 'var(--surface-canvas)',
  borderColor: 'var(--surface-border)',
  color: 'var(--text-primary)',
};

const PRIMARY_TEXT_STYLE = { color: 'var(--text-primary)' };
const SECONDARY_TEXT_STYLE = { color: 'var(--text-secondary)' };

export function EconometricsLabCard({
  projectData,
  initialTab = 'adf',
}: EconometricsLabCardProps) {
  const { lang, t } = useI18n();
  const { vocabMode } = useVocabularyMode();
  const econVocabHint = getEconometricsVocabHint(lang as LangCode, vocabMode);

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

  const formatMessage = (
    msg: EconometricMessage | undefined,
    fallback: string | undefined
  ): string => {
    if (msg) {
      const translated = t(msg.key, msg.params);
      if (translated && translated !== msg.key) return translated;
      return msg.fallback;
    }
    return fallback || '';
  };

  const formatOrder = (order: string): string => {
    if (order === 'indeterminate') return t('econ.orderIndeterminate');
    return order;
  };

  const formatCointegration = (
    status: ArdlEstimationResult['cointegrationStatus']
  ): string => {
    if (status === 'cointegrated') return t('econ.coint.cointegrated');
    if (status === 'no_cointegration') return t('econ.coint.none');
    if (status === 'inconclusive') return t('econ.coint.inconclusive');
    return t('econ.coint.unavailable');
  };

  const manualSourceLabel = t('econ.manualSource');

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
        source: manualSourceLabel,
        values: yVec,
      });
    }
    const xVec = parseManualVector(manualXText);
    if (xVec.length > 0) {
      manualList.push({
        id: 'manual_x',
        name: manualXName.trim() || 'X',
        source: manualSourceLabel,
        values: xVec,
      });
    }
    return manualList;
  }, [
    sourceMode,
    extractedSeries,
    manualYName,
    manualYText,
    manualXName,
    manualXText,
    manualSourceLabel,
  ]);

  const ySeries = useMemo(() => {
    if (sourceMode === 'manual') {
      return {
        id: 'manual_y',
        name: manualYName.trim() || 'Y',
        source: manualSourceLabel,
        values: parseManualVector(manualYText),
      };
    }
    return (
      extractedSeries.find((s) => s.id === selectedYId) ||
      extractedSeries[0] ||
      null
    );
  }, [
    sourceMode,
    extractedSeries,
    selectedYId,
    manualYName,
    manualYText,
    manualSourceLabel,
  ]);

  const xSeries = useMemo(() => {
    if (sourceMode === 'manual') {
      return {
        id: 'manual_x',
        name: manualXName.trim() || 'X',
        source: manualSourceLabel,
        values: parseManualVector(manualXText),
      };
    }
    return (
      extractedSeries.find((s) => s.id === selectedXId) ||
      extractedSeries[1] ||
      extractedSeries[0] ||
      null
    );
  }, [
    sourceMode,
    extractedSeries,
    selectedXId,
    manualXName,
    manualXText,
    manualSourceLabel,
  ]);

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
    <div
      className="maestro-surface-card rounded-xl border p-5 space-y-4"
      style={CARD_SURFACE_STYLE}
    >
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b pb-3"
        style={{ borderColor: 'var(--surface-border)' }}
      >
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-sky-400" />
          <div>
            <h4
              className="text-xs font-semibold uppercase tracking-[0.12em]"
              style={PRIMARY_TEXT_STYLE}
            >
              {t('econ.labTitle')}
            </h4>
            <p className="text-[11px]" style={SECONDARY_TEXT_STYLE}>
              {t('econ.labSubtitle', { count: extractedSeries.length })}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <VocabularyToggle variant="compact" className="mr-1" />
          {(['adf', 'granger', 'ardl'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setTab(mode)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-mono-tabular border cursor-pointer transition-colors ${
                tab === mode
                  ? 'bg-sky-400 text-zinc-950 border-sky-400 font-semibold'
                  : 'hover:opacity-90'
              }`}
              style={tab === mode ? undefined : INSET_SURFACE_STYLE}
            >
              {mode === 'adf'
                ? t('econ.tabAdf')
                : mode === 'granger'
                  ? t('econ.tabGranger')
                  : t('econ.tabArdl')}
            </button>
          ))}
        </div>
      </div>

      <SimpleVocabBanner hint={econVocabHint} />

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
                : ''
            }`}
            style={
              sourceMode === 'project'
                ? undefined
                : { ...INSET_SURFACE_STYLE, color: 'var(--text-secondary)' }
            }
          >
            {t('econ.sourceProject', { count: extractedSeries.length })}
          </button>
          <button
            type="button"
            onClick={() => setSourceMode('manual')}
            className={`px-2.5 py-1 rounded-md border cursor-pointer ${
              sourceMode === 'manual'
                ? 'border-sky-400/60 bg-sky-400/15 text-sky-300 font-semibold'
                : ''
            }`}
            style={
              sourceMode === 'manual'
                ? undefined
                : { ...INSET_SURFACE_STYLE, color: 'var(--text-secondary)' }
            }
          >
            {t('econ.sourceManual')}
          </button>
        </div>

        {sourceMode === 'manual' && (
          <button
            type="button"
            onClick={loadSampleData}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border hover:opacity-90 cursor-pointer"
            style={INSET_SURFACE_STYLE}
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
            <span
              className="text-[10px] uppercase tracking-wider"
              style={SECONDARY_TEXT_STYLE}
            >
              {tab === 'adf' ? t('econ.targetSeries') : t('econ.seriesY')}
            </span>
            <select
              value={ySeries?.id || ''}
              onChange={(e) => setSelectedYId(e.target.value)}
              className="mt-1 w-full border rounded-lg px-2.5 py-2 text-xs outline-none"
              style={FIELD_SURFACE_STYLE}
            >
              {activeSeriesList.map((s) => (
                <option key={s.id} value={s.id}>
                  {t('econ.seriesOption', {
                    name: s.name,
                    count: s.values.length,
                    source: s.source,
                  })}
                </option>
              ))}
            </select>
          </label>

          {tab !== 'adf' && (
            <label className="block">
              <span
                className="text-[10px] uppercase tracking-wider"
                style={SECONDARY_TEXT_STYLE}
              >
                {t('econ.seriesX')}
              </span>
              <select
                value={xSeries?.id || ''}
                onChange={(e) => setSelectedXId(e.target.value)}
                className="mt-1 w-full border rounded-lg px-2.5 py-2 text-xs outline-none"
                style={FIELD_SURFACE_STYLE}
              >
                {activeSeriesList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {t('econ.seriesOption', {
                      name: s.name,
                      count: s.values.length,
                      source: s.source,
                    })}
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
              className="w-full border rounded-lg px-2.5 py-1.5 text-xs outline-none"
              style={FIELD_SURFACE_STYLE}
            />
            <textarea
              rows={2}
              value={manualYText}
              onChange={(e) => setManualYText(e.target.value)}
              placeholder={t('econ.pasteValuesPh')}
              className="w-full border rounded-lg px-2.5 py-1.5 font-mono-tabular text-[11px] outline-none resize-y"
              style={FIELD_SURFACE_STYLE}
            />
          </div>
          {tab !== 'adf' && (
            <div className="space-y-1.5">
              <input
                value={manualXName}
                onChange={(e) => setManualXName(e.target.value)}
                placeholder="X"
                className="w-full border rounded-lg px-2.5 py-1.5 text-xs outline-none"
                style={FIELD_SURFACE_STYLE}
              />
              <textarea
                rows={2}
                value={manualXText}
                onChange={(e) => setManualXText(e.target.value)}
                placeholder={t('econ.pasteValuesPh')}
                className="w-full border rounded-lg px-2.5 py-1.5 font-mono-tabular text-[11px] outline-none resize-y"
                style={FIELD_SURFACE_STYLE}
              />
            </div>
          )}
        </div>
      )}

      {/* Parameters Bar */}
      <div
        className="flex flex-wrap items-center gap-3 p-2.5 rounded-lg border text-[11px]"
        style={INSET_SURFACE_STYLE}
      >
        <Sliders className="w-3.5 h-3.5 shrink-0" style={SECONDARY_TEXT_STYLE} />
        {tab === 'adf' && (
          <>
            <label
              className="flex items-center gap-1.5"
              style={SECONDARY_TEXT_STYLE}
            >
              <span>{t('econ.trendLabel')}</span>
              <select
                value={adfTrend}
                onChange={(e) => setAdfTrend(e.target.value as AdfTrend)}
                className="border rounded px-2 py-1 outline-none"
                style={FIELD_SURFACE_STYLE}
              >
                <option value="c">{t('econ.trendConst')}</option>
                <option value="ct">{t('econ.trendConstTrend')}</option>
                <option value="n">{t('econ.trendNone')}</option>
              </select>
            </label>
            <label
              className="flex items-center gap-1.5 cursor-pointer"
              style={SECONDARY_TEXT_STYLE}
            >
              <input
                type="checkbox"
                checked={adfAutoLag}
                onChange={(e) => setAdfAutoLag(e.target.checked)}
              />
              <span>{t('econ.autoAic')}</span>
            </label>
            {!adfAutoLag && (
              <label
                className="flex items-center gap-1.5"
                style={SECONDARY_TEXT_STYLE}
              >
                <span>{t('econ.lagPLabel')}</span>
                <input
                  type="number"
                  min={0}
                  max={8}
                  value={adfLag}
                  onChange={(e) => setAdfLag(Math.max(0, Number(e.target.value)))}
                  className="w-14 border rounded px-2 py-1 font-mono-tabular outline-none"
                  style={FIELD_SURFACE_STYLE}
                />
              </label>
            )}
          </>
        )}

        {tab === 'granger' && (
          <label
            className="flex items-center gap-1.5"
            style={SECONDARY_TEXT_STYLE}
          >
            <span>{t('econ.lagPLabel')}</span>
            <input
              type="number"
              min={1}
              max={8}
              value={grangerLag}
              onChange={(e) => setGrangerLag(Math.max(1, Number(e.target.value)))}
              className="w-14 border rounded px-2 py-1 font-mono-tabular outline-none"
              style={FIELD_SURFACE_STYLE}
            />
          </label>
        )}

        {tab === 'ardl' && (
          <>
            <label
              className="flex items-center gap-1.5"
              style={SECONDARY_TEXT_STYLE}
            >
              <span>{t('econ.arLagPLabel')}</span>
              <input
                type="number"
                min={1}
                max={6}
                value={ardlP}
                onChange={(e) => setArdlP(Math.max(1, Number(e.target.value)))}
                className="w-14 border rounded px-2 py-1 font-mono-tabular outline-none"
                style={FIELD_SURFACE_STYLE}
              />
            </label>
            <label
              className="flex items-center gap-1.5"
              style={SECONDARY_TEXT_STYLE}
            >
              <span>{t('econ.xLagQLabel')}</span>
              <input
                type="number"
                min={0}
                max={6}
                value={ardlQ}
                onChange={(e) => setArdlQ(Math.max(0, Number(e.target.value)))}
                className="w-14 border rounded px-2 py-1 font-mono-tabular outline-none"
                style={FIELD_SURFACE_STYLE}
              />
            </label>
          </>
        )}
      </div>

      {/* Results Display */}
      {tab === 'adf' && (
        !adfResult ? (
          <div
            className="text-xs p-3 rounded-lg border"
            style={{ ...INSET_SURFACE_STYLE, color: 'var(--text-secondary)' }}
          >
            {t('econ.noSeriesHint')}
          </div>
        ) : !adfResult.ok ? (
          <div className="flex items-start gap-2 text-xs text-amber-300 p-3 rounded-lg bg-amber-500/10 border border-amber-400/35">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formatMessage(adfResult.errorMessage, adfResult.error)}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.adfStatLabel')}
                </div>
                <div
                  className="font-mono-tabular text-sm font-bold mt-0.5"
                  style={PRIMARY_TEXT_STYLE}
                >
                  {adfResult.statistic.toFixed(4)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.pValApproxLabel')}
                </div>
                <div className="font-mono-tabular text-sm font-bold text-sky-300 mt-0.5">
                  {adfResult.pValueApprox.toFixed(4)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.mackinnon5Label')}
                </div>
                <div
                  className="font-mono-tabular text-sm font-bold mt-0.5"
                  style={PRIMARY_TEXT_STYLE}
                >
                  {adfResult.criticalValues.p5.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.orderLabel')}
                </div>
                <div
                  className={`font-mono-tabular text-sm font-bold mt-0.5 ${
                    adfResult.isStationaryAt5 ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {formatOrder(adfResult.integrationOrder)} ({t('econ.lagValue', { lag: adfResult.lag })})
                </div>
              </div>
            </div>

            <div
              className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-tabular px-1"
              style={SECONDARY_TEXT_STYLE}
            >
              <span>
                N={adfResult.nEffective} · γ={adfResult.gamma.toFixed(4)} ({t('econ.seShort')}{' '}
                {adfResult.gammaSe.toFixed(4)}) · R²={adfResult.r2.toFixed(3)}
              </span>
              <span>
                {t('econ.cvLabel', {
                  cv1: adfResult.criticalValues.p1.toFixed(3),
                  cv10: adfResult.criticalValues.p10.toFixed(3),
                })}
              </span>
            </div>

            {(adfResult.warningMessages && adfResult.warningMessages.length > 0
              ? adfResult.warningMessages
              : adfResult.warnings.map((w) => ({ key: '', fallback: w }))
            ).map((w, idx) => (
              <div key={idx} className="text-[11px] text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{w.key ? formatMessage(w, w.fallback) : w.fallback}</span>
              </div>
            ))}
          </div>
        )
      )}

      {tab === 'granger' && (
        !grangerResult ? (
          <div
            className="text-xs p-3 rounded-lg border"
            style={{ ...INSET_SURFACE_STYLE, color: 'var(--text-secondary)' }}
          >
            {t('econ.needTwoSeries')}
          </div>
        ) : (
          <div className="space-y-2.5">
            {[grangerResult.xToY, grangerResult.yToX].map((res, idx) => (
              <div
                key={idx}
                className="p-3 rounded-lg border flex flex-wrap items-center justify-between gap-2"
                style={INSET_SURFACE_STYLE}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <GitCompareArrows className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  <span
                    className="text-xs font-medium truncate"
                    style={PRIMARY_TEXT_STYLE}
                  >
                    {res.causeName} → {res.effectName}
                  </span>
                </div>
                {!res.ok ? (
                  <span className="text-[11px] text-amber-300">
                    {formatMessage(res.errorMessage, res.error)}
                  </span>
                ) : (
                  <div className="flex items-center gap-3 font-mono-tabular text-[11px]">
                    <span style={SECONDARY_TEXT_STYLE}>
                      F({res.df1},{res.df2})={res.fStat.toFixed(3)}
                    </span>
                    <span className="text-sky-300">p={res.pValue.toFixed(4)}</span>
                    <span
                      className={`inline-flex items-center gap-1 font-semibold ${
                        res.causalityAt5 ? 'text-emerald-400' : ''
                      }`}
                      style={res.causalityAt5 ? undefined : SECONDARY_TEXT_STYLE}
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
          <div
            className="text-xs p-3 rounded-lg border"
            style={{ ...INSET_SURFACE_STYLE, color: 'var(--text-secondary)' }}
          >
            {t('econ.needTwoDistinct')}
          </div>
        ) : !ardlResult.ok || !ardlResult.ols ? (
          <div className="flex items-start gap-2 text-xs text-amber-300 p-3 rounded-lg bg-amber-500/10 border border-amber-400/35">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{formatMessage(ardlResult.errorMessage, ardlResult.error)}</span>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.r2AdjLabel')}
                </div>
                <div
                  className="font-mono-tabular text-xs font-bold mt-0.5"
                  style={PRIMARY_TEXT_STYLE}
                >
                  {ardlResult.ols.r2.toFixed(3)} / {ardlResult.ols.adjR2.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.aicDwLabel')}
                </div>
                <div
                  className="font-mono-tabular text-xs font-bold mt-0.5"
                  style={PRIMARY_TEXT_STYLE}
                >
                  {ardlResult.ols.aic.toFixed(1)} / {ardlResult.ols.durbinWatson.toFixed(2)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.ectLambdaLabel')}
                </div>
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
              <div className="p-2.5 rounded-lg border" style={INSET_SURFACE_STYLE}>
                <div className="text-[10px]" style={SECONDARY_TEXT_STYLE}>
                  {t('econ.boundsFLabel')}
                </div>
                <div className="font-mono-tabular text-xs font-bold text-sky-300 mt-0.5">
                  {ardlResult.boundsFStat !== undefined
                    ? `${ardlResult.boundsFStat.toFixed(3)} (${formatCointegration(ardlResult.cointegrationStatus)})`
                    : '—'}
                </div>
              </div>
            </div>

            <div
              className="overflow-x-auto rounded-lg border"
              style={{ borderColor: 'var(--surface-border)' }}
            >
              <table className="w-full text-[11px] font-mono-tabular">
                <thead style={INSET_SURFACE_STYLE}>
                  <tr style={SECONDARY_TEXT_STYLE}>
                    <th className="py-1.5 px-2.5 text-left">{t('econ.colParam')}</th>
                    <th className="py-1.5 px-2.5 text-right">{t('econ.colCoeff')}</th>
                    <th className="py-1.5 px-2.5 text-right">{t('econ.colStdErr')}</th>
                    <th className="py-1.5 px-2.5 text-right">{t('econ.colTStat')}</th>
                    <th className="py-1.5 px-2.5 text-right">{t('econ.colPVal')}</th>
                  </tr>
                </thead>
                <tbody>
                  {ardlResult.ols.params.map((p) => (
                    <tr
                      key={p.name}
                      className="border-t"
                      style={{
                        borderColor: 'var(--surface-border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <td className="py-1 px-2.5">{p.name}</td>
                      <td className="py-1 px-2.5 text-right">{p.estimate.toFixed(4)}</td>
                      <td
                        className="py-1 px-2.5 text-right"
                        style={SECONDARY_TEXT_STYLE}
                      >
                        {p.stdError.toFixed(4)}
                      </td>
                      <td className="py-1 px-2.5 text-right">{p.tStat.toFixed(3)}</td>
                      <td
                        className={`py-1 px-2.5 text-right ${
                          p.pValue < 0.05 ? 'text-emerald-400 font-semibold' : ''
                        }`}
                        style={p.pValue < 0.05 ? undefined : SECONDARY_TEXT_STYLE}
                      >
                        {p.pValue.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ardlResult.longRunMultipliers.length > 0 && (
              <div
                className="text-[11px] font-mono-tabular"
                style={SECONDARY_TEXT_STYLE}
              >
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

            {(ardlResult.warningMessages && ardlResult.warningMessages.length > 0
              ? ardlResult.warningMessages
              : ardlResult.warnings.map((w) => ({ key: '', fallback: w }))
            ).map((w, idx) => (
              <div key={idx} className="text-[11px] text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{w.key ? formatMessage(w, w.fallback) : w.fallback}</span>
              </div>
            ))}
          </div>
        )
      )}
    </div>
  );
}
