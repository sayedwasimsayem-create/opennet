import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSearch,
  Globe,
  Link2,
  Printer,
} from 'lucide-react';
import type { OpennetSettings, ResearchMode, ResearchReport } from '../types/opennet';
import {
  formatResearchReportMarkdown,
  isSafeExternalUrl,
  sanitizeClientErrorText,
} from '../utils/opennetLogic';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ResearchWorkspaceProps {
  settings: OpennetSettings;
  history: ResearchReport[];
  onSaveReport: (report: ResearchReport) => void;
  pendingQuery: string | null;
  onConsumePendingQuery: () => void;
  onSuccessfulAiCall: () => void;
}

const RESEARCH_MODES: Array<{ id: ResearchMode; label: string; desc: string }> = [
  { id: 'quick', label: 'Quick Research', desc: 'Fast factual briefing with sources' },
  { id: 'deep', label: 'Deep Research', desc: 'Multi-angle source comparison' },
  { id: 'academic', label: 'Academic', desc: 'Empirical rigor & methodology caveats' },
  { id: 'technical', label: 'Technical', desc: 'Architecture, specs & benchmarks' },
  { id: 'comparative', label: 'Comparative', desc: 'Structured pros, cons & trade-offs' },
  { id: 'literature', label: 'Literature Review', desc: 'Synthesis of consensus & gaps' },
  { id: 'verification', label: 'Fact Check', desc: 'Claim-by-claim verification' },
];

export const ResearchWorkspace: React.FC<ResearchWorkspaceProps> = ({
  settings,
  history,
  onSaveReport,
  pendingQuery,
  onConsumePendingQuery,
  onSuccessfulAiCall,
}) => {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<ResearchMode>('deep');
  const [urlsInput, setUrlsInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<ResearchReport | null>(
    history[0] ?? null
  );

  useEffect(() => {
    if (pendingQuery && pendingQuery.trim()) {
      const q = pendingQuery.trim();
      setQuery(q);
      onConsumePendingQuery();
      void runResearch(q, mode, urlsInput);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuery]);

  const runResearch = async (
    qOverride?: string,
    modeOverride?: ResearchMode,
    urlOverride?: string
  ) => {
    const q = (qOverride ?? query).trim();
    if (!q) {
      setError('Please enter a research question.');
      return;
    }

    setError(null);
    setIsLoading(true);

    const parsedUrls = (urlOverride ?? urlsInput)
      .split(/[\n,\s]+/)
      .map((u) => u.trim())
      .filter((u) => isSafeExternalUrl(u))
      .slice(0, 5);

    try {
      const res = await fetch('/api/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          mode: modeOverride ?? mode,
          language: settings.language === 'bn' ? 'bn' : 'en',
          urls: parsedUrls,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Research request failed (${res.status})`);
      }
      setActiveReport(data);
      onSaveReport(data);
      onSuccessfulAiCall();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setError(sanitizeClientErrorText(rawMsg, settings.language));
    } finally {
      setIsLoading(false);
    }
  };

  const downloadFile = (content: string, filename: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExport = (format: 'md' | 'txt' | 'doc') => {
    if (!activeReport) return;
    const slug = activeReport.query
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'opennet-report';

    const md = formatResearchReportMarkdown(activeReport);
    if (format === 'md') {
      downloadFile(md, `${slug}.md`, 'text/markdown;charset=utf-8');
    } else if (format === 'txt') {
      downloadFile(md.replace(/[#*`]/g, ''), `${slug}.txt`, 'text/plain;charset=utf-8');
    } else {
      const htmlDoc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${activeReport.query}</title></head><body><pre style="font-family:sans-serif;white-space:pre-wrap;">${md.replace(/</g, '&lt;')}</pre></body></html>`;
      downloadFile(htmlDoc, `${slug}.doc`, 'application/msword');
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      {/* Research Query & Mode Selector */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Live Web Research Workspace
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Separates verified findings, source contradictions, and remaining uncertainties.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
            <Globe className="h-3.5 w-3.5 text-[#FF303D]" />
            <span>Google Search Grounding</span>
          </span>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Research modes">
          {RESEARCH_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              onClick={() => setMode(m.id)}
              title={m.desc}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === m.id
                  ? 'bg-[#C90020] text-[#F5F5F5]'
                  : 'border border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runResearch();
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="research-query-input" className="sr-only">
              Research Question
            </label>
            <textarea
              id="research-query-input"
              rows={2}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Enter a research question, hypothesis, or claim to verify..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={urlsInput}
                onChange={(e) => setUrlsInput(e.target.value)}
                placeholder="Optional reference URLs (comma-separated, https://...)"
                aria-label="Optional reference URLs"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C90020] px-5 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <FileSearch className="h-4 w-4" />
              <span>{isLoading ? 'Researching...' : 'Run Research'}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#FF303D]/50 bg-[#C90020]/15 p-3 text-xs text-[#FF303D]">
            <span>{error}</span>
            {query.trim() && (
              <button
                type="button"
                onClick={() => void runResearch()}
                disabled={isLoading}
                className="rounded-md border border-[#FF303D]/60 bg-[#C90020] px-2.5 py-1 text-[11px] font-medium text-[#F5F5F5] hover:bg-[#FF303D] transition-colors"
              >
                Retry Research
              </button>
            )}
          </div>
        )}
      </section>

      {/* Loading Progress */}
      {isLoading && (
        <section className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            Conducting live research synthesis...
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs text-[var(--text-secondary)]">
            <div className="rounded-lg border border-[#C90020]/40 bg-[#C90020]/10 p-2.5 text-[var(--text-primary)]">
              1. Analyzing query
            </div>
            <div className="rounded-lg border border-[#C90020]/40 bg-[#C90020]/10 p-2.5 text-[var(--text-primary)]">
              2. Querying web search
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5">
              3. Comparing sources
            </div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-2.5">
              4. Auditing confidence
            </div>
          </div>
        </section>
      )}

      {/* Active Report */}
      {!isLoading && activeReport && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Report Column */}
          <div className="lg:col-span-8 space-y-5">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-subtle)] pb-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="capitalize">{activeReport.mode} Research</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Confidence:{' '}
                      <strong className="uppercase text-[var(--text-primary)]">
                        {activeReport.confidence}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeReport.sources.length} sources
                    </span>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-semibold text-[var(--text-primary)]">
                    {activeReport.query}
                  </h3>
                </div>

                {/* Export Controls */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleExport('md')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs hover:border-[#C90020]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>MD</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('doc')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs hover:border-[#C90020]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>DOCX</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport('txt')}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs hover:border-[#C90020]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>TXT</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs hover:border-[#C90020]"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>PDF</span>
                  </button>
                </div>
              </div>

              {activeReport.notice && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{activeReport.notice}</span>
                </div>
              )}

              {/* Evidence & Uncertainty Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Verified Information</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)] list-disc pl-4">
                    {activeReport.verifiedFindings.length > 0 ? (
                      activeReport.verifiedFindings.map((item, i) => <li key={i}>{item}</li>)
                    ) : (
                      <li className="text-[var(--text-secondary)]">None isolated.</li>
                    )}
                  </ul>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-4 space-y-2">
                  <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-400">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Uncertainties & Disagreements</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs text-[var(--text-primary)] list-disc pl-4">
                    {[...activeReport.contradictions, ...activeReport.uncertainties].length > 0 ? (
                      [...activeReport.contradictions, ...activeReport.uncertainties].map(
                        (item, i) => <li key={i}>{item}</li>
                      )
                    ) : (
                      <li className="text-[var(--text-secondary)]">
                        No major source conflicts identified.
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {/* Synthesis Report */}
              <div className="space-y-2">
                <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Final Synthesis Report
                </h4>
                <MarkdownRenderer content={activeReport.finalReport} />
              </div>
            </div>
          </div>

          {/* Right Panel: Plan, Sources & History */}
          <div className="lg:col-span-4 space-y-5">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 space-y-3">
              <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Sources Discovered ({activeReport.sources.length})
              </h4>
              {activeReport.sources.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No external web URLs were returned for this query.
                </p>
              ) : (
                <div className="space-y-2">
                  {activeReport.sources.map((src) =>
                    isSafeExternalUrl(src.url) ? (
                      <a
                        key={src.url}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 hover:border-[#C90020] transition-colors"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-medium text-[var(--text-primary)] line-clamp-2">
                            {src.title}
                          </span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#FF303D]" />
                        </div>
                        <span className="mt-1 block text-[11px] font-mono text-[var(--text-secondary)] truncate">
                          {src.domain}
                        </span>
                      </a>
                    ) : null
                  )}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 space-y-2">
              <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                Research Plan & Confidence
              </h4>
              <p className="text-xs text-[var(--text-secondary)]">
                {activeReport.confidenceReason}
              </p>
              <ol className="space-y-1 text-xs text-[var(--text-primary)] list-decimal pl-4 pt-1">
                {activeReport.plan.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>

            {history.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 space-y-2">
                <h4 className="font-display text-sm font-semibold text-[var(--text-primary)]">
                  Saved Reports
                </h4>
                <div className="space-y-1.5">
                  {history.slice(0, 6).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveReport(item)}
                      className={`w-full rounded-lg border px-3 py-2 text-left text-xs transition-colors ${
                        activeReport.id === item.id
                          ? 'border-[#C90020] bg-[#C90020]/10 text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <span className="line-clamp-1 font-medium">{item.query}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {!isLoading && !activeReport && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-8 text-center text-sm text-[var(--text-secondary)]">
          Enter a research question above to run live web-grounded research with source verification
          and exportable reports.
        </div>
      )}
    </div>
  );
};
