import { useEffect, useState } from 'react';
import { ArrowUpRight, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { PARTITION_STUDIO_URL } from './LandingGate';
import {
  MaestroCodeIcon,
  MaestroKeyIcon,
  MaestroModulesIcon,
  MaestroPartitionIcon,
  MaestroStatsIcon,
  MaestroTutorialIcon,
} from './MaestroIcons';
import { MozartAvatar } from './MozartAvatar';

export type TutorialTabId = 'start' | 'mozart' | 'apikeys' | 'ecosystem';

interface TutorialModalProps {
  isOpen: boolean;
  initialTab?: TutorialTabId;
  onClose: () => void;
  onOpenMozartByok?: () => void;
}

export function TutorialModal({
  isOpen,
  initialTab = 'start',
  onClose,
  onOpenMozartByok,
}: TutorialModalProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<TutorialTabId>(initialTab);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const tabs: Array<{ id: TutorialTabId; label: string }> = [
    { id: 'start', label: t('tutorial.tabStart') },
    { id: 'mozart', label: t('tutorial.tabMozart') },
    { id: 'apikeys', label: t('tutorial.tabApiKeys') },
    { id: 'ecosystem', label: t('tutorial.tabEcosystem') },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('tutorial.title')}
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[#0A0C12]/78 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="maestro-surface-card w-full max-w-2xl max-h-[86vh] flex flex-col rounded-2xl bg-[#121621]/92 backdrop-blur-xl border border-white/[0.08] shadow-2xl overflow-hidden text-[#E2E8F0]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-white/[0.08] bg-[#0A0C12]/55">
          <div className="flex items-center gap-3 min-w-0">
            <MozartAvatar size="sm" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#F1F5F9] truncate">
                {t('tutorial.title')}
              </h2>
              <p className="text-[11px] text-[#94A3B8] truncate">
                {t('tutorial.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('crud.close')}
            className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F1F5F9] hover:bg-white/10 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="flex items-center gap-1.5 px-5 pt-3 pb-2 border-b border-white/10 overflow-x-auto">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  active
                    ? 'bg-white/[0.12] border border-white/25 text-[#F5F7FF]'
                    : 'border border-transparent text-zinc-400 hover:text-white hover:bg-white/[0.05]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs leading-relaxed text-zinc-300">
          {activeTab === 'start' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-[#F5F7FF] font-semibold">
                  <MaestroTutorialIcon size={16} className="text-[#C7D2E6]" />
                  <span>{t('tutorial.startNavTitle')}</span>
                </div>
                <p className="text-zinc-400">{t('tutorial.startNavDesc')}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="flex items-center gap-2 text-[#F5F7FF] font-semibold">
                  <MaestroModulesIcon size={16} className="text-[#C7D2E6]" />
                  <span>{t('tutorial.startViewTitle')}</span>
                </div>
                <p className="text-zinc-400">{t('tutorial.startViewDesc')}</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="font-mono-tabular text-[11px] font-semibold text-[#F5F7FF]">
                    ⌘K / Ctrl+K
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {t('tutorial.shortcutFolder')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="font-mono-tabular text-[11px] font-semibold text-[#F5F7FF]">
                    ⌘B / Ctrl+B
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {t('tutorial.shortcutDirectory')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="font-mono-tabular text-[11px] font-semibold text-[#F5F7FF]">
                    Échap / Esc
                  </div>
                  <div className="text-[11px] text-zinc-400 mt-1">
                    {t('tutorial.shortcutEsc')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'mozart' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-white/[0.05] border border-white/15 flex items-start gap-3">
                <MozartAvatar size="md" />
                <div>
                  <div className="font-semibold text-[#F5F7FF]">
                    {t('tutorial.mozartIntroTitle')}
                  </div>
                  <p className="text-zinc-300 mt-1">{t('tutorial.mozartIntroDesc')}</p>
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#F5F7FF]">
                    <MaestroCodeIcon size={14} className="text-[#C7D2E6]" />
                    <span>{t('tutorial.mozartTier1Title')}</span>
                  </div>
                  <p className="text-zinc-400 mt-1">{t('tutorial.mozartTier1Desc')}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#F5F7FF]">
                    <MaestroStatsIcon size={14} className="text-[#F5F7FF]" />
                    <span>{t('tutorial.mozartTier2Title')}</span>
                  </div>
                  <p className="text-zinc-400 mt-1">{t('tutorial.mozartTier2Desc')}</p>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2 font-semibold text-[#F5F7FF]">
                    <MaestroKeyIcon size={14} className="text-sky-300" />
                    <span>{t('tutorial.mozartTier3Title')}</span>
                  </div>
                  <p className="text-zinc-400 mt-1">{t('tutorial.mozartTier3Desc')}</p>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'apikeys' && (
            <div className="space-y-3.5">
              {/* Reassuring Callout Box */}
              <div className="p-4 rounded-xl bg-white/[0.05] border border-white/15 space-y-2.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F5F7FF]">
                  <ShieldCheck className="w-4 h-4 text-[#C7D2E6] shrink-0" />
                  <span>{t('tutorial.apiCalloutHeading')}</span>
                </div>

                <div className="space-y-2 text-zinc-200">
                  <p>
                    <strong className="text-[#F5F7FF]">
                      {t('tutorial.apiWhatIsTitle')}{' '}
                    </strong>
                    {t('tutorial.apiWhatIsDesc')}
                  </p>
                  <p>
                    <strong className="text-[#F5F7FF]">
                      {t('tutorial.apiWhatForTitle')}{' '}
                    </strong>
                    {t('tutorial.apiWhatForDesc')}
                  </p>
                  <p>
                    <strong className="text-[#F5F7FF]">
                      {t('tutorial.apiSecurityTitle')}{' '}
                    </strong>
                    {t('tutorial.apiSecurityDesc')}
                  </p>
                </div>
              </div>

              {/* Key Formats Cheat Sheet */}
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="font-semibold text-[#F5F7FF]">
                  {t('tutorial.apiFormatsTitle')}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="px-3 py-2 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] flex items-center justify-between">
                    <span className="text-[#E2E8F0] font-medium">Groq (Gratuit & Rapide)</span>
                    <code className="font-mono-tabular text-[11px] text-[#C7D2E6]">
                      gsk_...
                    </code>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] flex items-center justify-between">
                    <span className="text-[#E2E8F0] font-medium">Google Gemini</span>
                    <code className="font-mono-tabular text-[11px] text-[#C7D2E6]">
                      AIza...
                    </code>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] flex items-center justify-between">
                    <span className="text-[#E2E8F0] font-medium">OpenAI / DeepSeek</span>
                    <code className="font-mono-tabular text-[11px] text-[#C7D2E6]">
                      sk-...
                    </code>
                  </div>
                  <div className="px-3 py-2 rounded-lg bg-[#0A0C12]/65 border border-white/[0.08] flex items-center justify-between">
                    <span className="text-[#E2E8F0] font-medium">Anthropic Claude</span>
                    <code className="font-mono-tabular text-[11px] text-[#C7D2E6]">
                      sk-ant-...
                    </code>
                  </div>
                </div>
              </div>

              {onOpenMozartByok && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenMozartByok();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E2E8F0] hover:bg-[#F1F5F9] text-[#0A0C12] font-semibold text-xs cursor-pointer transition-colors"
                >
                  <MaestroKeyIcon size={14} />
                  <span>{t('tutorial.openMozartBtn')}</span>
                </button>
              )}
            </div>
          )}

          {activeTab === 'ecosystem' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#F5F7FF]">
                    <MaestroPartitionIcon size={16} className="text-[#C7D2E6]" />
                    <span>Partition Studio (Orchestra)</span>
                  </div>
                  <a
                    href={PARTITION_STUDIO_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/[0.08] border border-white/15 text-[11px] text-[#F5F7FF] hover:bg-white/[0.14] transition-colors"
                  >
                    <span>{t('tutorial.openPartitionBtn')}</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </a>
                </div>
                <p className="text-zinc-400">{t('tutorial.ecosystemPartitionDesc')}</p>
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-1.5">
                <div className="font-semibold text-[#F5F7FF]">
                  {t('tutorial.ecosystemModulesTitle')}
                </div>
                <p className="text-zinc-400">{t('tutorial.ecosystemModulesDesc')}</p>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end px-5 py-3 border-t border-white/10 bg-white/[0.02]">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-medium text-white cursor-pointer transition-colors"
          >
            {t('crud.close')}
          </button>
        </div>
      </div>
    </div>
  );
}
