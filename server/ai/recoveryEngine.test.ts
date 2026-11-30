import test from 'node:test';
import assert from 'node:assert/strict';
import { CircuitBreakerRegistry } from './circuitBreaker';
import { compactConversationHistory } from './contextManager';
import { OpennetAiGateway } from './recoveryEngine';
import type { GatewayConfig, IncomingMessage, ProviderAdapter } from './types';

function makeConfig(overrides?: Partial<GatewayConfig>): GatewayConfig {
  return {
    routerEnabled: true,
    primaryProvider: 'gemini',
    primaryModel: 'gemini-4-hydrogen',
    fallbackEnabled: true,
    retryMaxAttempts: 1,
    baseRetryDelayMs: 5,
    timeoutMs: 250,
    circuitBreakerEnabled: true,
    circuitFailureThreshold: 2,
    circuitCooldownMs: 60,
    researchEnabled: true,
    streamingEnabled: true,
    fallbackProviders: ['gemini', 'openai'],
    maxConcurrentRequests: 8,
    maxContextChars: 48_000,
    ...overrides,
  };
}

const instantSleep = async () => Promise.resolve();

test('Test A: Primary provider succeeds normally', async () => {
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async ({ model, onDelta }) => {
      onDelta?.('Answer from ' + model);
      return { text: 'Answer from ' + model, sources: [], searchQueries: [], mapPlaces: [] };
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig(),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Hello OPENNET' }],
    systemInstruction: 'sys',
    stream: true,
  });

  assert.equal(res.ok, true);
  assert.equal(res.provider, 'gemini');
  assert.equal(res.model, 'gemini-4-hydrogen');
  assert.equal(res.recovered, false);
  assert.equal(res.output?.text, 'Answer from gemini-4-hydrogen');
});

test('Test B & F: Primary returns HTTP 503 -> retries then falls back to backup model/provider', async () => {
  let primaryCalls = 0;
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async ({ model }) => {
      if (model === 'gemini-4-hydrogen') {
        primaryCalls += 1;
        const err = new Error('503 UNAVAILABLE: model overloaded') as Error & { status?: number };
        err.status = 503;
        throw err;
      }
      return {
        text: 'Recovered on ' + model,
        sources: [],
        searchQueries: [],
        mapPlaces: [],
      };
    },
  };

  const phases: string[] = [];
  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 1 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Solve this' }],
    systemInstruction: 'sys',
    onStatus: (phase) => phases.push(phase),
  });

  assert.equal(res.ok, true);
  assert.equal(primaryCalls, 2); // initial + 1 retry
  assert.equal(res.model, 'gemini-3.1-flash-lite');
  assert.equal(res.recovered, true);
  assert.ok(phases.includes('recovering'));
  assert.ok(phases.includes('switching_model'));
  assert.ok(phases.includes('restored'));
});

test('Test C: Primary provider times out -> timeout detected and fallback succeeds', async () => {
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async ({ model, signal }) => {
      if (model === 'gemini-4-hydrogen') {
        await new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const e = new Error('Aborted');
            e.name = 'AbortError';
            reject(e);
          });
        });
      }
      return { text: 'Backup fast reply', sources: [], searchQueries: [], mapPlaces: [] };
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ timeoutMs: 35, retryMaxAttempts: 0 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Quick check' }],
    systemInstruction: 'sys',
  });

  assert.equal(res.ok, true);
  assert.equal(res.model, 'gemini-3.1-flash-lite');
  assert.equal(res.recovered, true);
});

test('Test D: Primary returns HTTP 429 rate limit -> respects fallback to alternative provider', async () => {
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async () => {
      const err = new Error('RESOURCE_EXHAUSTED 429 retry-after: 1') as Error & {
        status?: number;
        retryAfterMs?: number;
      };
      err.status = 429;
      err.retryAfterMs = 10;
      throw err;
    },
  };
  const openai: ProviderAdapter = {
    id: 'openai',
    name: 'OpenAI',
    isConfigured: () => true,
    execute: async ({ model }) => ({
      text: 'Answered via OpenAI ' + model,
      sources: [],
      searchQueries: [],
      mapPlaces: [],
    }),
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 1 }),
    adapters: [gemini, openai],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Explain gravity' }],
    systemInstruction: 'sys',
  });

  assert.equal(res.ok, true);
  assert.equal(res.provider, 'openai');
  assert.equal(res.recovered, true);
});

test('Test E: All providers unavailable -> sanitized error without raw 503 or secrets', async () => {
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async () => {
      throw new Error('503 UNAVAILABLE {"internalSecret":"AIzaFakeKey123"}');
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 0 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Important user prompt' }],
    systemInstruction: 'sys',
    language: 'bn',
  });

  assert.equal(res.ok, false);
  assert.ok(res.userErrorMessage?.includes('তোমার প্রশ্নটি সংরক্ষিত আছে'));
  assert.equal(res.userErrorMessage?.includes('503'), false);
  assert.equal(res.userErrorMessage?.includes('AIzaFakeKey123'), false);
});

test('Test H: User stops generation via AbortSignal -> cancelled cleanly without fallback', async () => {
  let calls = 0;
  const controller = new AbortController();

  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async ({ signal }) => {
      calls += 1;
      controller.abort();
      if (signal.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
      return { text: 'unreachable', sources: [], searchQueries: [], mapPlaces: [] };
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 2 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Write essay' }],
    systemInstruction: 'sys',
    signal: controller.signal,
  });

  assert.equal(res.ok, false);
  assert.equal(res.failureCategory, 'aborted');
  assert.equal(calls, 1);
});

test('Test I: Conversation history exceeds context limit -> compacts middle while keeping first & latest', () => {
  const longHistory: IncomingMessage[] = Array.from({ length: 30 }, (_, idx) => ({
    role: idx % 2 === 0 ? 'user' : 'assistant',
    content: `Turn ${idx}: ` + 'x'.repeat(2500),
  }));

  const compacted = compactConversationHistory(longHistory, 12_000);
  assert.equal(compacted.compacted, true);
  assert.ok(compacted.messages[0].content.startsWith('Turn 0:'));
  assert.ok(compacted.messages.some((m) => m.content.includes('Context summary')));
  assert.ok(
    compacted.messages[compacted.messages.length - 1].content.startsWith('Turn 29:')
  );
});

test('Test J: Invalid API key -> does not retry infinitely and never exposes credentials', async () => {
  let geminiAttempts = 0;
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async () => {
      geminiAttempts += 1;
      const err = new Error('API_KEY_INVALID: AIzaSecretDoNotLeak') as Error & {
        status?: number;
      };
      err.status = 401;
      throw err;
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 3 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Hello' }],
    systemInstruction: 'sys',
  });

  assert.equal(res.ok, false);
  // 1 attempt per Gemini model (no retry loops on auth_error)
  assert.equal(geminiAttempts, 2);
  assert.equal(res.userErrorMessage?.includes('AIzaSecretDoNotLeak'), false);
});

test('Test K: Empty response -> triggers validation failure and recovery to backup', async () => {
  const gemini: ProviderAdapter = {
    id: 'gemini',
    name: 'Gemini',
    isConfigured: () => true,
    execute: async ({ model }) => {
      if (model === 'gemini-4-hydrogen') {
        return { text: '   ', sources: [], searchQueries: [], mapPlaces: [] };
      }
      return { text: 'Valid non-empty backup answer', sources: [], searchQueries: [], mapPlaces: [] };
    },
  };

  const gw = new OpennetAiGateway({
    config: makeConfig({ retryMaxAttempts: 0 }),
    adapters: [gemini],
    sleepFn: instantSleep,
  });

  const res = await gw.executeWithRecovery({
    messages: [{ role: 'user', content: 'Test empty guard' }],
    systemInstruction: 'sys',
  });

  assert.equal(res.ok, true);
  assert.equal(res.model, 'gemini-3.1-flash-lite');
  assert.equal(res.output?.text, 'Valid non-empty backup answer');
});

test('Test M: Circuit breaker transitions CLOSED -> OPEN -> HALF-OPEN -> CLOSED', () => {
  const cb = new CircuitBreakerRegistry({
    enabled: true,
    failureThreshold: 2,
    cooldownMs: 100,
  });

  assert.equal(cb.canAttempt('gemini', 'gemini-4-hydrogen', true, 1000), true);
  cb.recordFailure('gemini', 'gemini-4-hydrogen', true, 'overloaded_503', 50, 1000);
  assert.equal(cb.canAttempt('gemini', 'gemini-4-hydrogen', true, 1010), true);
  cb.recordFailure('gemini', 'gemini-4-hydrogen', true, 'overloaded_503', 50, 1020);

  // Circuit is now OPEN
  assert.equal(cb.canAttempt('gemini', 'gemini-4-hydrogen', true, 1050), false);
  assert.equal(cb.getSnapshot(1050)[0].availability, 'OFFLINE');

  // After cooldown -> transitions to HALF-OPEN and allows probe
  assert.equal(cb.canAttempt('gemini', 'gemini-4-hydrogen', true, 1150), true);
  assert.equal(cb.getSnapshot(1150)[0].circuitState, 'HALF-OPEN');

  // Probe succeeds -> returns to CLOSED / ONLINE
  cb.recordSuccess('gemini', 'gemini-4-hydrogen', true, 40, 1160);
  const snap = cb.getSnapshot(1160)[0];
  assert.equal(snap.circuitState, 'CLOSED');
  assert.equal(snap.availability, 'ONLINE');
});
