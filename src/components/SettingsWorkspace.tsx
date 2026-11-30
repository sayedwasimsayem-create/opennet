import React, { useCallback, useEffect, useState } from 'react';
import { Activity, ChevronDown, ChevronUp, Download, RefreshCw, Smartphone, Trash2 } from 'lucide-react';
import type {
  DiagnosticsSnapshot,
  KnowledgeLevel,
  LanguagePref,
  ModelId,
  OpennetSettings,
  SystemHealth,
} from '../types/opennet';

interface SettingsWorkspaceProps {
  settings: OpennetSettings;
  onUpdateSettings: (partial: Partial<OpennetSettings>) => void;
  health: SystemHealth | null;
  isOnline: boolean;
  onRefreshHealth: () => void;
  onClearConversations: () => void;
  onClearResearch: () => void;
  pwaInstallState: {
    isInstallable: boolean;
    isInstalled: boolean;
    isIOS: boolean;
    install: () => Promise<boolean>;
  };
}

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({
  settings,
  onUpdateSettings,
  health,
  isOnline,
  onRefreshHealth,
  onClearConversations,
  onClearResearch,
  pwaInstallState,
}) => {
  const [confirmClearChats, setConfirmClearChats] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [diagnostics, setDiagnostics] = useState<DiagnosticsSnapshot | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);

  const loadDiagnostics = useCallback(async () => {
    setDiagLoading(true);
    try {
      const res = await fetch('/api/diagnostics');
      if (res.ok) {
        const data = (await res.json()) as DiagnosticsSnapshot;
        setDiagnostics(data);
      }
    } catch {
      // Ignore network failure during optional diagnostics fetch
    } finally {
      setDiagLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showDiagnostics) {
      void loadDiagnostics();
    }
  }, [showDiagnostics, loadDiagnostics]);

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      {/* AI System Transparency Card */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              AI System Transparency
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Truthful diagnostics reported directly by your browser and backend server.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefreshHealth}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs hover:border-[#C90020]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Refresh Status</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">AI Connection</span>
            <strong
              className={`mt-1 block text-sm ${
                health?.aiConfigured ? 'text-emerald-400' : 'text-amber-400'
              }`}
            >
              {health?.aiConfigured ? 'Connected' : 'Server Key Not Configured'}
            </strong>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">Selected Model</span>
            <strong className="mt-1 block text-sm font-mono text-[var(--text-primary)]">
              {settings.model}
            </strong>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">Browser Connectivity</span>
            <strong
              className={`mt-1 block text-sm ${
                isOnline ? 'text-emerald-400' : 'text-[#FF303D]'
              }`}
            >
              {isOnline ? 'Online' : 'Offline'}
            </strong>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">Search & Maps Grounding</span>
            <strong className="mt-1 block text-sm text-[var(--text-primary)]">
              {health?.capabilities.webSearch ? 'Enabled' : 'Unavailable'}
            </strong>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">Server Uptime</span>
            <strong className="mt-1 block text-sm font-mono tabular-nums text-[var(--text-primary)]">
              {health ? `${health.serverUptimeSec}s` : 'Unknown'}
            </strong>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5">
            <span className="text-[var(--text-secondary)] block">Last Successful AI Call</span>
            <strong className="mt-1 block text-xs font-mono tabular-nums text-[var(--text-primary)]">
              {health?.lastSuccessfulRequestAt
                ? new Date(health.lastSuccessfulRequestAt).toLocaleTimeString()
                : 'None in current session'}
            </strong>
          </div>
        </div>
      </section>

      {/* Profile, Appearance & AI Preferences */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-5">
        <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
          Personalization & AI Behavior
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Display Name</span>
            <input
              type="text"
              value={settings.userName}
              onChange={(e) => onUpdateSettings({ userName: e.target.value })}
              placeholder="Researcher / User"
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Theme Mode</span>
            <select
              value={settings.theme}
              onChange={(e) =>
                onUpdateSettings({ theme: e.target.value as 'dark' | 'light' })
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="dark">Dark Mode (Obsidian & Red)</option>
              <option value="light">Light Mode (Alabaster & Red)</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">AI Model</span>
            <select
              value={settings.model}
              onChange={(e) => onUpdateSettings({ model: e.target.value as ModelId })}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="gemini-4-hydrogen">gemini-4-hydrogen (Balanced)</option>
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Low Bandwidth)</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Language Preference
            </span>
            <select
              value={settings.language}
              onChange={(e) =>
                onUpdateSettings({ language: e.target.value as LanguagePref })
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="auto">Auto (English & বাংলা)</option>
              <option value="en">English</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Default Explanation Depth
            </span>
            <select
              value={settings.knowledgeLevel}
              onChange={(e) =>
                onUpdateSettings({ knowledgeLevel: e.target.value as KnowledgeLevel })
              }
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="simple">Simple & Accessible</option>
              <option value="standard">Standard</option>
              <option value="technical">Technical</option>
              <option value="academic">Academic</option>
            </select>
          </label>

          <label className="space-y-1.5">
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Speech Playback Rate ({settings.voiceRate.toFixed(1)}x)
            </span>
            <input
              type="range"
              min="0.7"
              max="1.5"
              step="0.1"
              value={settings.voiceRate}
              onChange={(e) => onUpdateSettings({ voiceRate: Number(e.target.value) })}
              className="w-full accent-[#C90020]"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-4 pt-2 border-t border-[var(--border-subtle)] text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.researchInChatByDefault}
              onChange={(e) =>
                onUpdateSettings({ researchInChatByDefault: e.target.checked })
              }
              className="h-4 w-4 accent-[#C90020]"
            />
            <span>Enable Live Web Search in new chats by default</span>
          </label>
        </div>
      </section>

      {/* Developer Diagnostics (Collapsible) */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Activity className="h-4 w-4 text-[#FF303D]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Developer Diagnostics · AI Gateway & Circuit Breakers
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Live provider health, circuit breaker states, retry counts, and structured logs.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowDiagnostics((v) => !v)}
            aria-expanded={showDiagnostics}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium hover:border-[#C90020]"
          >
            <span>{showDiagnostics ? 'Hide' : 'Inspect'}</span>
            {showDiagnostics ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {showDiagnostics && (
          <div className="space-y-4 border-t border-[var(--border-subtle)] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[var(--text-secondary)]">
                Router:{' '}
                <strong className="text-[var(--text-primary)]">
                  {diagnostics?.config.routerEnabled ? 'Enabled' : 'Disabled'}
                </strong>{' '}
                · Timeout:{' '}
                <strong className="font-mono text-[var(--text-primary)]">
                  {diagnostics?.config.timeoutSeconds ?? 45}s
                </strong>{' '}
                · Max Retries:{' '}
                <strong className="font-mono text-[var(--text-primary)]">
                  {diagnostics?.config.retryMaxAttempts ?? 2}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => void loadDiagnostics()}
                disabled={diagLoading}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1 text-xs hover:border-[#C90020]"
              >
                <RefreshCw className={`h-3 w-3 ${diagLoading ? 'animate-spin' : ''}`} />
                <span>Reload</span>
              </button>
            </div>

            {/* Provider Health Table */}
            {diagnostics && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                      <th className="py-2 pr-3 font-medium">Provider</th>
                      <th className="py-2 pr-3 font-medium">Model</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">Circuit</th>
                      <th className="py-2 pr-3 font-medium">Latency</th>
                      <th className="py-2 pr-3 font-medium">Retries / Fail</th>
                      <th className="py-2 font-medium">Last Error</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-subtle)]">
                    {diagnostics.providers.map((p) => (
                      <tr key={p.key}>
                        <td className="py-2 pr-3 font-medium capitalize text-[var(--text-primary)]">
                          {p.provider}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[var(--text-secondary)]">
                          {p.model}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          <span
                            className={
                              p.availability === 'ONLINE'
                                ? 'text-emerald-400'
                                : p.availability === 'DEGRADED' || p.availability === 'RECOVERING'
                                  ? 'text-amber-400'
                                  : p.availability === 'OFFLINE'
                                    ? 'text-[#FF303D]'
                                    : 'text-[var(--text-secondary)]'
                            }
                          >
                            {p.availability}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono text-[var(--text-primary)]">
                          {p.circuitState}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[var(--text-secondary)]">
                          {p.avgLatencyMs > 0 ? `${p.avgLatencyMs}ms` : '—'}
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums text-[var(--text-secondary)]">
                          {p.retryCount} / {p.totalFailures}
                        </td>
                        <td className="py-2 font-mono text-[var(--text-secondary)]">
                          {p.lastErrorCategory || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Recent Structured Request Logs */}
            {diagnostics && diagnostics.recentLogs.length > 0 && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                <h4 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                  Recent Gateway Requests ({diagnostics.recentLogs.length})
                </h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] font-mono">
                    <thead>
                      <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                        <th className="py-1.5 pr-3">ID</th>
                        <th className="py-1.5 pr-3">Task</th>
                        <th className="py-1.5 pr-3">Target</th>
                        <th className="py-1.5 pr-3">Status</th>
                        <th className="py-1.5 pr-3">Duration</th>
                        <th className="py-1.5">Retries/Fallbacks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-subtle)]">
                      {diagnostics.recentLogs.slice(0, 10).map((log) => (
                        <tr key={log.requestId}>
                          <td className="py-1.5 pr-3 text-[var(--text-secondary)]">
                            {log.requestId}
                          </td>
                          <td className="py-1.5 pr-3">{log.taskCategory}</td>
                          <td className="py-1.5 pr-3">
                            {log.provider}:{log.model}
                          </td>
                          <td className="py-1.5 pr-3 uppercase">
                            <span
                              className={
                                log.status === 'success'
                                  ? 'text-emerald-400'
                                  : log.status === 'recovered'
                                    ? 'text-amber-400'
                                    : 'text-[#FF303D]'
                              }
                            >
                              {log.status}
                            </span>
                          </td>
                          <td className="py-1.5 pr-3 tabular-nums">{log.durationMs}ms</td>
                          <td className="py-1.5 tabular-nums">
                            {log.retryCount} / {log.fallbackAttempts}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Cross-Platform PWA Install */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Smartphone className="h-5 w-5 text-[#FF303D]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                Cross-Platform PWA Installation
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Install OPENNET on Android, iOS, Windows, macOS, or Linux for standalone launch and
                offline shell caching.
              </p>
            </div>
          </div>

          {pwaInstallState.isInstalled ? (
            <span className="text-xs font-medium text-emerald-400">Installed</span>
          ) : pwaInstallState.isInstallable ? (
            <button
              type="button"
              onClick={() => void pwaInstallState.install()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#C90020] px-4 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#FF303D]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Install OPENNET</span>
            </button>
          ) : pwaInstallState.isIOS ? (
            <span className="text-xs text-[var(--text-secondary)]">
              Safari: Tap Share then Add to Home Screen
            </span>
          ) : (
            <span className="text-xs text-[var(--text-secondary)]">
              Use browser menu to install
            </span>
          )}
        </div>
      </section>

      {/* Privacy & Data Management */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
            Privacy & Local Data Controls
          </h3>
          <p className="text-xs text-[var(--text-secondary)]">
            Conversations and research briefs are stored locally in your browser. API keys remain
            strictly on the server.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          {confirmClearChats ? (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearConversations();
                  setConfirmClearChats(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#C90020] px-4 py-2 text-xs font-medium text-[#F5F5F5]"
              >
                Confirm Delete All Chats
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearChats(false)}
                className="rounded-xl border border-[var(--border-subtle)] px-3 py-2 text-xs"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearChats(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2 text-xs font-medium text-[#FF303D] hover:border-[#C90020]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Chat History</span>
            </button>
          )}

          <button
            type="button"
            onClick={onClearResearch}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[#C90020]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear Research History</span>
          </button>
        </div>

        <div className="border-t border-[var(--border-subtle)] pt-3 text-xs text-[var(--text-secondary)]">
          OPENNET — Intelligence Without Boundaries. Created by Mohammad Saeed Wasim.
        </div>
      </section>
    </div>
  );
};
