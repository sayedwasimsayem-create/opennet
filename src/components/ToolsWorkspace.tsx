import React, { useState } from 'react';
import {
  ArrowUpRight,
  Calculator,
  Code2,
  Compass,
  FileText,
  Globe,
  Languages,
  Mic,
  Search,
  Shield,
  Video,
} from 'lucide-react';
import type { AppView, SystemHealth } from '../types/opennet';

interface ToolsWorkspaceProps {
  health: SystemHealth | null;
  onNavigate: (view: AppView) => void;
  onLaunchPrompt: (prompt: string, researchEnabled?: boolean) => void;
}

interface ToolDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  available: boolean;
  statusLabel: string;
  icon: React.FC<{ className?: string }>;
  actionLabel: string;
  onOpen: () => void;
}

export const ToolsWorkspace: React.FC<ToolsWorkspaceProps> = ({
  health,
  onNavigate,
  onLaunchPrompt,
}) => {
  const [filterCategory, setFilterCategory] = useState<string>('All');

  const aiReady = Boolean(health?.aiConfigured);
  const speechAvailable =
    typeof window !== 'undefined' &&
    ('speechSynthesis' in window ||
      'SpeechRecognition' in window ||
      'webkitSpeechRecognition' in window);

  const tools: ToolDefinition[] = [
    {
      id: 'web-search',
      name: 'Live Web Search',
      category: 'Research',
      description: 'Real-time Google Search grounding with verified clickable citations.',
      available: Boolean(health?.capabilities.webSearch),
      statusLabel: health?.capabilities.webSearch ? 'Connected' : 'Server Key Needed',
      icon: Globe,
      actionLabel: 'Open Research',
      onOpen: () => onNavigate('research'),
    },
    {
      id: 'maps-intel',
      name: 'Maps & Location',
      category: 'Spatial',
      description: 'Place search, coordinates, Google Maps links, and great-circle distance math.',
      available: Boolean(health?.capabilities.mapsGrounding),
      statusLabel: health?.capabilities.mapsGrounding ? 'Connected' : 'Server Key Needed',
      icon: Compass,
      actionLabel: 'Open Maps',
      onOpen: () => onNavigate('maps'),
    },
    {
      id: 'video-intel',
      name: 'Video Intelligence',
      category: 'Media',
      description: 'Search public videos and extract key concepts from pasted transcripts or URLs.',
      available: aiReady,
      statusLabel: aiReady ? 'Connected' : 'Server Key Needed',
      icon: Video,
      actionLabel: 'Open Video Intel',
      onOpen: () => onNavigate('video'),
    },
    {
      id: 'doc-analysis',
      name: 'Document, PDF & Image Analysis',
      category: 'Multimodal',
      description: 'Upload PNG/JPG images, PDFs, CSV, JSON, or text files up to 8 MB for Q&A.',
      available: Boolean(health?.capabilities.multimodal),
      statusLabel: health?.capabilities.multimodal ? 'Connected' : 'Server Key Needed',
      icon: FileText,
      actionLabel: 'Open in Chat',
      onOpen: () => onNavigate('chat'),
    },
    {
      id: 'code-assist',
      name: 'Code & Architecture Assistant',
      category: 'Engineering',
      description: 'Generate, debug, and review TypeScript, Python, SQL, and systems code.',
      available: aiReady,
      statusLabel: aiReady ? 'Connected' : 'Server Key Needed',
      icon: Code2,
      actionLabel: 'Start Coding Chat',
      onOpen: () =>
        onLaunchPrompt(
          'I need help designing or debugging code. Ask me what language and problem I am working on.',
          false
        ),
    },
    {
      id: 'math-solver',
      name: 'Mathematical Problem Solver',
      category: 'Science',
      description: 'Step-by-step symbolic derivations rendered cleanly with KaTeX equations.',
      available: aiReady,
      statusLabel: aiReady ? 'Connected' : 'Server Key Needed',
      icon: Calculator,
      actionLabel: 'Open Math Mode',
      onOpen: () =>
        onLaunchPrompt(
          'Solve and derive this step-by-step with clear equations: ',
          false
        ),
    },
    {
      id: 'translation',
      name: 'Bengali & English Translation',
      category: 'Language',
      description: 'Bidirectional English and বাংলা translation preserving technical meaning.',
      available: aiReady,
      statusLabel: aiReady ? 'Connected' : 'Server Key Needed',
      icon: Languages,
      actionLabel: 'Open Translator',
      onOpen: () =>
        onLaunchPrompt(
          'Translate accurately between English and Bengali (বাংলা). Ask me for the text to translate.',
          false
        ),
    },
    {
      id: 'cyber-defense',
      name: 'Defensive Log & Posture Analyzer',
      category: 'Security',
      description: 'Authorized log severity classification, IP extraction, and hardening guidance.',
      available: true,
      statusLabel: 'Available (Local + AI)',
      icon: Shield,
      actionLabel: 'Open Defense',
      onOpen: () => onNavigate('cyber'),
    },
    {
      id: 'voice-tools',
      name: 'Voice Input & Text-to-Speech',
      category: 'Media',
      description: 'Browser Web Speech API dictation and audio playback inside AI Chat.',
      available: speechAvailable,
      statusLabel: speechAvailable ? 'Browser Supported' : 'Unsupported in Browser',
      icon: Mic,
      actionLabel: 'Open Chat Voice',
      onOpen: () => onNavigate('chat'),
    },
    {
      id: 'calendar-weather',
      name: 'Google Calendar & External OAuth',
      category: 'Integrations',
      description: 'Personal calendar sync requires explicit OAuth client setup before activation.',
      available: false,
      statusLabel: 'Not Connected',
      icon: Search,
      actionLabel: 'Check Settings',
      onOpen: () => onNavigate('settings'),
    },
  ];

  const categories = ['All', ...Array.from(new Set(tools.map((t) => t.category)))];
  const visibleTools =
    filterCategory === 'All' ? tools : tools.filter((t) => t.category === filterCategory);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            OPENNET Modular Tool Ecosystem
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)]">
            Every tool reports its real server or browser availability status. Unconfigured
            integrations are clearly marked.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Tool categories">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={filterCategory === cat}
              onClick={() => setFilterCategory(cat)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                filterCategory === cat
                  ? 'bg-[#C90020] text-[#F5F5F5]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleTools.map((tool) => {
          const Icon = tool.icon;
          return (
            <div
              key={tool.id}
              className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[#FF303D]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <span
                    className={`text-[11px] font-medium ${
                      tool.available ? 'text-emerald-400' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {tool.statusLabel}
                  </span>
                </div>

                <div>
                  <div className="text-[11px] text-[var(--text-secondary)] mb-0.5">
                    {tool.category}
                  </div>
                  <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                    {tool.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                    {tool.description}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={tool.onOpen}
                className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors ${
                  tool.available
                    ? 'bg-[#C90020] text-[#F5F5F5] hover:bg-[#FF303D]'
                    : 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{tool.actionLabel}</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
