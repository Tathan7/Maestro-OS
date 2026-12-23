import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Check,
  CheckSquare,
  ExternalLink,
  ListChecks,
  ShieldAlert,
  Target,
} from 'lucide-react';
import type { SolarTaskResource, SolarTaskSheet } from '../types/maestro';
import { useI18n } from '../i18n/translations';
import { localizeSolarTaskSheet } from '../utils/solarMatrixLocalization';

interface StructuredTaskSheetCardProps {
  sheet: SolarTaskSheet;
  onToggleStep?: (stepIndex: number, nextCompleted: number[]) => void;
}

const STEP_PROGRESS_STORAGE_PREFIX = 'maestro_task_steps_v1:';

function hashSheetKey(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function readStoredSteps(storageKey: string): number[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0
    );
  } catch {
    return [];
  }
}

function writeStoredSteps(storageKey: string, steps: number[]): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(storageKey, JSON.stringify(steps));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function getSafeHref(queryOrUrl: string): string {
  const trimmed = (queryOrUrl || '').trim();
  if (/^https:\/\//i.test(trimmed) || /^http:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(trimmed)}`;
}

function getResourceTypeLabel(
  type: SolarTaskResource['type'],
  t: (k: string) => string
): string {
  if (type === 'standard') return t('taskSheet.resStandard');
  if (type === 'guide') return t('taskSheet.resGuide');
  if (type === 'checklist') return t('taskSheet.resChecklist');
  return t('taskSheet.resDoc');
}

export function StructuredTaskSheetCard({
  sheet,
  onToggleStep,
}: StructuredTaskSheetCardProps) {
  const { lang, t } = useI18n();
  const displaySheet = useMemo(() => localizeSolarTaskSheet(sheet, lang), [sheet, lang]);

  const storageKey = useMemo(
    () =>
      `${STEP_PROGRESS_STORAGE_PREFIX}${hashSheetKey(
        `${sheet.criticalOrder}|${sheet.objective}|${sheet.deliverable}`
      )}`,
    [sheet.criticalOrder, sheet.objective, sheet.deliverable]
  );

  const [completedSteps, setCompletedSteps] = useState<number[]>(() => {
    if (Array.isArray(sheet.completedSteps)) {
      return sheet.completedSteps;
    }
    return readStoredSteps(storageKey);
  });

  useEffect(() => {
    if (Array.isArray(sheet.completedSteps)) {
      setCompletedSteps(sheet.completedSteps);
    } else {
      setCompletedSteps(readStoredSteps(storageKey));
    }
  }, [storageKey, sheet.completedSteps]);

  const totalSteps = sheet.steps?.length ?? 0;
  const doneCount = useMemo(
    () => completedSteps.filter((idx) => idx >= 0 && idx < totalSteps).length,
    [completedSteps, totalSteps]
  );
  const progressPct =
    totalSteps > 0 ? Math.round((doneCount / totalSteps) * 100) : 0;

  const toggleStep = (idx: number) => {
    setCompletedSteps((prev) => {
      const exists = prev.includes(idx);
      const next = exists
        ? prev.filter((item) => item !== idx)
        : [...prev, idx].sort((a, b) => a - b);
      writeStoredSteps(storageKey, next);
      onToggleStep?.(idx, next);
      return next;
    });
  };

  return (
    <div
      className="mt-4 rounded-xl border p-3.5 space-y-3"
      style={{
        backgroundColor: 'var(--surface-card)',
        borderColor: 'var(--surface-border)',
        color: 'var(--text-primary)',
      }}
    >
      <div
        className="flex items-center justify-between gap-2 pb-2 border-b"
        style={{ borderColor: 'var(--surface-border)' }}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          <CheckSquare className="w-3.5 h-3.5 theme-accent-text shrink-0" />
          <span>{t('taskSheet.heading')}</span>
        </div>
        <span className="theme-pill-active px-2 py-0.5 rounded-md border font-mono-tabular text-[10px] font-semibold">
          {t('taskSheet.criticalOrderLabel', { order: sheet.criticalOrder })}
        </span>
      </div>

      {/* 1. Objectif & livrable attendu */}
      <div className="space-y-1">
        <div
          className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          <Target className="w-3 h-3 shrink-0" />
          <span>{t('taskSheet.objectiveTitle')}</span>
        </div>
        <p className="text-xs leading-relaxed" style={{ color: 'var(--text-primary)' }}>
          {displaySheet.objective}
        </p>
        <div
          className="rounded-lg border px-2.5 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--surface-canvas)',
            borderColor: 'var(--surface-border)',
            color: 'var(--text-primary)',
          }}
        >
          <span
            className="font-mono-tabular text-[10px] uppercase tracking-wider mr-1.5"
            style={{ color: 'var(--text-secondary)' }}
          >
            {t('taskSheet.deliverableLabel')}
          </span>
          <span className="font-medium">{displaySheet.deliverable}</span>
        </div>
      </div>

      {/* 2. Étapes d'exécution détaillées (suivi interactif) */}
      {sheet.steps && sheet.steps.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div
              className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              <ListChecks className="w-3 h-3 shrink-0" />
              <span>{t('taskSheet.stepsTitle')}</span>
            </div>
            <span
              className="font-mono-tabular text-[10px] font-semibold"
              style={{ color: 'var(--text-secondary)' }}
            >
              {t('taskSheet.progressLabel', { done: doneCount, total: totalSteps })}
            </span>
          </div>
          <div
            className="h-1.5 w-full rounded-full overflow-hidden border"
            style={{
              backgroundColor: 'var(--surface-canvas)',
              borderColor: 'var(--surface-border)',
            }}
            role="progressbar"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${progressPct}%`,
                backgroundColor: 'var(--theme-main)',
              }}
            />
          </div>
          <ol className="space-y-1">
            {displaySheet.steps.map((step, idx) => {
              const checked = completedSteps.includes(idx);
              return (
                <li key={idx}>
                  <button
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleStep(idx)}
                    className="w-full text-left flex items-start gap-2 rounded-lg border px-2 py-1.5 text-xs leading-snug transition cursor-pointer"
                    style={{
                      backgroundColor: 'var(--surface-canvas)',
                      borderColor: 'var(--surface-border)',
                      color: checked ? 'var(--text-secondary)' : 'var(--text-primary)',
                    }}
                  >
                    <span
                      className="mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 transition"
                      style={{
                        borderColor: checked
                          ? 'var(--theme-main)'
                          : 'var(--surface-border)',
                        backgroundColor: checked
                          ? 'var(--theme-main)'
                          : 'var(--surface-card)',
                        color: checked ? 'var(--theme-contrast)' : 'transparent',
                      }}
                    >
                      <Check className="w-2.5 h-2.5" strokeWidth={3} />
                    </span>
                    <span className="font-mono-tabular text-[10px] font-semibold theme-accent-text mt-0.5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className={checked ? 'line-through' : ''}>{step}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {/* 3. Contraintes & prérequis */}
      {sheet.constraints && sheet.constraints.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ShieldAlert className="w-3 h-3 shrink-0" />
            <span>{t('taskSheet.constraintsTitle')}</span>
          </div>
          <ul className="space-y-1">
            {displaySheet.constraints.map((c, idx) => (
              <li
                key={idx}
                className="rounded-lg border px-2.5 py-1.5 text-[11px] leading-snug"
                style={{
                  backgroundColor: 'var(--surface-canvas)',
                  borderColor: 'var(--surface-border)',
                  color: 'var(--text-primary)',
                }}
              >
                {c}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* 4. Délais & jalons */}
      <div
        className="rounded-lg border px-2.5 py-2 flex items-center justify-between gap-2"
        style={{
          backgroundColor: 'var(--surface-canvas)',
          borderColor: 'var(--surface-border)',
        }}
      >
        <div
          className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold"
          style={{ color: 'var(--text-secondary)' }}
        >
          <CalendarClock className="w-3 h-3 shrink-0" />
          <span>{t('taskSheet.timelineTitle')}</span>
        </div>
        <span
          className="font-mono-tabular text-[11px] font-semibold text-right"
          style={{ color: 'var(--text-primary)' }}
        >
          {displaySheet.timeline}
        </span>
      </div>

      {/* 5. Ressources, liens & tutoriels */}
      {displaySheet.resources && displaySheet.resources.length > 0 && (
        <div className="space-y-1.5">
          <div
            className="flex items-center gap-1.5 font-mono-tabular text-[10px] uppercase tracking-wider font-semibold"
            style={{ color: 'var(--text-secondary)' }}
          >
            <BookOpen className="w-3 h-3 shrink-0" />
            <span>{t('taskSheet.resourcesTitle')}</span>
          </div>
          <div className="space-y-1">
            {displaySheet.resources.map((res, idx) => (
              <a
                key={idx}
                href={getSafeHref(res.queryOrUrl)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition hover:opacity-90"
                style={{
                  backgroundColor: 'var(--surface-canvas)',
                  borderColor: 'var(--surface-border)',
                  color: 'var(--text-primary)',
                }}
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="font-mono-tabular text-[9px] uppercase px-1.5 py-0.5 rounded border theme-pill-active shrink-0">
                    {getResourceTypeLabel(res.type, t)}
                  </span>
                  <span className="truncate font-medium">{res.title}</span>
                </div>
                <ExternalLink className="w-3 h-3 shrink-0" style={{ color: 'var(--text-secondary)' }} />
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
