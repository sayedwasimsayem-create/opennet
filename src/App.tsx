/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import type {
  AppView,
  Conversation,
  OpennetSettings,
  ResearchReport,
  SystemHealth,
} from './types/opennet';
import {
  deleteConversationFromList,
  renameConversationInList,
} from './utils/opennetLogic';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { Sidebar } from './components/Sidebar';
import { TopHeader } from './components/TopHeader';
import { MobileNav } from './components/MobileNav';
import { HomeDashboard } from './components/HomeDashboard';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ResearchWorkspace } from './components/ResearchWorkspace';
import { ToolsWorkspace } from './components/ToolsWorkspace';
import { MapsWorkspace } from './components/MapsWorkspace';
import { VideoWorkspace } from './components/VideoWorkspace';
import { CyberDefenseWorkspace } from './components/CyberDefenseWorkspace';
import { SettingsWorkspace } from './components/SettingsWorkspace';

const SETTINGS_KEY = 'opennet_settings_v1';
const CONVERSATIONS_KEY = 'opennet_conversations_v1';
const RESEARCH_KEY = 'opennet_research_v1';

const DEFAULT_SETTINGS: OpennetSettings = {
  userName: 'Researcher',
  theme: 'dark',
  language: 'auto',
  model: 'gemini-4-hydrogen',
  knowledgeLevel: 'standard',
  voiceRate: 1.0,
  autoReadResponses: false,
  researchInChatByDefault: false,
  reduceMotion: false,
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function createEmptyConversation(researchEnabled = false): Conversation {
  return {
    id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: 'New Conversation',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
    researchEnabled,
  };
}

export default function App() {
  const [settings, setSettings] = useState<OpennetSettings>(() => ({
    ...DEFAULT_SETTINGS,
    ...loadJson<Partial<OpennetSettings>>(SETTINGS_KEY, {}),
  }));
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    loadJson<Conversation[]>(CONVERSATIONS_KEY, [])
  );
  const [researchHistory, setResearchHistory] = useState<ResearchReport[]>(() =>
    loadJson<ResearchReport[]>(RESEARCH_KEY, [])
  );

  const [activeView, setActiveView] = useState<AppView>('home');
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [pendingChatPrompt, setPendingChatPrompt] = useState<string | null>(null);
  const [pendingResearchQuery, setPendingResearchQuery] = useState<string | null>(null);
  const [health, setHealth] = useState<SystemHealth | null>(null);

  const isOnline = useOnlineStatus();
  const pwaInstall = usePWAInstall();

  // Apply Dark / Light class to <html>
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  // Persist conversations cleanly (strip large binary base64 payloads for localStorage reliability)
  useEffect(() => {
    try {
      const compact = conversations.slice(0, 30).map((c) => ({
        ...c,
        messages: c.messages.map((m) => ({
          ...m,
          isStreaming: false,
          attachments: m.attachments?.map((att) => ({
            ...att,
            base64Data: undefined,
          })),
        })),
      }));
      localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(compact));
    } catch {
      // Ignore storage quota errors
    }
  }, [conversations]);

  useEffect(() => {
    try {
      localStorage.setItem(RESEARCH_KEY, JSON.stringify(researchHistory.slice(0, 20)));
    } catch {
      // Ignore storage quota errors
    }
  }, [researchHistory]);

  const fetchHealth = useCallback(async () => {
    try {
      const res = await fetch('/api/health');
      if (res.ok) {
        const data = (await res.json()) as SystemHealth;
        setHealth(data);
      }
    } catch {
      setHealth((prev) =>
        prev
          ? { ...prev, status: 'offline' }
          : {
              status: 'offline',
              aiConfigured: false,
              defaultModel: 'gemini-4-hydrogen',
              availableModels: [],
              capabilities: {
                webSearch: false,
                mapsGrounding: false,
                urlContext: false,
                multimodal: false,
              },
              serverUptimeSec: 0,
              checkedAt: new Date().toISOString(),
              lastSuccessfulRequestAt: null,
            }
      );
    }
  }, []);

  useEffect(() => {
    void fetchHealth();
  }, [fetchHealth]);

  const handleSuccessfulAiCall = useCallback(() => {
    setHealth((prev) =>
      prev
        ? { ...prev, lastSuccessfulRequestAt: new Date().toISOString() }
        : prev
    );
  }, []);

  const updateSettings = (partial: Partial<OpennetSettings>) => {
    setSettings((prev) => ({ ...prev, ...partial }));
  };

  const handleNewConversation = (researchEnabled = settings.researchInChatByDefault) => {
    const fresh = createEmptyConversation(researchEnabled);
    setConversations((prev) => [fresh, ...prev]);
    setActiveConversationId(fresh.id);
    setActiveView('chat');
    return fresh;
  };

  const handleStartChatWithPrompt = (prompt: string, researchEnabled?: boolean) => {
    const fresh = handleNewConversation(researchEnabled ?? settings.researchInChatByDefault);
    if (prompt.trim()) {
      setPendingChatPrompt(prompt.trim());
    }
    setActiveConversationId(fresh.id);
    setActiveView('chat');
  };

  const handleStartResearchWithQuery = (query: string) => {
    if (query.trim()) {
      setPendingResearchQuery(query.trim());
    }
    setActiveView('research');
  };

  const handleSelectConversation = (id: string) => {
    setActiveConversationId(id);
    setActiveView('chat');
  };

  const handleUpdateConversation = (updated: Conversation) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === updated.id);
      if (!exists) return [updated, ...prev];
      return prev.map((c) => (c.id === updated.id ? updated : c));
    });
  };

  const handleRenameConversation = (id: string, title: string) => {
    setConversations((prev) => renameConversationInList(prev, id, title));
  };

  const handleDeleteConversation = (id: string) => {
    setConversations((prev) => deleteConversationFromList(prev, id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
    }
  };

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ??
    conversations[0] ??
    createEmptyConversation(settings.researchInChatByDefault);

  // Ensure an active conversation exists when opening chat directly
  useEffect(() => {
    if (activeView === 'chat' && conversations.length === 0) {
      const fresh = createEmptyConversation(settings.researchInChatByDefault);
      setConversations([fresh]);
      setActiveConversationId(fresh.id);
    } else if (activeView === 'chat' && !activeConversationId && conversations.length > 0) {
      setActiveConversationId(conversations[0].id);
    }
  }, [activeView, activeConversationId, conversations, settings.researchInChatByDefault]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <Sidebar
        activeView={activeView}
        onSelectView={setActiveView}
        conversations={conversations}
        activeConversationId={activeConversationId}
        onSelectConversation={handleSelectConversation}
        onNewConversation={() => handleNewConversation()}
        onRenameConversation={handleRenameConversation}
        onDeleteConversation={handleDeleteConversation}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <TopHeader
          activeView={activeView}
          theme={settings.theme}
          onToggleTheme={() =>
            updateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
          }
          onOpenMobileMenu={() => setMobileDrawerOpen(true)}
          onNewChat={() => handleNewConversation()}
          health={health}
          isOnline={isOnline}
          canInstallPWA={pwaInstall.isInstallable && !pwaInstall.isInstalled}
          onInstallPWA={() => void pwaInstall.install()}
        />

        {!isOnline && (
          <div className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-1.5 text-center text-xs text-amber-300">
            Offline Mode — Cached interface and local history remain available. Live AI and search
            require an internet connection.
          </div>
        )}

        <main className="flex-1 min-h-0 overflow-y-auto">
          {activeView === 'home' && (
            <HomeDashboard
              settings={settings}
              health={health}
              isOnline={isOnline}
              conversations={conversations}
              researchHistory={researchHistory}
              onStartChatWithPrompt={handleStartChatWithPrompt}
              onStartResearchWithQuery={handleStartResearchWithQuery}
              onSelectConversation={handleSelectConversation}
              onNavigate={setActiveView}
            />
          )}

          {activeView === 'chat' && (
            <ChatWorkspace
              conversation={activeConversation}
              settings={settings}
              onUpdateConversation={handleUpdateConversation}
              onUpdateSettings={updateSettings}
              pendingPrompt={pendingChatPrompt}
              onConsumePendingPrompt={() => setPendingChatPrompt(null)}
              onSuccessfulAiCall={handleSuccessfulAiCall}
            />
          )}

          {activeView === 'research' && (
            <ResearchWorkspace
              settings={settings}
              history={researchHistory}
              onSaveReport={(report) =>
                setResearchHistory((prev) => [report, ...prev.filter((r) => r.id !== report.id)])
              }
              pendingQuery={pendingResearchQuery}
              onConsumePendingQuery={() => setPendingResearchQuery(null)}
              onSuccessfulAiCall={handleSuccessfulAiCall}
            />
          )}

          {activeView === 'tools' && (
            <ToolsWorkspace
              health={health}
              onNavigate={setActiveView}
              onLaunchPrompt={handleStartChatWithPrompt}
            />
          )}

          {activeView === 'maps' && (
            <MapsWorkspace
              language={settings.language}
              onSuccessfulAiCall={handleSuccessfulAiCall}
            />
          )}

          {activeView === 'video' && (
            <VideoWorkspace
              language={settings.language}
              onSuccessfulAiCall={handleSuccessfulAiCall}
            />
          )}

          {activeView === 'cyber' && (
            <CyberDefenseWorkspace
              language={settings.language}
              onSuccessfulAiCall={handleSuccessfulAiCall}
            />
          )}

          {activeView === 'settings' && (
            <SettingsWorkspace
              settings={settings}
              onUpdateSettings={updateSettings}
              health={health}
              isOnline={isOnline}
              onRefreshHealth={() => void fetchHealth()}
              onClearConversations={() => {
                setConversations([]);
                setActiveConversationId(null);
              }}
              onClearResearch={() => setResearchHistory([])}
              pwaInstallState={pwaInstall}
            />
          )}
        </main>
      </div>

      <MobileNav
        activeView={activeView}
        onSelectView={setActiveView}
        onOpenDrawer={() => setMobileDrawerOpen(true)}
      />
    </div>
  );
}
