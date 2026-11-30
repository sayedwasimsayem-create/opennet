export type ProviderId = 'gemini' | 'openai' | 'openrouter' | 'anthropic';

export type TaskCategory =
  | 'general'
  | 'coding'
  | 'math'
  | 'research'
  | 'multimodal'
  | 'translation'
  | 'summarization'
  | 'reasoning';

export type FailureCategory =
  | 'overloaded_503'
  | 'rate_limit_429'
  | 'timeout'
  | 'server_error_5xx'
  | 'network_error'
  | 'empty_response'
  | 'invalid_format'
  | 'auth_error'
  | 'bad_request'
  | 'aborted'
  | 'unavailable';

export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF-OPEN';

export type ProviderAvailabilityStatus =
  | 'ONLINE'
  | 'DEGRADED'
  | 'RECOVERING'
  | 'OFFLINE'
  | 'NOT CONFIGURED';

export type RecoveryPhase =
  | 'thinking'
  | 'researching'
  | 'recovering'
  | 'switching_model'
  | 'restored'
  | 'failed';

export interface ProviderModelTarget {
  provider: ProviderId;
  model: string;
  label: string;
  supportsStreaming: boolean;
  supportsMultimodal: boolean;
  supportsSearchGrounding: boolean;
  supportsMapsGrounding: boolean;
  supportsUrlContext: boolean;
}

export interface IncomingAttachment {
  name: string;
  mimeType: string;
  base64Data?: string;
  textPreview?: string;
}

export interface IncomingMessage {
  role: 'user' | 'assistant';
  content: string;
  attachments?: IncomingAttachment[];
}

export interface GroundingSourceItem {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
}

export interface AdapterExecuteInput {
  model: string;
  messages: IncomingMessage[];
  systemInstruction: string;
  researchEnabled?: boolean;
  mapsEnabled?: boolean;
  urlContextEnabled?: boolean;
  coordinates?: { latitude: number; longitude: number } | null;
  responseMimeType?: string;
  responseSchema?: unknown;
  stream?: boolean;
  signal: AbortSignal;
  onDelta?: (text: string) => void;
}

export interface AdapterExecuteOutput {
  text: string;
  sources: GroundingSourceItem[];
  searchQueries: string[];
  mapPlaces: Array<{ title: string; url: string; snippet?: string }>;
  tokenUsage?: { promptTokens?: number; outputTokens?: number; totalTokens?: number };
}

export interface ProviderAdapter {
  id: ProviderId;
  name: string;
  isConfigured: () => boolean;
  execute: (input: AdapterExecuteInput) => Promise<AdapterExecuteOutput>;
}

export interface ProviderHealthMetrics {
  key: string;
  provider: ProviderId;
  model: string;
  configured: boolean;
  availability: ProviderAvailabilityStatus;
  circuitState: CircuitState;
  consecutiveFailures: number;
  totalRequests: number;
  totalFailures: number;
  retryCount: number;
  avgLatencyMs: number;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastErrorCategory: FailureCategory | null;
  cooldownEndsAt: string | null;
}

export interface StructuredAiLog {
  requestId: string;
  timestamp: string;
  taskCategory: TaskCategory;
  provider: ProviderId | 'none';
  model: string;
  durationMs: number;
  status: 'success' | 'recovered' | 'failed' | 'cancelled';
  retryCount: number;
  fallbackAttempts: number;
  failureCategory: FailureCategory | null;
  recoverySuccess: boolean;
}

export interface GatewayConfig {
  routerEnabled: boolean;
  primaryProvider: ProviderId;
  primaryModel: string;
  fallbackEnabled: boolean;
  retryMaxAttempts: number;
  baseRetryDelayMs: number;
  timeoutMs: number;
  circuitBreakerEnabled: boolean;
  circuitFailureThreshold: number;
  circuitCooldownMs: number;
  researchEnabled: boolean;
  streamingEnabled: boolean;
  fallbackProviders: ProviderId[];
  maxConcurrentRequests: number;
  maxContextChars: number;
}
