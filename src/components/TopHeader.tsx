import React from 'react';
import { Download, Menu, Moon, Plus, Sun } from 'lucide-react';
import type { AppView, SystemHealth, ThemeMode } from '../types/opennet';

interface TopHeaderProps {
  activeView: AppView;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onOpenMobileMenu: () => void;
  onNewChat: () => void;
  health: SystemHealth | null;
  isOnline: boolean;
  canInstallPWA: boolean;
  onInstallPWA: () => void;
}

const VIEW_LABELS: Record<AppView, { full: string; short: string }> = {
  home: { full: 'Intelligence Dashboard', short: 'Dashboard' },
  chat: { full: 'AI Conversation', short: 'Chat' },
  research: { full: 'Research Workspace', short: 'Research' },
  tools: { full: 'Tool Ecosystem', short: 'Tools' },
  maps: { full: 'Map & Location Intelligence', short: 'Maps' },
  video: { full: 'Video Intelligence', short: 'Video' },
  cyber: { full: 'Cyber Defense', short: 'Defense' },
  settings: { full: 'Settings & Transparency', short: 'Settings' },
};

export const TopHeader: React.FC<TopHeaderProps> = ({
  activeView,
  theme,
  onToggleTheme,
  onOpenMobileMenu,
  onNewChat,
  health,
  isOnline,
  canInstallPWA,
  onInstallPWA,
}) => {
  const statusText = !isOnline
    ? 'Offline'
    : health?.aiConfigured
      ? `${health.defaultModel} · Ready`
      : 'AI Key Needed';

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]/95 px-4 backdrop-blur-md">
      {/* Zone 1: Menu trigger + View Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="lg:hidden inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)]"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display text-sm font-bold tracking-wider text-[#FF303D] lg:hidden whitespace-nowrap shrink-0">
            OPENNET
          </span>
          <span className="text-[var(--border-subtle)] lg:hidden" aria-hidden="true">
            /
          </span>
          <h1 className="font-display text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
            <span className="sm:hidden">{VIEW_LABELS[activeView].short}</span>
            <span className="hidden sm:inline">{VIEW_LABELS[activeView].full}</span>
          </h1>
        </div>
      </div>

      {/* Zone 2: Truthful system status readout */}
      <div className="hidden md:flex items-center gap-2 text-xs text-[var(--text-secondary)] whitespace-nowrap shrink-0">
        <span className="font-mono">{statusText}</span>
      </div>

      {/* Zone 3: Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {canInstallPWA && (
          <button
            type="button"
            onClick={onInstallPWA}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C90020] transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5 text-[#FF303D]" />
            <span>Install App</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          className="inline-flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[#C90020] transition-colors"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onNewChat}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#C90020] px-3.5 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#FF303D] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">New Chat</span>
          <span className="sm:hidden">New</span>
        </button>
      </div>
    </header>
  );
};
