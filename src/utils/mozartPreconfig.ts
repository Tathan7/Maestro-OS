import type { MozartPreconfig, MozartPreconfigMode } from '../types/maestro';

const STORAGE_KEY = 'maestro_mozart_preconfig_v1';
const EVENT_NAME = 'maestro:mozart-preconfig-changed';

const DEFAULT_PRECONFIG: MozartPreconfig = {
  mode: 'local_deterministic',
  autoGenerateOnOpen: true,
  updatedAt: new Date(0).toISOString(),
};

export function loadMozartPreconfig(): MozartPreconfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRECONFIG };
    const parsed = JSON.parse(raw) as Partial<MozartPreconfig>;
    const validModes: MozartPreconfigMode[] = [
      'local_deterministic',
      'personal_key',
      'configured_profile',
    ];
    const mode =
      parsed.mode && validModes.includes(parsed.mode)
        ? parsed.mode
        : 'local_deterministic';
    return {
      mode,
      autoGenerateOnOpen:
        typeof parsed.autoGenerateOnOpen === 'boolean'
          ? parsed.autoGenerateOnOpen
          : true,
      updatedAt:
        typeof parsed.updatedAt === 'string'
          ? parsed.updatedAt
          : DEFAULT_PRECONFIG.updatedAt,
    };
  } catch {
    return { ...DEFAULT_PRECONFIG };
  }
}

export function saveMozartPreconfig(
  next: Partial<Pick<MozartPreconfig, 'mode' | 'autoGenerateOnOpen'>>
): MozartPreconfig {
  const current = loadMozartPreconfig();
  const updated: MozartPreconfig = {
    mode: next.mode ?? current.mode,
    autoGenerateOnOpen:
      typeof next.autoGenerateOnOpen === 'boolean'
        ? next.autoGenerateOnOpen
        : current.autoGenerateOnOpen,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent(EVENT_NAME, { detail: updated }));
  } catch {
    // Ignore storage errors
  }
  return updated;
}

export function subscribeMozartPreconfig(
  listener: (cfg: MozartPreconfig) => void
): () => void {
  const handler = (ev: Event) => {
    const custom = ev as CustomEvent<MozartPreconfig>;
    listener(custom.detail || loadMozartPreconfig());
  };
  window.addEventListener(EVENT_NAME, handler);
  return () => window.removeEventListener(EVENT_NAME, handler);
}
