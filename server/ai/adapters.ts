import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type {
  AdapterExecuteInput,
  AdapterExecuteOutput,
  GroundingSourceItem,
  IncomingMessage,
  ProviderAdapter,
} from './types';

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

function toGeminiParts(msg: IncomingMessage) {
  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [];

  if (Array.isArray(msg.attachments)) {
    for (const att of msg.attachments.slice(0, 4)) {
      if (
        att.base64Data &&
        typeof att.mimeType === 'string' &&
        (att.mimeType.startsWith('image/') || att.mimeType === 'application/pdf')
      ) {
        parts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.base64Data,
          },
        });
      } else if (att.textPreview && typeof att.textPreview === 'string') {
        parts.push({
          text: `[Attached file: ${att.name}]\n\`\`\`\n${att.textPreview.slice(0, 24000)}\n\`\`\``,
        });
      }
    }
  }

  if (msg.content && typeof msg.content === 'string') {
    parts.push({ text: msg.content.slice(0, 32000) });
  }

  if (parts.length === 0) {
    parts.push({ text: ' ' });
  }
  return parts;
}

function extractGroundingMetadata(meta: unknown): {
  sources: GroundingSourceItem[];
  searchQueries: string[];
  mapPlaces: Array<{ title: string; url: string; snippet?: string }>;
} {
  const m = meta as {
    webSearchQueries?: unknown[];
    groundingChunks?: Array<{
      web?: { uri?: string; title?: string };
      maps?: {
        uri?: string;
        title?: string;
        placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
      };
    }>;
  } | null;

  const sourceMap = new Map<string, GroundingSourceItem>();
  const mapPlacesMap = new Map<string, { title: string; url: string; snippet?: string }>();
  const querySet = new Set<string>();

  if (Array.isArray(m?.webSearchQueries)) {
    for (const q of m.webSearchQueries) {
      if (typeof q === 'string' && q.trim()) querySet.add(q.trim());
    }
  }

  if (Array.isArray(m?.groundingChunks)) {
    for (const gc of m.groundingChunks) {
      const webUri = gc?.web?.uri;
      if (webUri && isSafeHttpUrl(webUri) && !sourceMap.has(webUri)) {
        sourceMap.set(webUri, {
          title: gc.web?.title || extractDomain(webUri),
          url: webUri,
          domain: extractDomain(webUri),
        });
      }
      const mapUri = gc?.maps?.uri;
      if (mapUri && isSafeHttpUrl(mapUri) && !mapPlacesMap.has(mapUri)) {
        mapPlacesMap.set(mapUri, {
          title: gc.maps?.title || 'Google Maps Place',
          url: mapUri,
          snippet: gc.maps?.placeAnswerSources?.reviewSnippets?.[0]?.content,
        });
      }
    }
  }

  return {
    sources: Array.from(sourceMap.values()),
    searchQueries: Array.from(querySet),
    mapPlaces: Array.from(mapPlacesMap.values()),
  };
}

export function createGeminiAdapter(): ProviderAdapter {
  const getKey = () => {
    const key = process.env.GEMINI_API_KEY?.trim();
    if (!key || key === 'MY_GEMINI_API_KEY') return null;
    return key;
  };

  return {
    id: 'gemini',
    name: 'Google Gemini',
    isConfigured: () => getKey() !== null,
    execute: async (input: AdapterExecuteInput): Promise<AdapterExecuteOutput> => {
      const apiKey = getKey();
      if (!apiKey) {
        const err = new Error('API_KEY_INVALID: GEMINI_API_KEY missing') as Error & {
          status?: number;
        };
        err.status = 401;
        throw err;
      }

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const contents = input.messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: toGeminiParts(m),
      }));

      const tools: Array<Record<string, unknown>> = [];
      if (input.mapsEnabled) {
        tools.push({ googleMaps: {} });
      } else {
        if (input.researchEnabled) tools.push({ googleSearch: {} });
        if (input.urlContextEnabled) tools.push({ urlContext: {} });
      }

      const config: Record<string, unknown> = {
        systemInstruction: input.systemInstruction,
        abortSignal: input.signal,
      };

      if (input.model === 'gemini-4-hydrogen' && !input.responseSchema) {
        // Use LOW thinking level on interactive chat to keep latency predictable while preserving Gemini 4 quality
        config.thinkingConfig = {
          thinkingLevel: input.researchEnabled ? ThinkingLevel.MEDIUM : ThinkingLevel.LOW,
        };
      }

      if (tools.length > 0) {
        config.tools = tools;
      }

      if (input.mapsEnabled && input.coordinates) {
        config.toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: input.coordinates.latitude,
              longitude: input.coordinates.longitude,
            },
          },
        };
      }

      if (!input.mapsEnabled && input.responseMimeType) {
        config.responseMimeType = input.responseMimeType;
      }
      if (!input.mapsEnabled && input.responseSchema) {
        config.responseSchema = input.responseSchema;
      }

      if (input.stream) {
        const stream = await ai.models.generateContentStream({
          model: input.model,
          contents,
          config,
        });

        let text = '';
        const sourceMap = new Map<string, GroundingSourceItem>();
        const querySet = new Set<string>();
        const mapPlacesMap = new Map<string, { title: string; url: string; snippet?: string }>();

        for await (const chunk of stream) {
          if (input.signal.aborted) {
            const abortErr = new Error('Aborted by user');
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          if (chunk.text) {
            text += chunk.text;
            input.onDelta?.(chunk.text);
          }
          const extracted = extractGroundingMetadata(chunk.candidates?.[0]?.groundingMetadata);
          for (const s of extracted.sources) sourceMap.set(s.url, s);
          for (const q of extracted.searchQueries) querySet.add(q);
          for (const mp of extracted.mapPlaces) mapPlacesMap.set(mp.url, mp);
        }

        if (!text.trim()) {
          throw new Error('EMPTY_RESPONSE: Gemini stream completed with empty output');
        }

        return {
          text,
          sources: Array.from(sourceMap.values()),
          searchQueries: Array.from(querySet),
          mapPlaces: Array.from(mapPlacesMap.values()),
        };
      }

      const response = await ai.models.generateContent({
        model: input.model,
        contents,
        config,
      });

      const text = response.text ?? '';
      if (!text.trim()) {
        throw new Error('EMPTY_RESPONSE: Gemini returned empty output');
      }

      const extracted = extractGroundingMetadata(response.candidates?.[0]?.groundingMetadata);
      return {
        text,
        sources: extracted.sources,
        searchQueries: extracted.searchQueries,
        mapPlaces: extracted.mapPlaces,
      };
    },
  };
}

export function createOpenAICompatibleAdapter(
  providerId: 'openai' | 'openrouter'
): ProviderAdapter {
  const isOpenRouter = providerId === 'openrouter';
  const getApiKey = () => {
    const raw = isOpenRouter
      ? process.env.OPENROUTER_API_KEY?.trim()
      : process.env.OPENAI_API_KEY?.trim();
    return raw && raw.length > 8 ? raw : null;
  };
  const getEndpoint = () => {
    if (isOpenRouter) {
      return 'https://openrouter.ai/api/v1/chat/completions';
    }
    const base = (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');
    return `${base}/chat/completions`;
  };

  return {
    id: providerId,
    name: isOpenRouter ? 'OpenRouter' : 'OpenAI Compatible',
    isConfigured: () => getApiKey() !== null,
    execute: async (input: AdapterExecuteInput): Promise<AdapterExecuteOutput> => {
      const apiKey = getApiKey();
      if (!apiKey) {
        const err = new Error('API_KEY_INVALID: Provider key missing') as Error & {
          status?: number;
        };
        err.status = 401;
        throw err;
      }

      const formattedMessages = [
        { role: 'system', content: input.systemInstruction },
        ...input.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
      ];

      const res = await fetch(getEndpoint(), {
        method: 'POST',
        signal: input.signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: input.model,
          messages: formattedMessages,
          stream: false,
        }),
      });

      if (!res.ok) {
        const retryAfterHeader = res.headers.get('retry-after');
        const retryAfterSec = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const err = new Error(`Provider HTTP ${res.status}`) as Error & {
          status?: number;
          retryAfterMs?: number;
        };
        err.status = res.status;
        if (Number.isFinite(retryAfterSec) && retryAfterSec > 0) {
          err.retryAfterMs = retryAfterSec * 1000;
        }
        throw err;
      }

      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      if (!text.trim()) {
        throw new Error('EMPTY_RESPONSE: Provider returned empty output');
      }

      // Emit full response cleanly as delta when caller requested streaming
      if (input.stream) {
        input.onDelta?.(text);
      }

      return {
        text,
        sources: [],
        searchQueries: [],
        mapPlaces: [],
        tokenUsage: data.usage
          ? {
              promptTokens: data.usage.prompt_tokens,
              outputTokens: data.usage.completion_tokens,
              totalTokens: data.usage.total_tokens,
            }
          : undefined,
      };
    },
  };
}

export function createAnthropicAdapter(): ProviderAdapter {
  const getApiKey = () => {
    const raw = process.env.ANTHROPIC_API_KEY?.trim();
    return raw && raw.length > 8 ? raw : null;
  };

  return {
    id: 'anthropic',
    name: 'Anthropic Claude',
    isConfigured: () => getApiKey() !== null,
    execute: async (input: AdapterExecuteInput): Promise<AdapterExecuteOutput> => {
      const apiKey = getApiKey();
      if (!apiKey) {
        const err = new Error('API_KEY_INVALID: Anthropic key missing') as Error & {
          status?: number;
        };
        err.status = 401;
        throw err;
      }

      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: input.signal,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: input.model,
          max_tokens: 4096,
          system: input.systemInstruction,
          messages: input.messages.map((m) => ({
            role: m.role,
            content: m.content,
          })),
        }),
      });

      if (!res.ok) {
        const err = new Error(`Anthropic HTTP ${res.status}`) as Error & { status?: number };
        err.status = res.status;
        throw err;
      }

      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = (data.content || [])
        .filter((c) => c.type === 'text' && typeof c.text === 'string')
        .map((c) => c.text)
        .join('');

      if (!text.trim()) {
        throw new Error('EMPTY_RESPONSE: Anthropic returned empty output');
      }

      if (input.stream) {
        input.onDelta?.(text);
      }

      return {
        text,
        sources: [],
        searchQueries: [],
        mapPlaces: [],
      };
    },
  };
}
