import type { ProjectData } from '../types/maestro';

export type AppThemeKey = 'white' | 'red' | 'green' | 'purple';
export type AppearanceMode = 'night' | 'paper';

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
    main: '#E8ECF4',
    bright: '#F4F7FC',
    soft: 'rgba(232, 236, 244, 0.11)',
    border: 'rgba(232, 236, 244, 0.30)',
    glow: 'rgba(148, 163, 184, 0.22)',
    contrastText: '#0B0E14',
    hex: 0xe8ecf4,
    rimHex: 0xcbd5e1,
    flashRgba: 'rgba(232, 236, 244, 0.55)',
    dotColor: '#E8ECF4',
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
    if (raw === 'paper' || raw === 'night') return raw;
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
    const isPaper = appearanceMode === 'paper';

    if (isPaper && theme.key === 'white') {
      root.style.setProperty('--theme-main', '#1E2430');
      root.style.setProperty('--theme-bright', '#1E2430');
      root.style.setProperty('--theme-soft', 'rgba(30, 36, 48, 0.08)');
      root.style.setProperty('--theme-border', 'rgba(30, 36, 48, 0.24)');
      root.style.setProperty('--theme-glow', 'rgba(30, 36, 48, 0.14)');
      root.style.setProperty('--theme-contrast', '#F8FAFC');
    } else if (isPaper) {
      const brightPaper =
        theme.key === 'red'
          ? '#DC2626'
          : theme.key === 'green'
            ? '#059669'
            : '#7E22CE';
      const contrastPaper = theme.key === 'green' ? '#FFFFFF' : theme.contrastText;
      root.style.setProperty('--theme-main', theme.main);
      root.style.setProperty('--theme-bright', brightPaper);
      root.style.setProperty('--theme-soft', theme.soft);
      root.style.setProperty('--theme-border', theme.border);
      root.style.setProperty('--theme-glow', theme.glow);
      root.style.setProperty('--theme-contrast', contrastPaper);
    } else {
      root.style.setProperty('--theme-main', theme.main);
      root.style.setProperty('--theme-bright', theme.bright);
      root.style.setProperty('--theme-soft', theme.soft);
      root.style.setProperty('--theme-border', theme.border);
      root.style.setProperty('--theme-glow', theme.glow);
      root.style.setProperty('--theme-contrast', theme.contrastText);
    }

    root.dataset.maestroTheme = theme.key;
    root.dataset.appearance = appearanceMode;
    root.classList.toggle('maestro-paper-mode', isPaper);
  }
  return theme;
}
