import type { ProjectData } from '../types/maestro';

export type AppThemeKey = 'white' | 'red' | 'green' | 'purple';
export type AppearanceMode = 'night' | 'sunset';

const APPEARANCE_STORAGE_KEY = 'maestro_appearance_mode_v1';

export interface MaestroThemeConfig {
  key: AppThemeKey;
  main: string;
  bright: string;
  soft: string;
  border: string;
  glow: string;
  contrastText: string;
  hex: number;
  rimHex: number;
  flashRgba: string;
  dotColor: string;
}

export const THEMES: Record<AppThemeKey, MaestroThemeConfig> = {
  white: {
    key: 'white',
    main: '#E2E8F0',
    bright: '#F1F5F9',
    soft: 'rgba(226, 232, 240, 0.09)',
    border: 'rgba(199, 210, 230, 0.24)',
    glow: 'rgba(199, 210, 230, 0.18)',
    contrastText: '#0A0C12',
    hex: 0xe2e8f0,
    rimHex: 0xc7d2e6,
    flashRgba: 'rgba(226, 232, 240, 0.48)',
    dotColor: '#E2E8F0',
  },
  red: {
    key: 'red',
    main: '#EF4444',
    bright: '#F87171',
    soft: 'rgba(239, 68, 68, 0.14)',
    border: 'rgba(239, 68, 68, 0.42)',
    glow: 'rgba(239, 68, 68, 0.25)',
    contrastText: '#FFFFFF',
    hex: 0xef4444,
    rimHex: 0xf87171,
    flashRgba: 'rgba(248, 113, 113, 0.58)',
    dotColor: '#EF4444',
  },
  green: {
    key: 'green',
    main: '#10B981',
    bright: '#34D399',
    soft: 'rgba(16, 185, 129, 0.14)',
    border: 'rgba(16, 185, 129, 0.42)',
    glow: 'rgba(16, 185, 129, 0.25)',
    contrastText: '#042F2E',
    hex: 0x10b981,
    rimHex: 0x34d399,
    flashRgba: 'rgba(52, 211, 153, 0.58)',
    dotColor: '#10B981',
  },
  purple: {
    key: 'purple',
    main: '#A855F7',
    bright: '#C084FC',
    soft: 'rgba(168, 85, 247, 0.15)',
    border: 'rgba(168, 85, 247, 0.42)',
    glow: 'rgba(168, 85, 247, 0.28)',
    contrastText: '#FFFFFF',
    hex: 0xa855f7,
    rimHex: 0xc084fc,
    flashRgba: 'rgba(192, 132, 252, 0.58)',
    dotColor: '#A855F7',
  },
};

export function loadAppearanceMode(): AppearanceMode {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw === 'sunset' || raw === 'paper') return 'sunset';
    if (raw === 'night') return 'night';
  } catch {
    // Ignore storage errors
  }
  return 'night';
}

export function saveAppearanceMode(mode: AppearanceMode): void {
  try {
    localStorage.setItem(APPEARANCE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

export function resolveContextualTheme(projectData: ProjectData): AppThemeKey {
  if (projectData.workspaceProfile === 'study') return 'purple';
  if (projectData.workspaceProfile === 'compta_quant') return 'green';
  if (projectData.workspaceProfile === 'code_nu') return 'white';
  if (projectData.workspaceProfile === 'projet') return 'red';
  if (projectData.isStudyMode) return 'purple';
  if (projectData.isComptaMode) return 'green';
  if (projectData.poles.length > 0) return 'red';
  return 'white';
}

export function applyCssThemeVariables(
  themeKey: AppThemeKey,
  appearanceMode: AppearanceMode = 'night'
): MaestroThemeConfig {
  const theme = THEMES[themeKey] || THEMES.white;
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    const isSunset = appearanceMode === 'sunset';

    root.style.setProperty('--theme-main', theme.main);
    root.style.setProperty('--theme-bright', theme.bright);
    root.style.setProperty('--theme-soft', theme.soft);
    root.style.setProperty('--theme-border', theme.border);
    root.style.setProperty('--theme-glow', theme.glow);
    root.style.setProperty('--theme-contrast', theme.contrastText);

    root.dataset.maestroTheme = theme.key;
    root.dataset.appearance = appearanceMode;
    root.classList.toggle('maestro-sunset-mode', isSunset);
    root.classList.remove('maestro-paper-mode');
  }
  return theme;
}
