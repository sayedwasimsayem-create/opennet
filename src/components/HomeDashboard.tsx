import React, { useState } from 'react';
import {
  ArrowRight,
  Compass,
  FileSearch,
  MessageSquare,
  Plus,
  Shield,
  Video,
  Wrench,
} from 'lucide-react';
import type {
  AppView,
  Conversation,
  OpennetSettings,
  ResearchReport,
  SystemHealth,
} from '../types/opennet';
import { getTimeGreeting } from '../utils/opennetLogic';
import { NetworkGlobeCanvas } from './NetworkGlobeCanvas';

interface HomeDashboardProps {
  settings: OpennetSettings;
  health: SystemHealth | null;
  isOnline: boolean;
  conversations: Conversation[];
  researchHistory: ResearchReport[];
  onStartChatWithPrompt: (prompt: string, researchEnabled?: boolean) => void;
  onStartResearchWithQuery: (query: string) => void;
  onSelectConversation: (id: string) => void;
  onNavigate: (view: AppView) => void;
}

const RESEARCH_SHORTCUTS = [
  'Compare solid-state battery breakthroughs and commercialization timelines',
  'Summarize recent quantum error correction milestones with verified sources',
  'Explain zero-trust defensive network architecture for modern cloud apps',
  'বাংলাদেশের নবায়নযোগ্য জ্বালানি ও সৌর বিদ্যুৎ প্রকল্পের বর্তমান অবস্থা',
];

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  settings,
  health,
  isOnline,
  conversations,
  researchHistory,
  onStartChatWithPrompt,
  onStartResearchWithQuery,
  onSelectConversation,
  onNavigate,
}) => {
  const [commandInput, setCommandInput] = useState('');
  const [targetAction, setTargetAction] = useState<'chat' | 'research'>('chat');

  const greeting = getTimeGreeting(new Date().getHours(), settings.language);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed) {
      onNavigate(targetAction);
      return;
    }
    if (targetAction === 'research') {
      onStartResearchWithQuery(trimmed);
    } else {
      onStartChatWithPrompt(trimmed, settings.researchInChatByDefault);
    }
    setCommandInput('');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8 p-4 sm:p-6 pb-24 lg:pb-10">
      {/* Hero Banner with Smart Launch Bar */}
      <section className="relative overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[#050505] text-[#F5F5F5]">
        <img
          src="/src/assets/images/opennet_banner_1796034411725.jpg"
          alt="OPENNET command horizon"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#050505] via-[#050505]/75 to-[#050505]/40"
          aria-hidden="true"
        />

        <div className="relative z-10 p-6 sm:p-8 lg:p-10 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-4">
              <img
                src="/src/assets/images/opennet_emblem_1796034411027.jpg"
                alt="OPENNET Core Emblem"
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-xl border border-[#292929] object-cover shrink-0"
              />
              <div>
                <p className="text-xs font-mono tracking-widest uppercase text-[#FF303D]">
                  OPENNET · Intelligence Without Boundaries
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F5F5F5] mt-1">
                  {greeting}
                </h2>
              </div>
            </div>
          </div>

          <p className="max-w-2xl text-sm sm:text-base text-[#D4D4D8] leading-relaxed">
            Your intelligence workspace is ready. What would you like to discover, research,
            create, or solve today?
          </p>

          {/* Smart Search & Launch Composer */}
          <form onSubmit={handleLaunch} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <label htmlFor="home-smart-input" className="sr-only">
                  Ask OPENNET or start a live research query
                </label>
                <input
                  id="home-smart-input"
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder={
                    targetAction === 'research'
                      ? 'Enter a topic for verified live web research...'
                      : 'Ask a question, paste code, or describe a problem in English or বাংলা...'
                  }
                  className="w-full rounded-xl border border-[#292929] bg-[#0A0A0A]/90 px-4 py-3 text-sm text-[#F5F5F5] placeholder:text-[#999999] focus:border-[#FF303D] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div className="inline-flex rounded-xl border border-[#292929] bg-[#0A0A0A] p-1">
                  <button
                    type="button"
                    onClick={() => setTargetAction('chat')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      targetAction === 'chat'
                        ? 'bg-[#C90020] text-[#F5F5F5]'
                        : 'text-[#999999] hover:text-[#F5F5F5]'
                    }`}
                  >
                    AI Chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetAction('research')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      targetAction === 'research'
                        ? 'bg-[#C90020] text-[#F5F5F5]'
                        : 'text-[#999999] hover:text-[#F5F5F5]'
                    }`}
                  >
                    Research
                  </button>
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C90020] px-5 py-3 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] transition-colors whitespace-nowrap"
                >
                  <span>Launch</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </form>

          {/* Truthful Status Row */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 text-xs text-[#999999] border-t border-[#292929]/70">
            <span>
              AI Engine:{' '}
              <strong className="text-[#F5F5F5] font-medium">
                {health?.aiConfigured ? settings.model : 'Not Configured'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Network:{' '}
              <strong className={isOnline ? 'text-emerald-400 font-medium' : 'text-amber-400 font-medium'}>
                {isOnline ? 'Online' : 'Offline'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Web Grounding:{' '}
              <strong className="text-[#F5F5F5] font-medium">
                {health?.capabilities.webSearch ? 'Available' : 'Requires Server Key'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Language:{' '}
              <strong className="text-[#F5F5F5] font-medium">English / বাংলা</strong>
            </span>
          </div>
        </div>
      </section>

      {/* Primary Workspace Quick Grid */}
      <section aria-labelledby="workspaces-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 id="workspaces-heading" className="font-display text-lg font-semibold text-[var(--text-primary)]">
            Intelligence Modules
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('tools')}
            className="text-xs font-medium text-[#FF303D] hover:underline whitespace-nowrap"
          >
            View all tools
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="group flex flex-col items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 text-left hover:border-[#C90020] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C90020]/15 text-[#FF303D]">
              <MessageSquare className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                AI Assistant
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                Streaming multilingual reasoning, code, math equations, and multimodal file analysis.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('research')}
            className="group flex flex-col items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 text-left hover:border-[#C90020] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C90020]/15 text-[#FF303D]">
              <FileSearch className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Research Workspace
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                Live web search synthesis separating verified evidence, contradictions, and citations.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('maps')}
            className="group flex flex-col items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 text-left hover:border-[#C90020] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C90020]/15 text-[#FF303D]">
              <Compass className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Maps & Places
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                Location search, permission-gated coordinates, distance math, and Google Maps links.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('cyber')}
            className="group flex flex-col items-start gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 text-left hover:border-[#C90020] transition-colors"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#C90020]/15 text-[#FF303D]">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h4 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Cyber Defense
              </h4>
              <p className="mt-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                Authorized defensive log triage, firewall posture review, and security audit reports.
              </p>
            </div>
          </button>
        </div>
      </section>

      {/* Two-Column Split: Research Shortcuts & Global Topology */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Research Shortcuts
              </h3>
              <span className="text-xs text-[var(--text-secondary)]">Live Web Grounding</span>
            </div>
            <div className="space-y-2">
              {RESEARCH_SHORTCUTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onStartResearchWithQuery(prompt)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-left text-xs sm:text-sm text-[var(--text-primary)] hover:border-[#C90020] transition-colors"
                >
                  <span className="line-clamp-1">{prompt}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#FF303D]" />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
            <button
              type="button"
              onClick={() => onNavigate('video')}
              className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)]"
            >
              <Video className="h-3.5 w-3.5 text-[#FF303D]" />
              <span>Video Intelligence</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('tools')}
              className="inline-flex items-center gap-1.5 hover:text-[var(--text-primary)]"
            >
              <Wrench className="h-3.5 w-3.5 text-[#FF303D]" />
              <span>All Connected Tools</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 flex flex-col">
          <NetworkGlobeCanvas
            height={264}
            caption="Global Reference Topology · Simulated Defense Nodes"
          />
        </div>
      </section>

      {/* Recent Conversations & Research History */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Recent Conversations
            </h3>
            <button
              type="button"
              onClick={() => onStartChatWithPrompt('', false)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#FF303D] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New</span>
            </button>
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-4">
              No conversations started yet. Enter a prompt above or start a new chat.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {conversations.slice(0, 4).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => onSelectConversation(c.id)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-[#FF303D] transition-colors"
                >
                  <span className="text-sm text-[var(--text-primary)] truncate">{c.title}</span>
                  <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                    {c.messages.length} msgs
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Recent Research Briefs
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('research')}
              className="text-xs font-medium text-[#FF303D] hover:underline"
            >
              Open Workspace
            </button>
          </div>
          {researchHistory.length === 0 ? (
            <p className="text-xs text-[var(--text-secondary)] py-4">
              No saved research reports yet. Run a live web research query to generate verified reports.
            </p>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {researchHistory.slice(0, 4).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onNavigate('research')}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:text-[#FF303D] transition-colors"
                >
                  <span className="text-sm text-[var(--text-primary)] truncate">{r.query}</span>
                  <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                    {r.sources.length} sources
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
