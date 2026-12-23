import type { LangCode } from '../types/maestro';
import type { AppearanceMode } from './themes';

export type AppearancePreference = 'auto' | AppearanceMode;

const APPEARANCE_PREF_KEY = 'maestro_appearance_pref_v1';

/**
 * Resolves the lighting mode from the user's real local clock & timezone:
 * - 07:30 -> 17:29 : day
 * - 05:30 -> 07:29 (dawn) or 17:30 -> 20:29 (dusk) : sunset
 * - 20:30 -> 05:29 : night
 */
export function resolveSolarAppearanceMode(date: Date = new Date()): AppearanceMode {
  const minutes = date.getHours() * 60 + date.getMinutes();
  if (minutes >= 7 * 60 + 30 && minutes < 17 * 60 + 30) {
    return 'day';
  }
  if (
    (minutes >= 5 * 60 + 30 && minutes < 7 * 60 + 30) ||
    (minutes >= 17 * 60 + 30 && minutes < 20 * 60 + 30)
  ) {
    return 'sunset';
  }
  return 'night';
}

export function getLocalTimezoneLabel(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

export function formatLocalClock(date: Date = new Date(), lang: LangCode = 'fr'): string {
  try {
    const locale = lang === 'zh' ? 'zh-CN' : lang === 'en' ? 'en-US' : 'fr-FR';
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    const h = String(date.getHours()).padStart(2, '0');
    const m = String(date.getMinutes()).padStart(2, '0');
    return `${h}:${m}`;
  }
}

export function loadAppearancePreference(): AppearancePreference {
  try {
    const raw = localStorage.getItem(APPEARANCE_PREF_KEY);
    if (raw === 'auto' || raw === 'night' || raw === 'sunset' || raw === 'day') {
      return raw;
    }
  } catch {
    // ignore storage access errors
  }
  return 'auto';
}

export function saveAppearancePreference(pref: AppearancePreference): void {
  try {
    localStorage.setItem(APPEARANCE_PREF_KEY, pref);
  } catch {
    // ignore storage quota errors
  }
}
