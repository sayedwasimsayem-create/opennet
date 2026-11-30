import type { GatewayConfig, ProviderId } from './types';

function parseBool(val: string | undefined, fallback: boolean): boolean {
  if (val === undefined || val === '') return fallback;
  return val.toLowerCase() === 'true' || val === '1';
}

function parseIntBounded(
  val: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(num)));
}

const VALID_PROVIDERS = new Set<ProviderId>(['gemini', 'openai', 'openrouter', 'anthropic']);

export function loadGatewayConfig(): GatewayConfig {
  const rawPrimary = (process.env.AI_PRIMARY_PROVIDER || 'gemini').trim().toLowerCase();
  const primaryProvider: ProviderId = VALID_PROVIDERS.has(rawPrimary as ProviderId)
    ? (rawPrimary as ProviderId)
    : 'gemini';

  const rawFallbackList = (process.env.AI_FALLBACK_PROVIDERS || 'gemini,openai,openrouter,anthropic')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s): s is ProviderId => VALID_PROVIDERS.has(s as ProviderId));

  const timeoutSec = parseIntBounded(process.env.AI_TIMEOUT_SECONDS, 45, 5, 180);

  return {
    routerEnabled: parseBool(process.env.AI_ROUTER_ENABLED, true),
    primaryProvider,
    primaryModel: (process.env.AI_PRIMARY_MODEL || 'gemini-4-hydrogen').trim(),
    fallbackEnabled: parseBool(process.env.AI_FALLBACK_ENABLED, true),
    retryMaxAttempts: parseIntBounded(process.env.AI_RETRY_MAX_ATTEMPTS, 2, 0, 4),
    baseRetryDelayMs: 650,
    timeoutMs: timeoutSec * 1000,
    circuitBreakerEnabled: parseBool(process.env.AI_CIRCUIT_BREAKER_ENABLED, true),
    circuitFailureThreshold: 2,
    circuitCooldownMs: 30_000,
    researchEnabled: parseBool(process.env.AI_RESEARCH_ENABLED, true),
    streamingEnabled: parseBool(process.env.AI_STREAMING_ENABLED, true),
    fallbackProviders: rawFallbackList.length > 0 ? rawFallbackList : ['gemini'],
    maxConcurrentRequests: 12,
    maxContextChars: 48_000,
  };
}
