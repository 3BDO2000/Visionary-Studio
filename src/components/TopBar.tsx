import React from 'react';
import { Download } from 'lucide-react';
import type { Language, NavTab } from '../types/studio';
import { getTranslations } from '../i18n/translations';

interface TopBarProps {
  lang: Language;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onOpenExport: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  lang,
  activeTab,
  onSelectTab,
  onOpenExport,
}) => {
  const t = getTranslations(lang);
  const navItems: Array<{ id: NavTab; label: string }> = [
    { id: 'editor', label: t.nav.editor },
    { id: 'projects', label: t.nav.projects },
    { id: 'security', label: t.nav.security },
    { id: 'account', label: t.nav.account },
  ];

  return (
    <header className="h-14 border-b border-zinc-200 dark:border-white/10 bg-white dark:bg-[#0F1216] px-4 md:px-6 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Single-line brand wordmark */}
      <button
        type="button"
        onClick={() => onSelectTab('editor')}
        className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-50 whitespace-nowrap shrink-0 hover:opacity-80 transition-opacity cursor-pointer"
      >
        {t.brand}
      </button>

      {/* Zone 2: Clean single-line nav links */}
      <nav className="flex items-center gap-5 md:gap-7 overflow-x-auto no-scrollbar">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                isActive
                  ? 'text-zinc-950 dark:text-amber-400'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-amber-500 dark:bg-amber-400" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary CTA */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onOpenExport}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t.nav.exportCta}</span>
        </button>
      </div>
    </header>
  );
};
