import React from 'react';
import { FolderOpen, Trash2, Lock } from 'lucide-react';
import type { AuthUser, Language, SavedProjectSummary } from '../types/studio';
import { getTranslations } from '../i18n/translations';

interface ProjectsViewProps {
  lang: Language;
  user: AuthUser | null;
  projects: SavedProjectSummary[];
  loading: boolean;
  onLoadProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
  onGoToAccount: () => void;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  lang,
  user,
  projects,
  loading,
  onLoadProject,
  onDeleteProject,
  onGoToAccount,
}) => {
  const t = getTranslations(lang);

  return (
    <div className="flex-1 overflow-y-auto px-6 py-8 max-w-6xl mx-auto w-full">
      <div className="pb-6 border-b border-zinc-200 dark:border-white/10">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          {t.projects.title}
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">{t.projects.subtitle}</p>
      </div>

      {!user ? (
        <div className="mt-10 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-8 text-center max-w-lg mx-auto">
          <Lock className="w-8 h-8 text-amber-500 mx-auto mb-3" />
          <p className="text-sm text-zinc-700 dark:text-zinc-300 mb-5">
            {t.projects.signInRequired}
          </p>
          <button
            type="button"
            onClick={onGoToAccount}
            className="px-5 py-2.5 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors cursor-pointer"
          >
            {t.account.signIn}
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-72 rounded-xl border border-zinc-200 dark:border-white/10 bg-zinc-100 dark:bg-white/5 animate-pulse"
            />
          ))}
        </div>
      ) : projects.length === 0 ? (
        <div className="mt-10 rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] p-8 text-center max-w-lg mx-auto">
          <FolderOpen className="w-8 h-8 text-zinc-400 mx-auto mb-3" />
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{t.projects.empty}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {projects.map((p) => (
            <article
              key={p.id}
              className="rounded-xl border border-zinc-200 dark:border-white/10 bg-white dark:bg-[#13161B] overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-zinc-900 overflow-hidden">
                <img
                  src={p.thumbnail_data}
                  alt={p.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {p.title}
                  </h3>
                  <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400 mt-1 font-mono tabular-nums">
                    <span>
                      {p.width}×{p.height}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{p.aspect_ratio}</span>
                    <span aria-hidden="true">·</span>
                    <span>{new Date(p.updated_at).toLocaleDateString()}</span>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 pt-3 border-t border-zinc-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => onLoadProject(p.id)}
                    className="flex-1 py-2 px-3 rounded-lg text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors cursor-pointer"
                  >
                    {t.projects.load}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProject(p.id)}
                    className="p-2 rounded-lg text-zinc-500 hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer"
                    aria-label={t.projects.delete}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
