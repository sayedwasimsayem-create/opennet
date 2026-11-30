import type {
  FailureCategory,
  IncomingMessage,
  ProviderId,
  ProviderModelTarget,
  RecoveryPhase,
  TaskCategory,
} from './types';

export interface ClassifiedError {
  category: FailureCategory;
  retryable: boolean;
  fallbackEligible: boolean;
  retryAfterMs: number | null;
}

export function classifyUserRequest(
  messages: IncomingMessage[],
  opts: { researchEnabled?: boolean; preferredModel?: string }
): TaskCategory {
  if (opts.researchEnabled) return 'research';

  const hasMultimodalAttachment = messages.some((m) =>
    (m.attachments || []).some(
      (a) => a.mimeType.startsWith('image/') || a.mimeType === 'application/pdf'
    )
  );
  if (hasMultimodalAttachment) return 'multimodal';

  const lastUserMsg =
    [...messages].reverse().find((m) => m.role === 'user')?.content?.toLowerCase() || '';

  if (/\b(translate|translation|অনুবাদ|বাংলায়|বাংলায়|bengali|english)\b/i.test(lastUserMsg)) {
    return 'translation';
  }
  if (
    /\b(code|typescript|javascript|python|bug|debug|function|api|sql|react|algorithm|compile)\b/i.test(
      lastUserMsg
    )
  ) {
    return 'coding';
  }
  if (
    /\b(prove|theorem|equation|integral|derivative|matrix|calculate|physics|quantum|math)\b/i.test(
      lastUserMsg
    )
  ) {
    return 'math';
  }
  if (/\b(summarize|summary|tldr|overview|digest)\b/i.test(lastUserMsg)) {
    return 'summarization';
  }
  if (
    lastUserMsg.length > 260 ||
    /\b(compare|architecture|analyze|strategy|tradeoff|trade-off|evaluate|design)\b/i.test(
      lastUserMsg
    )
  ) {
    return 'reasoning';
  }
  return 'general';
}

export function getCatalogTargets(): ProviderModelTarget[] {
  const openaiModel = (process.env.OPENAI_MODEL || 'gpt-4o-mini').trim();
  const openrouterModel = (process.env.OPENROUTER_MODEL || 'google/gemini-2.5-flash').trim();
  const anthropicModel = (process.env.ANTHROPIC_MODEL || 'claude-3-5-haiku-latest').trim();

  return [
    {
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      label: 'Gemini 4 Hydrogen',
      supportsStreaming: true,
      supportsMultimodal: true,
      supportsSearchGrounding: true,
      supportsMapsGrounding: true,
      supportsUrlContext: true,
    },
    {
      provider: 'gemini',
      model: 'gemini-3.1-flash-lite',
      label: 'Gemini 3.1 Flash Lite',
      supportsStreaming: true,
      supportsMultimodal: true,
      supportsSearchGrounding: true,
      supportsMapsGrounding: true,
      supportsUrlContext: true,
    },
    {
      provider: 'openai',
      model: openaiModel,
      label: `OpenAI (${openaiModel})`,
      supportsStreaming: true,
      supportsMultimodal: false,
      supportsSearchGrounding: false,
      supportsMapsGrounding: false,
      supportsUrlContext: false,
    },
    {
      provider: 'openrouter',
      model: openrouterModel,
      label: `OpenRouter (${openrouterModel})`,
      supportsStreaming: true,
      supportsMultimodal: false,
      supportsSearchGrounding: false,
      supportsMapsGrounding: false,
      supportsUrlContext: false,
    },
    {
      provider: 'anthropic',
      model: anthropicModel,
      label: `Anthropic (${anthropicModel})`,
      supportsStreaming: true,
      supportsMultimodal: false,
      supportsSearchGrounding: false,
      supportsMapsGrounding: false,
      supportsUrlContext: false,
    },
  ];
}

export function selectCandidateTargets(opts: {
  taskCategory: TaskCategory;
  preferredModel?: string;
  primaryProvider: ProviderId;
  fallbackProviders: ProviderId[];
  fallbackEnabled: boolean;
  requiresMultimodal?: boolean;
  requiresSearchGrounding?: boolean;
  requiresMapsGrounding?: boolean;
  requiresUrlContext?: boolean;
  isProviderConfigured: (provider: ProviderId) => boolean;
}): ProviderModelTarget[] {
  const catalog = getCatalogTargets();

  const capable = catalog.filter((t) => {
    if (!opts.isProviderConfigured(t.provider)) return false;
    if (opts.requiresMultimodal && !t.supportsMultimodal) return false;
    if (opts.requiresMapsGrounding && !t.supportsMapsGrounding) return false;
    if (opts.requiresUrlContext && !t.supportsUrlContext) return false;
    // Note: if search grounding is requested, Gemini supports it natively;
    // non-Gemini backup providers can still answer text fallback only if search isn't hard-required.
    if (opts.requiresSearchGrounding && !t.supportsSearchGrounding) return false;
    return true;
  });

  if (capable.length === 0) return [];

  const isComplex =
    opts.taskCategory === 'coding' ||
    opts.taskCategory === 'math' ||
    opts.taskCategory === 'reasoning' ||
    opts.taskCategory === 'research' ||
    opts.taskCategory === 'multimodal';

  const preferredOrder = new Map<string, number>();
  let rank = 0;

  // 1. User preferred model first if capable
  if (opts.preferredModel) {
    const match = capable.find((t) => t.model === opts.preferredModel);
    if (match) preferredOrder.set(`${match.provider}:${match.model}`, rank++);
  }

  // 2. Task-appropriate ordering on primary provider
  const primaryTargets = capable.filter((t) => t.provider === opts.primaryProvider);
  if (!isComplex && opts.taskCategory === 'general') {
    // Allow preferred primary model first, then lite backup
    for (const t of primaryTargets) {
      const k = `${t.provider}:${t.model}`;
      if (!preferredOrder.has(k)) preferredOrder.set(k, rank++);
    }
  } else {
    // Prefer full-capability reasoning model first for complex tasks
    const orderedPrimary = [...primaryTargets].sort((a, b) =>
      a.model === 'gemini-4-hydrogen' ? -1 : b.model === 'gemini-4-hydrogen' ? 1 : 0
    );
    for (const t of orderedPrimary) {
      const k = `${t.provider}:${t.model}`;
      if (!preferredOrder.has(k)) preferredOrder.set(k, rank++);
    }
  }

  if (!opts.fallbackEnabled) {
    const first = [...capable].sort(
      (a, b) =>
        (preferredOrder.get(`${a.provider}:${a.model}`) ?? 999) -
        (preferredOrder.get(`${b.provider}:${b.model}`) ?? 999)
    )[0];
    return first ? [first] : [];
  }

  // 3. Fallback providers in configured priority order
  for (const prov of opts.fallbackProviders) {
    for (const t of capable.filter((c) => c.provider === prov)) {
      const k = `${t.provider}:${t.model}`;
      if (!preferredOrder.has(k)) preferredOrder.set(k, rank++);
    }
  }

  // 4. Any remaining capable targets
  for (const t of capable) {
    const k = `${t.provider}:${t.model}`;
    if (!preferredOrder.has(k)) preferredOrder.set(k, rank++);
  }

  return [...capable].sort(
    (a, b) =>
      (preferredOrder.get(`${a.provider}:${a.model}`) ?? 999) -
      (preferredOrder.get(`${b.provider}:${b.model}`) ?? 999)
  );
}

export function classifyError(err: unknown): ClassifiedError {
  const errObj = err as {
    status?: number;
    code?: string | number;
    name?: string;
    message?: string;
    retryAfterMs?: number;
  };
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  const status = typeof errObj?.status === 'number' ? errObj.status : undefined;

  if (errObj?.name === 'AbortError' || msg.includes('aborted by user')) {
    return {
      category: 'aborted',
      retryable: false,
      fallbackEligible: false,
      retryAfterMs: null,
    };
  }

  if (msg.includes('request_timeout') || msg.includes('timed out') || msg.includes('timeout')) {
    return {
      category: 'timeout',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (msg.includes('empty_response')) {
    return {
      category: 'empty_response',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (msg.includes('invalid_format')) {
    return {
      category: 'invalid_format',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (
    status === 401 ||
    status === 403 ||
    msg.includes('api_key_invalid') ||
    msg.includes('permission_denied') ||
    msg.includes('invalid api key') ||
    msg.includes('unauthorized')
  ) {
    return {
      category: 'auth_error',
      retryable: false,
      fallbackEligible: true, // Another configured provider may have valid credentials
      retryAfterMs: null,
    };
  }

  if (status === 429 || msg.includes('resource_exhausted') || msg.includes('rate limit')) {
    const retryAfterMatch = msg.match(/retry[- ]after[:\s]+(\d+)/i);
    const parsedMs = retryAfterMatch ? Number(retryAfterMatch[1]) * 1000 : null;
    return {
      category: 'rate_limit_429',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: errObj?.retryAfterMs ?? parsedMs,
    };
  }

  if (
    status === 503 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('overloaded') ||
    msg.includes('high demand')
  ) {
    return {
      category: 'overloaded_503',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (status === 502 || status === 504 || status === 500 || /\b50[024]\b/.test(msg)) {
    return {
      category: 'server_error_5xx',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (
    status === 404 ||
    msg.includes('not_found') ||
    msg.includes('model not found') ||
    msg.includes('not supported')
  ) {
    return {
      category: 'unavailable',
      retryable: false,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  if (status === 400 || msg.includes('invalid argument')) {
    return {
      category: 'bad_request',
      retryable: false,
      fallbackEligible: false,
      retryAfterMs: null,
    };
  }

  if (
    msg.includes('econnreset') ||
    msg.includes('econnrefused') ||
    msg.includes('enotfound') ||
    msg.includes('fetch failed') ||
    msg.includes('network')
  ) {
    return {
      category: 'network_error',
      retryable: true,
      fallbackEligible: true,
      retryAfterMs: null,
    };
  }

  return {
    category: 'server_error_5xx',
    retryable: true,
    fallbackEligible: true,
    retryAfterMs: null,
  };
}

export function getRecoveryStatusCopy(
  phase: RecoveryPhase,
  lang: string = 'en'
): string {
  const isBn = lang === 'bn';
  switch (phase) {
    case 'thinking':
      return isBn
        ? 'OPENNET আপনার অনুরোধ বিশ্লেষণ করছে...'
        : 'OPENNET is analyzing your request...';
    case 'researching':
      return isBn
        ? 'প্রাসঙ্গিক তথ্য অনুসন্ধান ও যাচাই করা হচ্ছে...'
        : 'Searching and verifying relevant information...';
    case 'recovering':
      return isBn
        ? 'এই মুহূর্তে AI পরিষেবায় সাময়িক চাপ রয়েছে। OPENNET স্বয়ংক্রিয়ভাবে বিকল্প পরিষেবায় সংযোগ করার চেষ্টা করছে। অনুগ্রহ করে অপেক্ষা করুন।'
        : 'AI connection temporarily interrupted. Attempting automatic recovery...';
    case 'switching_model':
      return isBn
        ? 'বিকল্প AI ইঞ্জিনের সাথে সংযোগ করা হচ্ছে...'
        : 'Connecting to an alternative AI engine...';
    case 'restored':
      return isBn
        ? 'সংযোগ পুনরুদ্ধার হয়েছে। তোমার প্রশ্নের উত্তর প্রস্তুত করা হচ্ছে।'
        : 'Connection restored. Continuing your request...';
    case 'failed':
      return isBn
        ? 'এই মুহূর্তে AI পরিষেবাগুলোর সঙ্গে সংযোগ স্থাপন করা যাচ্ছে না। তোমার প্রশ্নটি সংরক্ষিত আছে। পরে আবার চেষ্টা করতে পারবে।'
        : 'AI services are temporarily unavailable. Your question has been preserved.';
  }
}

export function sanitizeErrorForUser(
  category: FailureCategory,
  lang: string = 'en',
  hasAnyConfiguredProvider = true
): string {
  const isBn = lang === 'bn';

  if (!hasAnyConfiguredProvider) {
    return isBn
      ? 'সার্ভারে এখনো কোনো AI পরিষেবা কনফিগার করা হয়নি। অনুগ্রহ করে Settings > Secrets-এ API key যুক্ত করুন।'
      : 'No AI provider is configured on the server yet. Add your API key in Settings > Secrets to activate responses.';
  }

  if (category === 'bad_request') {
    return isBn
      ? 'অনুরোধটি প্রক্রিয়া করা যায়নি। অনুগ্রহ করে বার্তা বা সংযুক্ত ফাইল পরীক্ষা করে আবার চেষ্টা করুন।'
      : 'The request could not be processed. Please check your prompt or attachment and try again.';
  }

  if (category === 'aborted') {
    return isBn ? 'উত্তর তৈরি করা বাতিল হয়েছে।' : 'Generation stopped.';
  }

  return getRecoveryStatusCopy('failed', lang);
}
