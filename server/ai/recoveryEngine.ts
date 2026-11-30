import crypto from 'node:crypto';
import { CircuitBreakerRegistry } from './circuitBreaker';
import {
  classifyError,
  classifyUserRequest,
  getRecoveryStatusCopy,
  sanitizeErrorForUser,
  selectCandidateTargets,
} from './classifier';
import { compactConversationHistory } from './contextManager';
import type {
  AdapterExecuteOutput,
  FailureCategory,
  GatewayConfig,
  IncomingMessage,
  ProviderAdapter,
  ProviderHealthMetrics,
  ProviderId,
  ProviderModelTarget,
  RecoveryPhase,
  StructuredAiLog,
  TaskCategory,
} from './types';

export interface GatewayExecuteOptions {
  messages: IncomingMessage[];
  systemInstruction: string;
  preferredModel?: string;
  language?: string;
  researchEnabled?: boolean;
  mapsEnabled?: boolean;
  urlContextEnabled?: boolean;
  coordinates?: { latitude: number; longitude: number } | null;
  responseMimeType?: string;
  responseSchema?: unknown;
  stream?: boolean;
  signal?: AbortSignal;
  onStatus?: (phase: RecoveryPhase, message: string, detail?: { provider?: ProviderId; model?: string }) => void;
  onDelta?: (text: string) => void;
  onReset?: () => void;
}

export interface GatewayExecuteResult {
  requestId: string;
  ok: boolean;
  provider: ProviderId | 'none';
  model: string;
  taskCategory: TaskCategory;
  recovered: boolean;
  retryCount: number;
  fallbackAttempts: number;
  durationMs: number;
  compactedHistory: boolean;
  output?: AdapterExecuteOutput;
  failureCategory?: FailureCategory;
  userErrorMessage?: string;
}

function defaultSleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      const abortErr = new Error('Aborted by user');
      abortErr.name = 'AbortError';
      reject(abortErr);
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      const abortErr = new Error('Aborted by user');
      abortErr.name = 'AbortError';
      reject(abortErr);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export class OpennetAiGateway {
  private readonly config: GatewayConfig;
  private readonly adapters: Map<ProviderId, ProviderAdapter>;
  private readonly circuitBreaker: CircuitBreakerRegistry;
  private readonly logs: StructuredAiLog[] = [];
  private readonly sleepFn: (ms: number, signal?: AbortSignal) => Promise<void>;
  private activeConcurrency = 0;

  constructor(options: {
    config: GatewayConfig;
    adapters: ProviderAdapter[];
    sleepFn?: (ms: number, signal?: AbortSignal) => Promise<void>;
  }) {
    this.config = options.config;
    this.adapters = new Map(options.adapters.map((a) => [a.id, a]));
    this.sleepFn = options.sleepFn ?? defaultSleep;
    this.circuitBreaker = new CircuitBreakerRegistry({
      enabled: this.config.circuitBreakerEnabled,
      failureThreshold: this.config.circuitFailureThreshold,
      cooldownMs: this.config.circuitCooldownMs,
    });
  }

  public getHealthSnapshot(): ProviderHealthMetrics[] {
    const catalog = selectCandidateTargets({
      taskCategory: 'general',
      primaryProvider: this.config.primaryProvider,
      fallbackProviders: this.config.fallbackProviders,
      fallbackEnabled: true,
      isProviderConfigured: () => true,
    });
    for (const target of catalog) {
      const adapter = this.adapters.get(target.provider);
      this.circuitBreaker.registerTarget(
        target.provider,
        target.model,
        Boolean(adapter?.isConfigured())
      );
    }
    return this.circuitBreaker.getSnapshot();
  }

  public getStructuredLogs(): StructuredAiLog[] {
    return [...this.logs].reverse();
  }

  public isAnyProviderConfigured(): boolean {
    for (const adapter of this.adapters.values()) {
      if (adapter.isConfigured()) return true;
    }
    return false;
  }

  private pushLog(entry: StructuredAiLog): void {
    this.logs.push(entry);
    if (this.logs.length > 100) {
      this.logs.shift();
    }
  }

  private computeBackoffMs(attemptIndex: number, retryAfterMs: number | null): number {
    if (retryAfterMs !== null && retryAfterMs > 0) {
      return Math.min(retryAfterMs, 5_000);
    }
    const exp = this.config.baseRetryDelayMs * Math.pow(2, attemptIndex);
    const jitter = Math.floor(Math.random() * Math.max(50, exp * 0.35));
    return Math.min(exp + jitter, 5_000);
  }

  private async runAttemptWithTimeout(
    adapter: ProviderAdapter,
    target: ProviderModelTarget,
    messages: IncomingMessage[],
    opts: GatewayExecuteOptions,
    useStream: boolean
  ): Promise<AdapterExecuteOutput> {
    const attemptController = new AbortController();
    let timedOut = false;

    const onExternalAbort = () => attemptController.abort();
    opts.signal?.addEventListener('abort', onExternalAbort, { once: true });

    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
    }, this.config.timeoutMs);

    try {
      let emittedText = '';
      const result = await adapter.execute({
        model: target.model,
        messages,
        systemInstruction: opts.systemInstruction,
        researchEnabled: opts.researchEnabled,
        mapsEnabled: opts.mapsEnabled,
        urlContextEnabled: opts.urlContextEnabled,
        coordinates: opts.coordinates,
        responseMimeType: opts.responseMimeType,
        responseSchema: opts.responseSchema,
        stream: useStream,
        signal: attemptController.signal,
        onDelta: (chunk) => {
          emittedText += chunk;
          opts.onDelta?.(chunk);
        },
      });

      const finalText = result.text || emittedText;
      if (!finalText.trim()) {
        throw new Error('EMPTY_RESPONSE');
      }
      return { ...result, text: finalText };
    } catch (err) {
      if (timedOut) {
        throw new Error('REQUEST_TIMEOUT');
      }
      if (opts.signal?.aborted) {
        const abortErr = new Error('Aborted by user');
        abortErr.name = 'AbortError';
        throw abortErr;
      }
      throw err;
    } finally {
      clearTimeout(timeoutHandle);
      opts.signal?.removeEventListener('abort', onExternalAbort);
    }
  }

  public async executeWithRecovery(
    opts: GatewayExecuteOptions
  ): Promise<GatewayExecuteResult> {
    const requestId = `req-${crypto.randomUUID().slice(0, 8)}`;
    const startedAt = Date.now();
    const lang = opts.language || 'en';
    const taskCategory = classifyUserRequest(opts.messages, {
      researchEnabled: opts.researchEnabled,
      preferredModel: opts.preferredModel,
    });

    if (this.activeConcurrency >= this.config.maxConcurrentRequests) {
      const msg = sanitizeErrorForUser('overloaded_503', lang, true);
      return {
        requestId,
        ok: false,
        provider: 'none',
        model: 'none',
        taskCategory,
        recovered: false,
        retryCount: 0,
        fallbackAttempts: 0,
        durationMs: Date.now() - startedAt,
        compactedHistory: false,
        failureCategory: 'overloaded_503',
        userErrorMessage: msg,
      };
    }

    const { messages: boundedMessages, compacted } = compactConversationHistory(
      opts.messages,
      this.config.maxContextChars
    );

    const hasMultimodal = boundedMessages.some((m) =>
      (m.attachments || []).some(
        (a) => a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf'
      )
    );

    let candidates = selectCandidateTargets({
      taskCategory,
      preferredModel: opts.preferredModel || this.config.primaryModel,
      primaryProvider: this.config.primaryProvider,
      fallbackProviders: this.config.fallbackProviders,
      fallbackEnabled: this.config.fallbackEnabled,
      requiresMultimodal: hasMultimodal,
      requiresSearchGrounding: Boolean(opts.researchEnabled && this.config.researchEnabled),
      requiresMapsGrounding: Boolean(opts.mapsEnabled),
      requiresUrlContext: Boolean(opts.urlContextEnabled),
      isProviderConfigured: (p) => Boolean(this.adapters.get(p)?.isConfigured()),
    });

    // If strict grounding/multimodal candidates all fail or none match, allow text-only fallback when safe
    if (candidates.length === 0 && !opts.mapsEnabled && !hasMultimodal) {
      candidates = selectCandidateTargets({
        taskCategory,
        preferredModel: opts.preferredModel || this.config.primaryModel,
        primaryProvider: this.config.primaryProvider,
        fallbackProviders: this.config.fallbackProviders,
        fallbackEnabled: this.config.fallbackEnabled,
        isProviderConfigured: (p) => Boolean(this.adapters.get(p)?.isConfigured()),
      });
    }

    if (candidates.length === 0) {
      const hasAny = this.isAnyProviderConfigured();
      const userErrorMessage = sanitizeErrorForUser('unavailable', lang, hasAny);
      this.pushLog({
        requestId,
        timestamp: new Date().toISOString(),
        taskCategory,
        provider: 'none',
        model: 'none',
        durationMs: Date.now() - startedAt,
        status: 'failed',
        retryCount: 0,
        fallbackAttempts: 0,
        failureCategory: 'unavailable',
        recoverySuccess: false,
      });
      return {
        requestId,
        ok: false,
        provider: 'none',
        model: 'none',
        taskCategory,
        recovered: false,
        retryCount: 0,
        fallbackAttempts: 0,
        durationMs: Date.now() - startedAt,
        compactedHistory: compacted,
        failureCategory: 'unavailable',
        userErrorMessage,
      };
    }

    opts.onStatus?.(
      opts.researchEnabled ? 'researching' : 'thinking',
      getRecoveryStatusCopy(opts.researchEnabled ? 'researching' : 'thinking', lang)
    );

    this.activeConcurrency += 1;
    let totalRetries = 0;
    let fallbackAttempts = 0;
    let hadPriorFailure = false;
    let lastCategory: FailureCategory = 'unavailable';

    try {
      for (let tIdx = 0; tIdx < candidates.length; tIdx++) {
        const target = candidates[tIdx];
        const adapter = this.adapters.get(target.provider);
        if (!adapter) continue;

        const configured = adapter.isConfigured();
        if (!this.circuitBreaker.canAttempt(target.provider, target.model, configured)) {
          fallbackAttempts += 1;
          continue;
        }

        if (tIdx > 0 && hadPriorFailure) {
          fallbackAttempts += 1;
          opts.onStatus?.(
            'switching_model',
            getRecoveryStatusCopy('switching_model', lang),
            { provider: target.provider, model: target.model }
          );
        }

        const maxAttempts = 1 + this.config.retryMaxAttempts;
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          if (opts.signal?.aborted) {
            const abortErr = new Error('Aborted by user');
            abortErr.name = 'AbortError';
            throw abortErr;
          }

          const attemptStart = Date.now();
          const useStream = Boolean(
            opts.stream && this.config.streamingEnabled && target.supportsStreaming
          );
          let emittedInAttempt = false;

          try {
            const output = await this.runAttemptWithTimeout(
              adapter,
              target,
              boundedMessages,
              {
                ...opts,
                onDelta: (chunk) => {
                  emittedInAttempt = true;
                  opts.onDelta?.(chunk);
                },
              },
              useStream
            );

            this.circuitBreaker.recordSuccess(
              target.provider,
              target.model,
              configured,
              Date.now() - attemptStart
            );

            if (hadPriorFailure) {
              opts.onStatus?.('restored', getRecoveryStatusCopy('restored', lang), {
                provider: target.provider,
                model: target.model,
              });
            }

            const durationMs = Date.now() - startedAt;
            this.pushLog({
              requestId,
              timestamp: new Date().toISOString(),
              taskCategory,
              provider: target.provider,
              model: target.model,
              durationMs,
              status: hadPriorFailure ? 'recovered' : 'success',
              retryCount: totalRetries,
              fallbackAttempts,
              failureCategory: null,
              recoverySuccess: hadPriorFailure,
            });

            return {
              requestId,
              ok: true,
              provider: target.provider,
              model: target.model,
              taskCategory,
              recovered: hadPriorFailure,
              retryCount: totalRetries,
              fallbackAttempts,
              durationMs,
              compactedHistory: compacted,
              output,
            };
          } catch (err) {
            if (emittedInAttempt) {
              opts.onReset?.();
            }
            const classified = classifyError(err);
            lastCategory = classified.category;

            if (classified.category === 'aborted') {
              const durationMs = Date.now() - startedAt;
              this.pushLog({
                requestId,
                timestamp: new Date().toISOString(),
                taskCategory,
                provider: target.provider,
                model: target.model,
                durationMs,
                status: 'cancelled',
                retryCount: totalRetries,
                fallbackAttempts,
                failureCategory: 'aborted',
                recoverySuccess: false,
              });
              return {
                requestId,
                ok: false,
                provider: target.provider,
                model: target.model,
                taskCategory,
                recovered: false,
                retryCount: totalRetries,
                fallbackAttempts,
                durationMs,
                compactedHistory: compacted,
                failureCategory: 'aborted',
                userErrorMessage: sanitizeErrorForUser('aborted', lang, true),
              };
            }

            hadPriorFailure = true;
            this.circuitBreaker.recordFailure(
              target.provider,
              target.model,
              configured,
              classified.category,
              Date.now() - attemptStart
            );

            // Permanent non-retryable request errors stop immediately
            if (!classified.retryable && !classified.fallbackEligible) {
              break;
            }

            // Do not retry auth errors or model-not-found on the same target; move to fallback
            if (!classified.retryable) {
              break;
            }

            const hasMoreRetries = attempt < maxAttempts - 1;
            if (hasMoreRetries) {
              totalRetries += 1;
              this.circuitBreaker.recordRetry(target.provider, target.model, configured);
              opts.onStatus?.('recovering', getRecoveryStatusCopy('recovering', lang), {
                provider: target.provider,
                model: target.model,
              });
              const delayMs = this.computeBackoffMs(attempt, classified.retryAfterMs);
              await this.sleepFn(delayMs, opts.signal);
            }
          }
        }

        if (lastCategory === 'bad_request') {
          break;
        }
      }
    } catch (err) {
      const classified = classifyError(err);
      lastCategory = classified.category;
      if (classified.category === 'aborted') {
        const durationMs = Date.now() - startedAt;
        return {
          requestId,
          ok: false,
          provider: 'none',
          model: 'none',
          taskCategory,
          recovered: false,
          retryCount: totalRetries,
          fallbackAttempts,
          durationMs,
          compactedHistory: compacted,
          failureCategory: 'aborted',
          userErrorMessage: sanitizeErrorForUser('aborted', lang, true),
        };
      }
    } finally {
      this.activeConcurrency = Math.max(0, this.activeConcurrency - 1);
    }

    const durationMs = Date.now() - startedAt;
    const userErrorMessage = sanitizeErrorForUser(
      lastCategory,
      lang,
      this.isAnyProviderConfigured()
    );
    opts.onStatus?.('failed', userErrorMessage);

    this.pushLog({
      requestId,
      timestamp: new Date().toISOString(),
      taskCategory,
      provider: 'none',
      model: 'none',
      durationMs,
      status: 'failed',
      retryCount: totalRetries,
      fallbackAttempts,
      failureCategory: lastCategory,
      recoverySuccess: false,
    });

    return {
      requestId,
      ok: false,
      provider: 'none',
      model: 'none',
      taskCategory,
      recovered: false,
      retryCount: totalRetries,
      fallbackAttempts,
      durationMs,
      compactedHistory: compacted,
      failureCategory: lastCategory,
      userErrorMessage,
    };
  }
}
