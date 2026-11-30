import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Lock,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import type { CyberAsset, LanguagePref } from '../types/opennet';
import { parseDefensiveLogs, sanitizeClientErrorText } from '../utils/opennetLogic';
import { MarkdownRenderer } from './MarkdownRenderer';
import { NetworkGlobeCanvas } from './NetworkGlobeCanvas';

interface CyberDefenseWorkspaceProps {
  language?: LanguagePref;
  onSuccessfulAiCall: () => void;
}

const SIMULATED_ASSETS: CyberAsset[] = [
  {
    id: 'a1',
    hostname: 'gw-edge-01 (Simulated)',
    ip: '198.51.100.10',
    role: 'Ingress Reverse Proxy',
    status: 'protected',
    firewallProfile: 'TLS 1.3 Strict · 443/TCP Only',
    lastAudit: 'Sample Baseline',
  },
  {
    id: 'a2',
    hostname: 'auth-core-02 (Simulated)',
    ip: '198.51.100.24',
    role: 'Identity & Session Service',
    status: 'attention',
    firewallProfile: 'Rate-Limit 60 req/min · SSH Key Only',
    lastAudit: 'Sample Baseline',
  },
  {
    id: 'a3',
    hostname: 'telemetry-db-01 (Simulated)',
    ip: '192.0.2.15',
    role: 'Internal Audit Store',
    status: 'protected',
    firewallProfile: 'VPC Internal Only · No Public Ingress',
    lastAudit: 'Sample Baseline',
  },
];

const SAMPLE_SIMULATED_LOGS = `2026-11-30T01:41:12Z gw-edge-01 nginx: 403 Forbidden - WAF blocked SQL injection probe from 203.0.113.88 port 443
2026-11-30T01:42:05Z auth-core-02 sshd[4821]: Failed password for invalid user admin from 203.0.113.45 port 22 ssh2
2026-11-30T01:42:19Z auth-core-02 sshd[4821]: Failed password for invalid user root from 203.0.113.45 port 22 ssh2
2026-11-30T01:43:10Z gw-edge-01 waf: CRITICAL repeated credential stuffing pattern detected from 198.51.100.77 port 443
2026-11-30T01:44:02Z gw-edge-01 nginx: rate limit warning 429 triggered for 203.0.113.45
2026-11-30T01:45:00Z telemetry-db-01 systemd: Automated backup integrity verification passed`;

export const CyberDefenseWorkspace: React.FC<CyberDefenseWorkspaceProps> = ({
  language = 'en',
  onSuccessfulAiCall,
}) => {
  const [authorized, setAuthorized] = useState(false);
  const [rawLogs, setRawLogs] = useState('');
  const [usingSampleData, setUsingSampleData] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsed = useMemo(
    () => parseDefensiveLogs(rawLogs, { isSimulated: usingSampleData }),
    [rawLogs, usingSampleData]
  );

  const handleLoadSample = () => {
    setUsingSampleData(true);
    setRawLogs(SAMPLE_SIMULATED_LOGS);
    setAiAnalysis(null);
    setError(null);
  };

  const handleAiAnalyze = async () => {
    if (!authorized) {
      setError('Confirm authorized environment access before running AI log triage.');
      return;
    }
    if (!rawLogs.trim()) {
      setError('Paste authorized system logs or load the simulated training sample first.');
      return;
    }
    setError(null);
    setIsAnalyzing(true);
    try {
      const res = await fetch('/api/cyber/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ logs: rawLogs, authorized: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Defensive analysis failed (${res.status})`);
      }
      setAiAnalysis(data.analysis);
      onSuccessfulAiCall();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setError(sanitizeClientErrorText(rawMsg, language));
    } finally {
      setIsAnalyzing(false);
    }
  };

  const exportAuditReport = () => {
    const lines = [
      '# OPENNET Cyber Defense Audit Report',
      `Generated: ${new Date().toISOString()}`,
      `Data Source: ${usingSampleData ? 'SIMULATED TRAINING LOGS' : 'User-Submitted Authorized Logs'}`,
      `Total Events Parsed: ${parsed.summary.total}`,
      `Critical: ${parsed.summary.critical} | High: ${parsed.summary.high} | Medium: ${parsed.summary.medium} | Low: ${parsed.summary.low}`,
      `Unique Source IPs: ${parsed.summary.uniqueIps.join(', ') || 'None'}`,
      '',
      '## AI Defensive Assessment',
      aiAnalysis || 'Local deterministic triage only (AI assessment not run).',
    ].join('\n');

    const blob = new Blob([lines], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'opennet-defense-audit.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      {/* Authorization Gate Banner */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-[#FF303D]" />
              <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
                Defensive Network Intelligence
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)]">
              Strictly defensive detection, log triage, firewall hardening, and audit reporting for
              authorized systems. Simulated topology and sample logs are always labeled.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setAuthorized((v) => !v)}
            aria-pressed={authorized}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-medium transition-colors whitespace-nowrap ${
              authorized
                ? 'bg-emerald-600/20 border border-emerald-500/50 text-emerald-400'
                : 'bg-[#C90020] text-[#F5F5F5] hover:bg-[#FF303D]'
            }`}
          >
            {authorized ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Authorized Session Confirmed</span>
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                <span>Confirm Authorized Use</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Topology + Simulated Asset Inventory */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6">
          <NetworkGlobeCanvas
            height={270}
            alertActive={parsed.summary.critical > 0 || parsed.summary.high > 0}
            caption="Simulated Defensive Topology · Reference Baseline Only"
          />
        </div>

        <div className="lg:col-span-6 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Reference Asset & Firewall Posture
            </h3>
            <span className="text-[11px] font-mono text-amber-400">Simulated Reference</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2 pr-3 font-medium">Asset</th>
                  <th className="py-2 pr-3 font-medium">IP</th>
                  <th className="py-2 pr-3 font-medium">Firewall Rule</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {SIMULATED_ASSETS.map((asset) => (
                  <tr key={asset.id}>
                    <td className="py-2.5 pr-3 font-medium text-[var(--text-primary)]">
                      {asset.hostname}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-[var(--text-secondary)] tabular-nums">
                      {asset.ip}
                    </td>
                    <td className="py-2.5 pr-3 text-[var(--text-secondary)]">
                      {asset.firewallProfile}
                    </td>
                    <td className="py-2.5">
                      <span
                        className={`font-medium capitalize ${
                          asset.status === 'protected' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {asset.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Defensive Log Triage Console */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Security Event Log Analyzer
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Paste syslog, SSH auth, NGINX, or WAF logs below—or load simulated training data.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleLoadSample}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C90020]"
            >
              Load Simulated Sample Logs
            </button>
            <button
              type="button"
              onClick={exportAuditReport}
              disabled={parsed.summary.total === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[#C90020] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Audit (.md)</span>
            </button>
          </div>
        </div>

        <textarea
          rows={5}
          value={rawLogs}
          onChange={(e) => {
            setRawLogs(e.target.value);
            setUsingSampleData(false);
          }}
          disabled={!authorized}
          aria-label="Security logs input"
          placeholder={
            authorized
              ? 'Paste authorized firewall, SSH, or web server logs here...'
              : 'Confirm Authorized Use above to unlock log input and analysis.'
          }
          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] disabled:opacity-50 focus:border-[#C90020] focus:outline-none"
        />

        {usingSampleData && rawLogs && (
          <div className="flex items-center gap-2 text-xs text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            <span>
              Simulated Training Data Active — Events below are synthetic examples, not live host
              telemetry.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Deterministic Severity Summary */}
          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span>
              Total: <strong className="text-[var(--text-primary)]">{parsed.summary.total}</strong>
            </span>
            <span className="text-[#FF303D]">
              Critical: <strong>{parsed.summary.critical}</strong>
            </span>
            <span className="text-amber-400">
              High: <strong>{parsed.summary.high}</strong>
            </span>
            <span className="text-[var(--text-secondary)]">
              Medium: <strong>{parsed.summary.medium}</strong>
            </span>
            <span className="text-emerald-400">
              Low: <strong>{parsed.summary.low}</strong>
            </span>
          </div>

          <button
            type="button"
            onClick={handleAiAnalyze}
            disabled={!authorized || isAnalyzing || !rawLogs.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#C90020] px-4 py-2 text-xs font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-40 transition-colors"
          >
            <ShieldAlert className="h-4 w-4" />
            <span>{isAnalyzing ? 'Analyzing Logs...' : 'Run AI Defensive Triage'}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-lg border border-[#FF303D]/50 bg-[#C90020]/15 p-3 text-xs text-[#FF303D]">
            {error}
          </div>
        )}

        {/* Parsed Event Timeline Table */}
        {parsed.events.length > 0 && (
          <div className="overflow-x-auto border-t border-[var(--border-subtle)] pt-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[var(--text-secondary)]">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Severity</th>
                  <th className="py-2 pr-3 font-medium">Source IP</th>
                  <th className="py-2 pr-3 font-medium">Port</th>
                  <th className="py-2 pr-3 font-medium">Classification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]">
                {parsed.events.map((evt) => (
                  <tr key={evt.id}>
                    <td className="py-2 pr-3 font-mono text-[var(--text-secondary)] tabular-nums whitespace-nowrap">
                      {evt.timestamp}
                    </td>
                    <td className="py-2 pr-3 font-mono uppercase">
                      <span
                        className={
                          evt.severity === 'critical'
                            ? 'text-[#FF303D] font-semibold'
                            : evt.severity === 'high'
                              ? 'text-amber-400 font-semibold'
                              : 'text-[var(--text-secondary)]'
                        }
                      >
                        {evt.severity}
                      </span>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[var(--text-primary)] tabular-nums">
                      {evt.sourceIp}
                    </td>
                    <td className="py-2 pr-3 font-mono text-[var(--text-secondary)] tabular-nums">
                      {evt.destinationPort ?? '—'}
                    </td>
                    <td className="py-2 pr-3 text-[var(--text-primary)]">
                      {evt.eventType}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {aiAnalysis && (
          <div className="border-t border-[var(--border-subtle)] pt-4 space-y-2">
            <h4 className="font-display text-sm font-semibold text-[#FF303D]">
              AI Defensive Assessment & Hardening Recommendations
            </h4>
            <MarkdownRenderer content={aiAnalysis} />
          </div>
        )}
      </section>
    </div>
  );
};
