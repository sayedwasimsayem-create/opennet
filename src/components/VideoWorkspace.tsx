import React, { useState } from 'react';
import { ExternalLink, FileText, Info, Search, Video } from 'lucide-react';
import type { LanguagePref, VideoSearchResponse } from '../types/opennet';
import { isSafeExternalUrl, sanitizeClientErrorText } from '../utils/opennetLogic';
import { MarkdownRenderer } from './MarkdownRenderer';

interface VideoWorkspaceProps {
  language?: LanguagePref;
  onSuccessfulAiCall: () => void;
}

export const VideoWorkspace: React.FC<VideoWorkspaceProps> = ({
  language = 'en',
  onSuccessfulAiCall,
}) => {
  const [mode, setMode] = useState<'discover' | 'transcript'>('discover');
  const [query, setQuery] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [transcript, setTranscript] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<VideoSearchResponse | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch('/api/video/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query.trim(),
          videoUrl: mode === 'transcript' ? videoUrl.trim() : undefined,
          transcript: mode === 'transcript' ? transcript.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Video request failed (${res.status})`);
      }
      setResult(data);
      onSuccessfulAiCall();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setError(sanitizeClientErrorText(rawMsg, language));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Video Intelligence
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Discover public educational/technical videos or extract structured concepts from
              transcripts you provide.
            </p>
          </div>

          <div className="inline-flex rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-1 self-start">
            <button
              type="button"
              onClick={() => setMode('discover')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'discover'
                  ? 'bg-[#C90020] text-[#F5F5F5]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Discover Videos
            </button>
            <button
              type="button"
              onClick={() => setMode('transcript')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                mode === 'transcript'
                  ? 'bg-[#C90020] text-[#F5F5F5]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              Analyze Transcript / URL
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'discover' ? (
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search public videos"
                  placeholder="e.g., MIT 6.S191 Introduction to Deep Learning lecture"
                  className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C90020] px-5 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-50 whitespace-nowrap"
              >
                <Video className="h-4 w-4" />
                <span>{isLoading ? 'Searching...' : 'Search Videos'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                aria-label="Video URL"
                placeholder="Optional video page URL (https://www.youtube.com/watch?v=...)"
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
              />
              <textarea
                rows={4}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                aria-label="Video transcript"
                placeholder="Paste video transcript or lecture captions here for concept extraction..."
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
              />
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Specific question about the video"
                  placeholder="Optional focus question (e.g., Extract top 5 technical concepts)"
                  className="flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C90020] px-5 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-50 whitespace-nowrap"
                >
                  <FileText className="h-4 w-4" />
                  <span>{isLoading ? 'Analyzing...' : 'Extract Concepts'}</span>
                </button>
              </div>
            </div>
          )}
        </form>

        {error && (
          <div className="rounded-lg border border-[#FF303D]/50 bg-[#C90020]/15 p-3 text-xs text-[#FF303D]">
            {error}
          </div>
        )}
      </section>

      {result && (
        <div className="space-y-5">
          <div className="flex items-start gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-3.5 text-xs text-[var(--text-secondary)]">
            <Info className="h-4 w-4 shrink-0 text-[#FF303D] mt-0.5" />
            <span>{result.disclosure}</span>
          </div>

          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
              Video Intelligence Summary
            </h3>
            <MarkdownRenderer content={result.analysis} />
          </div>

          {result.videos.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {result.videos.map((v) =>
                isSafeExternalUrl(v.url) ? (
                  <a
                    key={v.url}
                    href={v.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 hover:border-[#C90020] transition-colors space-y-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                        <span className="font-mono">{v.channel}</span>
                        <ExternalLink className="h-3.5 w-3.5 text-[#FF303D]" />
                      </div>
                      <h4 className="font-display text-sm font-semibold text-[var(--text-primary)] line-clamp-2">
                        {v.title}
                      </h4>
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {v.summary}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-[#FF303D] truncate">{v.url}</span>
                  </a>
                ) : null
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
