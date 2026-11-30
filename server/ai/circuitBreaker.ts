import type {
  CircuitState,
  FailureCategory,
  ProviderAvailabilityStatus,
  ProviderHealthMetrics,
  ProviderId,
} from './types';

interface InternalRecord {
  key: string;
  provider: ProviderId;
  model: string;
  configured: boolean;
  circuitState: CircuitState;
  consecutiveFailures: number;
  totalRequests: number;
  totalFailures: number;
  retryCount: number;
  totalLatencyMs: number;
  successCount: number;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastErrorCategory: FailureCategory | null;
  openedAtMs: number | null;
  halfOpenInFlight: boolean;
}

export class CircuitBreakerRegistry {
  private readonly records = new Map<string, InternalRecord>();
  private readonly failureThreshold: number;
  private readonly cooldownMs: number;
  private readonly enabled: boolean;

  constructor(options?: {
    enabled?: boolean;
    failureThreshold?: number;
    cooldownMs?: number;
  }) {
    this.enabled = options?.enabled ?? true;
    this.failureThreshold = options?.failureThreshold ?? 2;
    this.cooldownMs = options?.cooldownMs ?? 30_000;
  }

  private getOrCreate(
    provider: ProviderId,
    model: string,
    configured: boolean
  ): InternalRecord {
    const key = `${provider}:${model}`;
    const existing = this.records.get(key);
    if (existing) {
      existing.configured = configured;
      return existing;
    }
    const created: InternalRecord = {
      key,
      provider,
      model,
      configured,
      circuitState: 'CLOSED',
      consecutiveFailures: 0,
      totalRequests: 0,
      totalFailures: 0,
      retryCount: 0,
      totalLatencyMs: 0,
      successCount: 0,
      lastLatencyMs: null,
      lastSuccessAt: null,
      lastFailureAt: null,
      lastErrorCategory: null,
      openedAtMs: null,
      halfOpenInFlight: false,
    };
    this.records.set(key, created);
    return created;
  }

  public registerTarget(provider: ProviderId, model: string, configured: boolean): void {
    this.getOrCreate(provider, model, configured);
  }

  public canAttempt(
    provider: ProviderId,
    model: string,
    configured: boolean,
    nowMs = Date.now()
  ): boolean {
    const rec = this.getOrCreate(provider, model, configured);
    if (!configured) return false;
    if (!this.enabled) return true;

    if (rec.circuitState === 'CLOSED') {
      return true;
    }

    if (rec.circuitState === 'OPEN') {
      if (rec.openedAtMs !== null && nowMs - rec.openedAtMs >= this.cooldownMs) {
        rec.circuitState = 'HALF-OPEN';
        rec.halfOpenInFlight = true;
        return true;
      }
      return false;
    }

    // HALF-OPEN: allow a single probe at a time
    if (!rec.halfOpenInFlight) {
      rec.halfOpenInFlight = true;
      return true;
    }
    return false;
  }

  public recordRetry(provider: ProviderId, model: string, configured: boolean): void {
    const rec = this.getOrCreate(provider, model, configured);
    rec.retryCount += 1;
  }

  public recordSuccess(
    provider: ProviderId,
    model: string,
    configured: boolean,
    latencyMs: number,
    nowMs = Date.now()
  ): void {
    const rec = this.getOrCreate(provider, model, configured);
    rec.totalRequests += 1;
    rec.successCount += 1;
    rec.consecutiveFailures = 0;
    rec.circuitState = 'CLOSED';
    rec.openedAtMs = null;
    rec.halfOpenInFlight = false;
    rec.lastLatencyMs = latencyMs;
    rec.totalLatencyMs += latencyMs;
    rec.lastSuccessAt = new Date(nowMs).toISOString();
  }

  public recordFailure(
    provider: ProviderId,
    model: string,
    configured: boolean,
    category: FailureCategory,
    latencyMs: number,
    nowMs = Date.now()
  ): void {
    const rec = this.getOrCreate(provider, model, configured);
    rec.totalRequests += 1;
    rec.totalFailures += 1;
    rec.lastLatencyMs = latencyMs;
    rec.lastFailureAt = new Date(nowMs).toISOString();
    rec.lastErrorCategory = category;
    rec.halfOpenInFlight = false;

    if (!this.enabled || category === 'bad_request' || category === 'aborted') {
      return;
    }

    // Auth errors or repeated transient failures open the circuit
    rec.consecutiveFailures += 1;
    if (
      rec.circuitState === 'HALF-OPEN' ||
      rec.consecutiveFailures >= this.failureThreshold ||
      category === 'auth_error'
    ) {
      rec.circuitState = 'OPEN';
      rec.openedAtMs = nowMs;
    }
  }

  public getSnapshot(nowMs = Date.now()): ProviderHealthMetrics[] {
    return Array.from(this.records.values()).map((rec) => {
      // Refresh OPEN -> HALF-OPEN visual state if cooldown elapsed
      if (
        rec.circuitState === 'OPEN' &&
        rec.openedAtMs !== null &&
        nowMs - rec.openedAtMs >= this.cooldownMs
      ) {
        rec.circuitState = 'HALF-OPEN';
      }

      let availability: ProviderAvailabilityStatus = 'NOT CONFIGURED';
      if (rec.configured) {
        if (rec.circuitState === 'OPEN') {
          availability = 'OFFLINE';
        } else if (rec.circuitState === 'HALF-OPEN') {
          availability = 'RECOVERING';
        } else if (rec.consecutiveFailures > 0) {
          availability = 'DEGRADED';
        } else {
          availability = 'ONLINE';
        }
      }

      const avgLatencyMs =
        rec.successCount > 0 ? Math.round(rec.totalLatencyMs / rec.successCount) : 0;

      const cooldownEndsAt =
        rec.circuitState === 'OPEN' && rec.openedAtMs !== null
          ? new Date(rec.openedAtMs + this.cooldownMs).toISOString()
          : null;

      return {
        key: rec.key,
        provider: rec.provider,
        model: rec.model,
        configured: rec.configured,
        availability,
        circuitState: rec.circuitState,
        consecutiveFailures: rec.consecutiveFailures,
        totalRequests: rec.totalRequests,
        totalFailures: rec.totalFailures,
        retryCount: rec.retryCount,
        avgLatencyMs,
        lastLatencyMs: rec.lastLatencyMs,
        lastSuccessAt: rec.lastSuccessAt,
        lastFailureAt: rec.lastFailureAt,
        lastErrorCategory: rec.lastErrorCategory,
        cooldownEndsAt,
      };
    });
  }
}
