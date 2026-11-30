import React, { useState } from 'react';
import { Compass, ExternalLink, MapPin, Navigation, Ruler, Search, X } from 'lucide-react';
import type { LanguagePref, MapSearchResponse } from '../types/opennet';
import {
  haversineDistanceKm,
  isSafeExternalUrl,
  sanitizeClientErrorText,
} from '../utils/opennetLogic';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MapsWorkspaceProps {
  language?: LanguagePref;
  onSuccessfulAiCall: () => void;
}

export const MapsWorkspace: React.FC<MapsWorkspaceProps> = ({
  language = 'en',
  onSuccessfulAiCall,
}) => {
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string>('Location permission not granted');
  const [isSearching, setIsSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MapSearchResponse | null>(null);

  // Haversine calculator state
  const [latA, setLatA] = useState('23.8103');
  const [lonA, setLonA] = useState('90.4125');
  const [latB, setLatB] = useState('22.3569');
  const [lonB, setLonB] = useState('91.7832');

  const parsedDist = (() => {
    const a1 = Number(latA);
    const o1 = Number(lonA);
    const a2 = Number(latB);
    const o2 = Number(lonB);
    if ([a1, o1, a2, o2].every(Number.isFinite)) {
      return haversineDistanceKm(a1, o1, a2, o2);
    }
    return null;
  })();

  const requestLocationPermission = () => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('Geolocation is not supported in this browser.');
      return;
    }
    setGeoStatus('Requesting permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = {
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        };
        setCoords(next);
        setLatA(String(next.latitude));
        setLonA(String(next.longitude));
        setGeoStatus(`Granted (${next.latitude}, ${next.longitude})`);
      },
      (err) => {
        setGeoStatus(`Permission declined or unavailable (${err.message})`);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      setError('Enter a place, neighborhood, route, or location query.');
      return;
    }
    setError(null);
    setIsSearching(true);
    try {
      const res = await fetch('/api/maps/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: query.trim(),
          latitude: coords?.latitude,
          longitude: coords?.longitude,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Maps search failed (${res.status})`);
      }
      setResult(data);
      onSuccessfulAiCall();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setError(sanitizeClientErrorText(rawMsg, language));
    } finally {
      setIsSearching(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 pb-24 lg:pb-10">
      {/* Permission & Search Header */}
      <section className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold text-[var(--text-primary)]">
              Map & Location Intelligence
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Powered by Google Maps grounding. Device coordinates are never accessed without your
              explicit permission.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={requestLocationPermission}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[#C90020]"
            >
              <Navigation className="h-3.5 w-3.5 text-[#FF303D]" />
              <span>{coords ? 'Refresh Location' : 'Allow Location Access'}</span>
            </button>
            {coords && (
              <button
                type="button"
                onClick={() => {
                  setCoords(null);
                  setGeoStatus('Location cleared');
                }}
                aria-label="Clear granted coordinates"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-2 text-xs text-[var(--text-secondary)] hover:text-[#FF303D]"
              >
                <X className="h-3.5 w-3.5" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <p className="text-xs font-mono text-[var(--text-secondary)]">
          Location Status: <span className="text-[var(--text-primary)]">{geoStatus}</span>
        </p>

        <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-secondary)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search places, landmarks, or directions"
              placeholder="e.g., Major science libraries in Dhaka, or distance from Tokyo Station to Haneda Airport..."
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] py-2.5 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[#C90020] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={isSearching}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#C90020] px-5 py-2.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-50 whitespace-nowrap"
          >
            <Compass className="h-4 w-4" />
            <span>{isSearching ? 'Searching...' : 'Search Places'}</span>
          </button>
        </form>

        {error && (
          <div className="rounded-lg border border-[#FF303D]/50 bg-[#C90020]/15 p-3 text-xs text-[#FF303D]">
            {error}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Results Panel */}
        <div className="lg:col-span-7 space-y-4">
          {result ? (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
                <h3 className="font-display text-base font-semibold text-[var(--text-primary)]">
                  Location Brief: {result.query}
                </h3>
                <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums">
                  {result.places.length} Maps links
                </span>
              </div>

              <MarkdownRenderer content={result.summary} />

              {result.places.length > 0 && (
                <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                  <h4 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                    Verified Google Maps References
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {result.places.map((place) =>
                      isSafeExternalUrl(place.url) ? (
                        <a
                          key={place.url}
                          href={place.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex flex-col justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 hover:border-[#C90020] transition-colors"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                              <MapPin className="h-3.5 w-3.5 text-[#FF303D] shrink-0" />
                              <span className="line-clamp-1">{place.title}</span>
                            </span>
                            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#FF303D]" />
                          </div>
                          {place.snippet && (
                            <p className="mt-1.5 text-[11px] text-[var(--text-secondary)] line-clamp-2">
                              {place.snippet}
                            </p>
                          )}
                        </a>
                      ) : null
                    )}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-8 text-center text-sm text-[var(--text-secondary)]">
              Search for any city, university, transit hub, or service to retrieve Google Maps
              grounding details and direct map links.
            </div>
          )}
        </div>

        {/* Interactive Great-Circle Distance Calculator & Vector Plot */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-base font-semibold text-[var(--text-primary)]">
                <Ruler className="h-4 w-4 text-[#FF303D]" />
                <span>Distance Calculator</span>
              </h3>
              <span className="text-xs font-mono text-[#FF303D] tabular-nums">
                {parsedDist !== null ? `${parsedDist} km` : 'Invalid'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Origin Latitude</span>
                <input
                  type="number"
                  step="any"
                  value={latA}
                  onChange={(e) => setLatA(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 font-mono text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Origin Longitude</span>
                <input
                  type="number"
                  step="any"
                  value={lonA}
                  onChange={(e) => setLonA(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 font-mono text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Target Latitude</span>
                <input
                  type="number"
                  step="any"
                  value={latB}
                  onChange={(e) => setLatB(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 font-mono text-[var(--text-primary)]"
                />
              </label>
              <label className="space-y-1">
                <span className="text-[var(--text-secondary)]">Target Longitude</span>
                <input
                  type="number"
                  step="any"
                  value={lonB}
                  onChange={(e) => setLonB(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 font-mono text-[var(--text-primary)]"
                />
              </label>
            </div>

            {/* Clean SVG Spatial Radar Vector */}
            <div className="rounded-lg border border-[#292929] bg-[#050505] p-3">
              <svg viewBox="0 0 320 140" className="w-full h-36" role="img" aria-label="Great-circle vector diagram">
                <circle cx="160" cy="70" r="56" stroke="#292929" strokeWidth="1" fill="none" />
                <circle cx="160" cy="70" r="32" stroke="#292929" strokeWidth="1" strokeDasharray="3 3" fill="none" />
                <line x1="40" y1="70" x2="280" y2="70" stroke="#1f1f1f" strokeWidth="1" />
                <line x1="160" y1="10" x2="160" y2="130" stroke="#1f1f1f" strokeWidth="1" />
                <path
                  d="M 88 92 Q 160 22 232 54"
                  stroke="#C90020"
                  strokeWidth="2"
                  fill="none"
                />
                <circle cx="88" cy="92" r="4.5" fill="#F5F5F5" />
                <circle cx="232" cy="54" r="4.5" fill="#FF303D" />
                <text x="64" y="112" fill="#999999" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  Origin ({latA}, {lonA})
                </text>
                <text x="172" y="42" fill="#F5F5F5" fontSize="10" fontFamily="JetBrains Mono, monospace">
                  Target ({latB}, {lonB})
                </text>
              </svg>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
