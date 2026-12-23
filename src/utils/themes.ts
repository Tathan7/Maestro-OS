import type { ProjectData } from '../types/maestro';

export type AppThemeKey = 'white' | 'red' | 'green' | 'purple';
export type AppearanceMode = 'night' | 'sunset' | 'day';
export type SurfaceMode = 'galaxy' | 'editorial';

const APPEARANCE_STORAGE_KEY = 'maestro_appearance_mode_v1';
const SURFACE_STORAGE_KEY = 'maestro_surface_mode_v1';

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
    main: '#D8E0EC',
    bright: '#E6ECF5',
    soft: 'rgba(216, 224, 236, 0.08)',
    border: 'rgba(199, 210, 230, 0.22)',
    glow: 'rgba(199, 210, 230, 0.12)',
    contrastText: '#0A0C12',
    hex: 0xd8e0ec,
    rimHex: 0xc7d2e6,
    flashRgba: 'rgba(216, 224, 236, 0.36)',
    dotColor: '#CBD5E1',
  },
  red: {
    key: 'red',
    main: '#E05252',
    bright: '#EF6B6B',
    soft: 'rgba(224, 82, 82, 0.10)',
    border: 'rgba(224, 82, 82, 0.36)',
    glow: 'rgba(224, 82, 82, 0.14)',
    contrastText: '#F6F5F2',
    hex: 0xef4444,
    rimHex: 0xe05252,
    flashRgba: 'rgba(224, 82, 82, 0.40)',
    dotColor: '#DC2626',
  },
  green: {
    key: 'green',
    main: '#10B981',
    bright: '#34D399',
    soft: 'rgba(16, 185, 129, 0.10)',
    border: 'rgba(16, 185, 129, 0.36)',
    glow: 'rgba(16, 185, 129, 0.14)',
    contrastText: '#042F2E',
    hex: 0x10b981,
    rimHex: 0x34d399,
    flashRgba: 'rgba(52, 211, 153, 0.40)',
    dotColor: '#10B981',
  },
  purple: {
    key: 'purple',
    main: '#9F67E8',
    bright: '#B78AF2',
    soft: 'rgba(159, 103, 232, 0.11)',
    border: 'rgba(159, 103, 232, 0.36)',
    glow: 'rgba(159, 103, 232, 0.14)',
    contrastText: '#F6F5F2',
    hex: 0x9f67e8,
    rimHex: 0xb78af2,
    flashRgba: 'rgba(159, 103, 232, 0.40)',
    dotColor: '#9333EA',
  },
};

const LIGHT_THEME_OVERRIDES: Record<
  AppThemeKey,
  { main: string; bright: string; soft: string; border: string; glow: string; contrastText: string }
> = {
  white: {
    main: '#334155',
    bright: '#18202C',
    soft: 'rgba(51, 65, 85, 0.08)',
    border: 'rgba(51, 65, 85, 0.28)',
    glow: 'rgba(51, 65, 85, 0.08)',
    contrastText: '#F6F5F2',
  },
  red: {
    main: '#C53030',
    bright: '#9B2C2C',
    soft: 'rgba(197, 48, 48, 0.08)',
    border: 'rgba(197, 48, 48, 0.32)',
    glow: 'rgba(197, 48, 48, 0.08)',
    contrastText: '#F6F5F2',
  },
  green: {
    main: '#047857',
    bright: '#065F46',
    soft: 'rgba(4, 120, 87, 0.08)',
    border: 'rgba(4, 120, 87, 0.32)',
    glow: 'rgba(4, 120, 87, 0.08)',
    contrastText: '#F6F5F2',
  },
  purple: {
    main: '#6D28D9',
    bright: '#5B21B6',
    soft: 'rgba(109, 40, 217, 0.08)',
    border: 'rgba(109, 40, 217, 0.30)',
    glow: 'rgba(109, 40, 217, 0.08)',
    contrastText: '#F6F5F2',
  },
};

export function loadAppearanceMode(): AppearanceMode {
  try {
    const raw = localStorage.getItem(APPEARANCE_STORAGE_KEY);
    if (raw === 'day' || raw === 'paper') return 'day';
    if (raw === 'sunset') return 'sunset';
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

export function loadSurfaceMode(): SurfaceMode {
  try {
    const raw = localStorage.getItem(SURFACE_STORAGE_KEY);
    if (raw === 'editorial') return 'editorial';
    if (raw === 'galaxy') return 'galaxy';
  } catch {
    // Ignore storage errors
  }
  return 'galaxy';
}

export function saveSurfaceMode(mode: SurfaceMode): void {
  try {
    localStorage.setItem(SURFACE_STORAGE_KEY, mode);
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
  appearanceMode: AppearanceMode = 'night',
  surfaceMode: SurfaceMode = 'galaxy'
): MaestroThemeConfig {
  const theme = THEMES[themeKey] || THEMES.white;
  if (typeof document !== 'undefined' && document.documentElement) {
    const root = document.documentElement;
    const isLight = appearanceMode === 'day' || surfaceMode === 'editorial';
    const isSunset = appearanceMode === 'sunset';
    const active = isLight ? LIGHT_THEME_OVERRIDES[theme.key] : theme;

    if (root.style?.setProperty) {
      root.style.setProperty('--theme-main', active.main);
      root.style.setProperty('--theme-bright', active.bright);
      root.style.setProperty('--theme-soft', active.soft);
      root.style.setProperty('--theme-border', active.border);
      root.style.setProperty('--theme-glow', active.glow);
      root.style.setProperty('--theme-contrast', active.contrastText);
    }

    if (root.dataset) {
      root.dataset.maestroTheme = theme.key;
      root.dataset.appearance = appearanceMode;
      root.dataset.surface = surfaceMode;
    }
    if (root.classList) {
      root.classList.toggle('maestro-sunset-mode', isSunset && !isLight);
      root.classList.toggle('maestro-day-mode', appearanceMode === 'day');
      root.classList.toggle('maestro-editorial-mode', surfaceMode === 'editorial');
      root.classList.toggle('maestro-light-ui', isLight);
      root.classList.remove('maestro-paper-mode');
    }
  }
  return theme;
}
