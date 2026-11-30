export type AppView =
  | 'home'
  | 'chat'
  | 'research'
  | 'tools'
  | 'maps'
  | 'video'
  | 'cyber'
  | 'settings';

export type ThemeMode = 'dark' | 'light';

export type KnowledgeLevel = 'simple' | 'standard' | 'technical' | 'academic';

export type LanguagePref = 'auto' | 'en' | 'bn';

export type ModelId = 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';

export type ResearchMode =
  | 'quick'
  | 'deep'
  | 'academic'
  | 'technical'
  | 'comparative'
  | 'literature'
  | 'verification';

export interface GroundingSource {
  title: string;
  url: string;
  domain: string;
  snippet?: string;
}

export interface AttachmentItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  category: 'image' | 'document' | 'code' | 'data';
  base64Data?: string;
  textPreview?: string;
}

export type RecoveryPhase =
  | 'thinking'
  | 'researching'
  | 'recovering'
  | 'switching_model'
  | 'restored'
  | 'failed';

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  model?: string;
  provider?: string;
  recovered?: boolean;
  attachments?: AttachmentItem[];
  sources?: GroundingSource[];
  searchQueries?: string[];
  error?: string;
  isStreaming?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
  researchEnabled?: boolean;
}

export interface ResearchReport {
  id: string;
  query: string;
  mode: ResearchMode;
  createdAt: number;
  plan: string[];
  verifiedFindings: string[];
  uncertainties: string[];
  contradictions: string[];
  confidence: 'high' | 'medium' | 'low' | 'insufficient';
  confidenceReason: string;
  finalReport: string;
  sources: GroundingSource[];
  searchQueries: string[];
  liveSearchAvailable: boolean;
  notice?: string;
}

export interface MapPlaceResult {
  title: string;
  url: string;
  snippet?: string;
}

export interface MapSearchResponse {
  query: string;
  summary: string;
  places: MapPlaceResult[];
  usedCoordinates?: { latitude: number; longitude: number } | null;
  error?: string;
}

export interface VideoItem {
  title: string;
  channel: string;
  url: string;
  domain: string;
  summary: string;
}

export interface VideoSearchResponse {
  query: string;
  analysis: string;
  videos: VideoItem[];
  transcriptAnalyzed: boolean;
  disclosure: string;
}

export interface CyberEventLog {
  id: string;
  timestamp: string;
  sourceIp: string;
  destinationPort: number | null;
  protocol: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  eventType: string;
  rawLine: string;
  isSimulated?: boolean;
}

export interface CyberAsset {
  id: string;
  hostname: string;
  ip: string;
  role: string;
  status: 'protected' | 'attention' | 'isolated';
  firewallProfile: string;
  lastAudit: string;
}

export interface SystemHealth {
  status: 'ready' | 'degraded' | 'offline';
  aiConfigured: boolean;
  defaultModel: ModelId;
  availableModels: { id: ModelId; label: string; description: string }[];
  capabilities: {
    webSearch: boolean;
    mapsGrounding: boolean;
    urlContext: boolean;
    multimodal: boolean;
  };
  serverUptimeSec: number;
  checkedAt: string;
  lastSuccessfulRequestAt: string | null;
}

export interface ProviderDiagnosticMetric {
  key: string;
  provider: string;
  model: string;
  configured: boolean;
  availability: 'ONLINE' | 'DEGRADED' | 'RECOVERING' | 'OFFLINE' | 'NOT CONFIGURED';
  circuitState: 'CLOSED' | 'OPEN' | 'HALF-OPEN';
  consecutiveFailures: number;
  totalRequests: number;
  totalFailures: number;
  retryCount: number;
  avgLatencyMs: number;
  lastLatencyMs: number | null;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastErrorCategory: string | null;
  cooldownEndsAt: string | null;
}

export interface StructuredDiagnosticLog {
  requestId: string;
  timestamp: string;
  taskCategory: string;
  provider: string;
  model: string;
  durationMs: number;
  status: 'success' | 'recovered' | 'failed' | 'cancelled';
  retryCount: number;
  fallbackAttempts: number;
  failureCategory: string | null;
  recoverySuccess: boolean;
}

export interface DiagnosticsSnapshot {
  config: {
    routerEnabled: boolean;
    primaryProvider: string;
    primaryModel: string;
    fallbackEnabled: boolean;
    retryMaxAttempts: number;
    timeoutSeconds: number;
    circuitBreakerEnabled: boolean;
    streamingEnabled: boolean;
    fallbackProviders: string[];
  };
  providers: ProviderDiagnosticMetric[];
  recentLogs: StructuredDiagnosticLog[];
  checkedAt: string;
}

export interface OpennetSettings {
  userName: string;
  theme: ThemeMode;
  language: LanguagePref;
  model: ModelId;
  knowledgeLevel: KnowledgeLevel;
  voiceRate: number;
  autoReadResponses: boolean;
  researchInChatByDefault: boolean;
  reduceMotion: boolean;
}
