import React, { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { StudioEditor } from './components/StudioEditor';
import { ProjectsView } from './components/ProjectsView';
import { SecurityView } from './components/SecurityView';
import { AccountView } from './components/AccountView';
import { ExportModal } from './components/ExportModal';
import { SAMPLE_IMAGES } from './i18n/translations';
import { DEFAULT_ADJUSTMENTS, DEFAULT_TRANSFORM } from './utils/canvasEngine';
import { apiRequest } from './utils/api';
import type {
  AuthUser,
  EditorSnapshot,
  Language,
  NavTab,
  SavedProjectSummary,
  SecurityPosture,
} from './types/studio';

function createInitialSnapshot(): EditorSnapshot {
  const initialLayerId = 'layer-initial-portrait';
  return {
    layers: [
      {
        id: initialLayerId,
        name: 'Studio Portrait',
        kind: 'subject',
        imageDataUrl: SAMPLE_IMAGES.portraitStudio,
        visible: true,
        opacity: 1,
        blendMode: 'source-over',
        scale: 1,
        offsetX: 0,
        offsetY: 0,
      },
    ],
    activeLayerId: initialLayerId,
    adjustments: DEFAULT_ADJUSTMENTS,
    transform: DEFAULT_TRANSFORM,
  };
}

export default function App() {
  const [lang, setLang] = useState<Language>('ar');
  const [isDark, setIsDark] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<NavTab>('editor');
  const [aiMasterEnabled, setAiMasterEnabled] = useState<boolean>(true);
  const [exportOpen, setExportOpen] = useState<boolean>(false);

  // History stack for editor
  const [history, setHistory] = useState<EditorSnapshot[]>(() => [createInitialSnapshot()]);
  const [historyIndex, setHistoryIndex] = useState<number>(0);
  const currentSnapshot = history[historyIndex];
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 1080, height: 1440 });

  // Auth, Projects & Security Posture
  const [user, setUser] = useState<AuthUser | null>(null);
  const [projects, setProjects] = useState<SavedProjectSummary[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [posture, setPosture] = useState<SecurityPosture | null>(null);

  // Sync HTML dir/lang & dark class
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  const fetchPosture = useCallback(async () => {
    try {
      const data = await apiRequest<SecurityPosture>('/api/security/posture');
      setPosture(data);
    } catch {
      // ignore
    }
  }, []);

  const fetchCurrentUser = useCallback(async () => {
    try {
      const data = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    }
  }, []);

  const fetchProjects = useCallback(async () => {
    if (!user) {
      setProjects([]);
      return;
    }
    setProjectsLoading(true);
    try {
      const data = await apiRequest<{ projects: SavedProjectSummary[] }>('/api/projects');
      setProjects(data.projects);
    } catch {
      setProjects([]);
    } finally {
      setProjectsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchPosture();
    fetchCurrentUser();
  }, [fetchPosture, fetchCurrentUser]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleCommitSnapshot = useCallback(
    (next: EditorSnapshot, recordHistory = true) => {
      if (recordHistory) {
        setHistory((prev) => {
          const sliced = prev.slice(0, historyIndex + 1);
          const updated = [...sliced, next].slice(-30);
          setHistoryIndex(updated.length - 1);
          return updated;
        });
      } else {
        setHistory((prev) => {
          const copy = [...prev];
          copy[historyIndex] = next;
          return copy;
        });
      }
    },
    [historyIndex]
  );

  const handleUndo = useCallback(() => {
    setHistoryIndex((idx) => Math.max(0, idx - 1));
  }, []);

  const handleRedo = useCallback(() => {
    setHistoryIndex((idx) => Math.min(history.length - 1, idx + 1));
  }, [history.length]);

  const handleResetAll = useCallback(() => {
    const base = createInitialSnapshot();
    setHistory([base]);
    setHistoryIndex(0);
  }, []);

  const handleSaveProject = async (
    title: string,
    thumbnailData: string,
    width: number,
    height: number
  ) => {
    if (!user) {
      setActiveTab('account');
      return;
    }
    await apiRequest('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        title,
        thumbnailData,
        stateJson: JSON.stringify(currentSnapshot),
        width,
        height,
        aspectRatio: currentSnapshot.transform.aspectRatio,
      }),
    });
    await fetchProjects();
  };

  const handleLoadProject = async (projectId: string) => {
    const res = await apiRequest<{ project: { state_json: string } }>(`/api/projects/${projectId}`);
    const parsed = JSON.parse(res.project.state_json) as EditorSnapshot;
    setHistory([parsed]);
    setHistoryIndex(0);
    setActiveTab('editor');
  };

  const handleDeleteProject = async (projectId: string) => {
    await apiRequest(`/api/projects/${projectId}`, { method: 'DELETE' });
    await fetchProjects();
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-zinc-50 dark:bg-[#0B0D10] text-zinc-900 dark:text-zinc-100">
      <TopBar
        lang={lang}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenExport={() => setExportOpen(true)}
      />

      {activeTab === 'editor' && (
        <StudioEditor
          lang={lang}
          onChangeLang={setLang}
          isDark={isDark}
          onToggleTheme={() => setIsDark((v) => !v)}
          aiMasterEnabled={aiMasterEnabled}
          onToggleAiMaster={setAiMasterEnabled}
          snapshot={currentSnapshot}
          onCommitSnapshot={handleCommitSnapshot}
          canUndo={historyIndex > 0}
          canRedo={historyIndex < history.length - 1}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onResetAll={handleResetAll}
          onSaveProject={handleSaveProject}
          canvasDimensions={canvasDimensions}
          onDimensionsChange={setCanvasDimensions}
        />
      )}

      {activeTab === 'projects' && (
        <ProjectsView
          lang={lang}
          user={user}
          projects={projects}
          loading={projectsLoading}
          onLoadProject={handleLoadProject}
          onDeleteProject={handleDeleteProject}
          onGoToAccount={() => setActiveTab('account')}
        />
      )}

      {activeTab === 'security' && (
        <SecurityView lang={lang} user={user} posture={posture} />
      )}

      {activeTab === 'account' && (
        <AccountView
          lang={lang}
          user={user}
          posture={posture}
          onAuthChange={(u) => {
            setUser(u);
            fetchPosture();
          }}
          onRefreshPosture={fetchPosture}
        />
      )}

      <ExportModal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        lang={lang}
        layers={currentSnapshot.layers}
        adjustments={currentSnapshot.adjustments}
        transform={currentSnapshot.transform}
        retouchOverlayDataUrl={currentSnapshot.retouchOverlayDataUrl}
        baseWidth={canvasDimensions.width}
        baseHeight={canvasDimensions.height}
      />
    </div>
  );
}
