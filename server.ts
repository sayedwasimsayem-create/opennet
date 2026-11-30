import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Type } from '@google/genai';
import { loadGatewayConfig } from './server/ai/config';
import {
  createAnthropicAdapter,
  createGeminiAdapter,
  createOpenAICompatibleAdapter,
} from './server/ai/adapters';
import { OpennetAiGateway } from './server/ai/recoveryEngine';
import type { IncomingMessage } from './server/ai/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ALLOWED_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
const DEFAULT_MODEL = 'gemini-4-hydrogen';

const STARTED_AT = Date.now();
let lastSuccessfulRequestAt: string | null = null;

const gatewayConfig = loadGatewayConfig();
const aiGateway = new OpennetAiGateway({
  config: gatewayConfig,
  adapters: [
    createGeminiAdapter(),
    createOpenAICompatibleAdapter('openai'),
    createOpenAICompatibleAdapter('openrouter'),
    createAnthropicAdapter(),
  ],
});

function sanitizeModel(model: unknown): string {
  if (typeof model === 'string' && ALLOWED_MODELS.has(model)) {
    return model;
  }
  return gatewayConfig.primaryModel || DEFAULT_MODEL;
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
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

interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();

function rateLimitApi(req: Request, res: Response, next: NextFunction): void {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  const now = Date.now();
  const bucket = rateBuckets.get(ip);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    next();
    return;
  }
  if (bucket.count >= 60) {
    res.status(429).json({
      error: 'Too many requests in a short window. Please wait a moment before trying again.',
    });
    return;
  }
  bucket.count += 1;
  next();
}

function buildSystemInstruction(opts: {
  knowledgeLevel?: string;
  language?: string;
  researchEnabled?: boolean;
}): string {
  const depthMap: Record<string, string> = {
    simple:
      'Adapt explanations for a beginner or student: use clear, accessible plain language, everyday analogies, and step-by-step clarity without sacrificing factual accuracy.',
    standard:
      'Provide clear, well-structured, balanced explanations suitable for an informed general or professional audience.',
    technical:
      'Use precise engineering and scientific terminology, concrete architectures, formulas, and implementation-grade detail.',
    academic:
      'Use rigorous academic framing, explicit epistemological distinctions between established evidence, interpretation, and open questions.',
  };
  const langMap: Record<string, string> = {
    bn: 'Respond in natural, fluent Bengali (বাংলা), keeping code identifiers and standard technical terms accurate.',
    en: 'Respond in clear English.',
    auto: 'Respond in the same language the user writes in (fluently supporting both English and Bengali / বাংলা).',
  };

  const depthRule = depthMap[opts.knowledgeLevel || 'standard'] || depthMap.standard;
  const langRule = langMap[opts.language || 'auto'] || langMap.auto;
  const searchRule = opts.researchEnabled
    ? 'Live Google Search grounding is enabled for this turn. Base factual claims on retrieved results, cite sources accurately, and never fabricate URLs, dates, or quotes.'
    : 'Never fabricate URLs, citations, search results, or tool outputs. If live data is needed and search is not enabled, clearly tell the user.';

  return [
    'You are OPENNET, a universal artificial intelligence assistant, research intelligence platform, and defensive cybersecurity advisor created by Mohammad Saeed Wasim.',
    'Core principle: Intelligence Without Boundaries — prioritize accuracy, clarity, transparency, and practical utility.',
    depthRule,
    langRule,
    searchRule,
    'Use clean Markdown formatting, LaTeX math ($...$ / $$...$$) where helpful, and fenced code blocks with language tags.',
  ].join(' ');
}

async function startServer() {
  const app = express();

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '12mb' }));
  app.use('/api', rateLimitApi);

  app.get('/api/health', (_req, res) => {
    const aiConfigured = aiGateway.isAnyProviderConfigured();
    const providers = aiGateway.getHealthSnapshot();
    const geminiReady = providers.some((p) => p.provider === 'gemini' && p.configured);

    res.json({
      status: aiConfigured ? 'ready' : 'degraded',
      aiConfigured,
      defaultModel: gatewayConfig.primaryModel || DEFAULT_MODEL,
      availableModels: [
        {
          id: 'gemini-4-hydrogen',
          label: 'Gemini 4 Hydrogen',
          description: 'Balanced high-speed intelligence & web grounding',
        },
        {
          id: 'gemini-3.1-flash-lite',
          label: 'Gemini 3.1 Flash Lite',
          description: 'Low-latency mode for slower networks & automatic backup',
        },
      ],
      capabilities: {
        webSearch: geminiReady && gatewayConfig.researchEnabled,
        mapsGrounding: geminiReady,
        urlContext: geminiReady,
        multimodal: geminiReady,
      },
      serverUptimeSec: Math.floor((Date.now() - STARTED_AT) / 1000),
      checkedAt: new Date().toISOString(),
      lastSuccessfulRequestAt,
    });
  });

  app.get('/api/diagnostics', (_req, res) => {
    res.json({
      config: {
        routerEnabled: gatewayConfig.routerEnabled,
        primaryProvider: gatewayConfig.primaryProvider,
        primaryModel: gatewayConfig.primaryModel,
        fallbackEnabled: gatewayConfig.fallbackEnabled,
        retryMaxAttempts: gatewayConfig.retryMaxAttempts,
        timeoutSeconds: Math.round(gatewayConfig.timeoutMs / 1000),
        circuitBreakerEnabled: gatewayConfig.circuitBreakerEnabled,
        streamingEnabled: gatewayConfig.streamingEnabled,
        fallbackProviders: gatewayConfig.fallbackProviders,
      },
      providers: aiGateway.getHealthSnapshot(),
      recentLogs: aiGateway.getStructuredLogs().slice(0, 30),
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/chat/stream', async (req, res) => {
    const { messages, model, knowledgeLevel, language, researchEnabled } = req.body ?? {};
    if (!Array.isArray(messages) || messages.length === 0) {
      res.status(400).json({ error: 'Please enter a message before sending.' });
      return;
    }

    const selectedModel = sanitizeModel(model);
    const incomingMessages = (messages as IncomingMessage[]).map((m) => ({
      role: m.role === 'assistant' ? ('assistant' as const) : ('user' as const),
      content: typeof m.content === 'string' ? m.content : '',
      attachments: Array.isArray(m.attachments) ? m.attachments : undefined,
    }));

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');

    const abortController = new AbortController();
    let clientClosed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientClosed = true;
        abortController.abort();
      }
    });

    const sendEvent = (payload: Record<string, unknown>) => {
      if (!clientClosed && !res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    const result = await aiGateway.executeWithRecovery({
      messages: incomingMessages,
      preferredModel: selectedModel,
      language: typeof language === 'string' ? language : 'auto',
      researchEnabled: Boolean(researchEnabled),
      systemInstruction: buildSystemInstruction({
        knowledgeLevel,
        language,
        researchEnabled: Boolean(researchEnabled),
      }),
      stream: gatewayConfig.streamingEnabled,
      signal: abortController.signal,
      onStatus: (phase, message, detail) => {
        sendEvent({
          type: 'status',
          phase,
          message,
          provider: detail?.provider,
          model: detail?.model,
        });
      },
      onReset: () => {
        sendEvent({ type: 'reset' });
      },
      onDelta: (text) => {
        sendEvent({ type: 'delta', text });
      },
    });

    if (clientClosed) return;

    if (result.ok && result.output) {
      lastSuccessfulRequestAt = new Date().toISOString();
      sendEvent({
        type: 'done',
        requestId: result.requestId,
        provider: result.provider,
        model: result.model,
        recovered: result.recovered,
        retryCount: result.retryCount,
        fallbackAttempts: result.fallbackAttempts,
        sources: result.output.sources,
        searchQueries: result.output.searchQueries,
      });
    } else {
      sendEvent({
        type: 'error',
        requestId: result.requestId,
        failureCategory: result.failureCategory,
        error:
          result.userErrorMessage ||
          'AI services are temporarily unavailable. Your question has been preserved.',
      });
    }
    res.end();
  });

  app.post('/api/research', async (req, res) => {
    const { query, mode, language, urls } = req.body ?? {};

    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'A research question is required.' });
      return;
    }

    const cleanQuery = query.trim().slice(0, 2000);
    const validUrls: string[] = Array.isArray(urls)
      ? urls
          .filter((u): u is string => typeof u === 'string' && isSafeHttpUrl(u.trim()))
          .slice(0, 5)
      : [];

    const modeDescriptions: Record<string, string> = {
      quick: 'Quick Research: concise, verified factual briefing with key citations.',
      deep: 'Deep Research: exhaustive multi-angle investigation comparing primary and secondary sources.',
      academic: 'Academic Research: scholarly rigor, methodology awareness, and empirical caveats.',
      technical: 'Technical Research: architecture, specifications, benchmarks, and engineering trade-offs.',
      comparative: 'Comparative Analysis: structured side-by-side comparison of alternatives, pros, and cons.',
      literature: 'Literature Review: synthesis of key publications, consensus, and research gaps.',
      verification: 'Fact Verification: claim-by-claim verification separating confirmed facts from unverified claims.',
    };

    const modePrompt = modeDescriptions[String(mode || 'deep')] || modeDescriptions.deep;
    const langInstruction =
      language === 'bn'
        ? 'Write all prose fields in clear Bengali (বাংলা).'
        : 'Write all prose fields in clear English.';

    const urlBlock =
      validUrls.length > 0
        ? `\nUser-provided reference URLs to inspect:\n${validUrls.join('\n')}`
        : '';

    const result = await aiGateway.executeWithRecovery({
      messages: [
        {
          role: 'user',
          content: `Conduct live web research for the following question.\nMode: ${modePrompt}\n${langInstruction}\n\nQuestion: ${cleanQuery}${urlBlock}`,
        },
      ],
      language: language === 'bn' ? 'bn' : 'en',
      researchEnabled: true,
      urlContextEnabled: validUrls.length > 0,
      stream: false,
      systemInstruction:
        'You are OPENNET Research Engine. Use Google Search grounding to gather real current evidence. Distinguish strictly between verified findings, contradictions across sources, and remaining uncertainties. Never invent citations or claim certainty without evidence.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          plan: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3 to 5 concise research steps taken.',
          },
          verifiedFindings: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Key facts supported by retrieved sources.',
          },
          contradictions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Disagreements or differing estimates across sources, if any.',
          },
          uncertainties: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: 'Gaps, unverified claims, or limitations in current evidence.',
          },
          confidence: {
            type: Type.STRING,
            description: 'One of: high, medium, low, insufficient',
          },
          confidenceReason: {
            type: Type.STRING,
            description: 'Brief explanation for the confidence rating.',
          },
          finalReport: {
            type: Type.STRING,
            description: 'Comprehensive structured Markdown synthesis report.',
          },
        },
        required: [
          'plan',
          'verifiedFindings',
          'contradictions',
          'uncertainties',
          'confidence',
          'confidenceReason',
          'finalReport',
        ],
      },
    });

    if (!result.ok || !result.output) {
      res.status(502).json({
        error:
          result.userErrorMessage ||
          'Live research services are temporarily unavailable. Your query has been preserved.',
      });
      return;
    }

    lastSuccessfulRequestAt = new Date().toISOString();

    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(result.output.text);
    } catch {
      parsed = {
        plan: ['Retrieved information via fallback AI engine'],
        verifiedFindings: [],
        contradictions: [],
        uncertainties: ['Structured JSON formatting was bypassed during provider fallback.'],
        confidence: result.output.sources.length > 0 ? 'medium' : 'low',
        confidenceReason: 'Fallback prose synthesis returned cleanly.',
        finalReport: result.output.text,
      };
    }

    const sources = result.output.sources;
    const searchQueries = result.output.searchQueries;
    const validConfidence = ['high', 'medium', 'low', 'insufficient'].includes(
      String(parsed.confidence || '').toLowerCase()
    )
      ? String(parsed.confidence).toLowerCase()
      : sources.length > 0
        ? 'medium'
        : 'insufficient';

    res.json({
      id: `res-${Date.now()}`,
      query: cleanQuery,
      mode: mode || 'deep',
      createdAt: Date.now(),
      plan: Array.isArray(parsed.plan) ? parsed.plan : [],
      verifiedFindings: Array.isArray(parsed.verifiedFindings) ? parsed.verifiedFindings : [],
      contradictions: Array.isArray(parsed.contradictions) ? parsed.contradictions : [],
      uncertainties: Array.isArray(parsed.uncertainties) ? parsed.uncertainties : [],
      confidence: validConfidence,
      confidenceReason:
        typeof parsed.confidenceReason === 'string'
          ? parsed.confidenceReason
          : 'Based on retrieved web grounding.',
      finalReport:
        typeof parsed.finalReport === 'string' ? parsed.finalReport : result.output.text,
      sources,
      searchQueries,
      liveSearchAvailable: sources.length > 0 || searchQueries.length > 0,
      modelUsed: result.model,
      recovered: result.recovered,
      notice:
        sources.length === 0
          ? 'Synthesis completed, though no external web citations were returned for this query.'
          : result.recovered
            ? `Completed automatically via backup engine (${result.model}).`
            : undefined,
    });
  });

  app.post('/api/maps/search', async (req, res) => {
    const { query, latitude, longitude } = req.body ?? {};

    if (!query || typeof query !== 'string' || !query.trim()) {
      res.status(400).json({ error: 'Location or place query is required.' });
      return;
    }

    const hasCoords =
      typeof latitude === 'number' &&
      typeof longitude === 'number' &&
      Number.isFinite(latitude) &&
      Number.isFinite(longitude) &&
      latitude >= -90 &&
      latitude <= 90 &&
      longitude >= -180 &&
      longitude <= 180;

    const result = await aiGateway.executeWithRecovery({
      messages: [{ role: 'user', content: query.trim().slice(0, 1000) }],
      systemInstruction: 'You are OPENNET Location Intelligence. Provide accurate place and routing guidance.',
      mapsEnabled: true,
      coordinates: hasCoords ? { latitude, longitude } : null,
      stream: false,
    });

    if (!result.ok || !result.output) {
      res.status(502).json({
        error:
          result.userErrorMessage ||
          'Location intelligence is temporarily unavailable. Please try again shortly.',
      });
      return;
    }

    lastSuccessfulRequestAt = new Date().toISOString();
    res.json({
      query: query.trim(),
      summary: result.output.text,
      places: result.output.mapPlaces,
      usedCoordinates: hasCoords ? { latitude, longitude } : null,
    });
  });

  app.post('/api/video/search', async (req, res) => {
    const { query, videoUrl, transcript } = req.body ?? {};

    const cleanQuery = typeof query === 'string' ? query.trim().slice(0, 1000) : '';
    const cleanUrl =
      typeof videoUrl === 'string' && isSafeHttpUrl(videoUrl.trim()) ? videoUrl.trim() : '';
    const cleanTranscript =
      typeof transcript === 'string' ? transcript.trim().slice(0, 24000) : '';

    if (!cleanQuery && !cleanUrl && !cleanTranscript) {
      res.status(400).json({ error: 'Provide a search query, video URL, or transcript text.' });
      return;
    }

    if (cleanTranscript || cleanUrl) {
      const promptParts: string[] = [];
      if (cleanUrl) promptParts.push(`Inspect accessible metadata/page context at: ${cleanUrl}`);
      if (cleanTranscript) promptParts.push(`Provided transcript/notes:\n${cleanTranscript}`);
      if (cleanQuery) promptParts.push(`Focus question: ${cleanQuery}`);

      const result = await aiGateway.executeWithRecovery({
        messages: [{ role: 'user', content: promptParts.join('\n\n') }],
        systemInstruction:
          'You are OPENNET Video Intelligence. Summarize key concepts, timeline themes, and takeaways strictly from the provided transcript or accessible URL page context. If a video stream itself cannot be directly watched or lacks a transcript, state that honestly.',
        urlContextEnabled: Boolean(cleanUrl),
        stream: false,
      });

      if (!result.ok || !result.output) {
        res.status(502).json({
          error:
            result.userErrorMessage ||
            'Video intelligence is temporarily unavailable. Please try again shortly.',
        });
        return;
      }

      lastSuccessfulRequestAt = new Date().toISOString();
      res.json({
        query: cleanQuery || cleanUrl || 'Transcript Analysis',
        analysis: result.output.text,
        videos: [],
        transcriptAnalyzed: Boolean(cleanTranscript),
        disclosure: cleanTranscript
          ? 'Analysis generated directly from the transcript you provided.'
          : 'Analysis generated from accessible web page context at the provided URL (direct media frame playback is not performed).',
      });
      return;
    }

    const result = await aiGateway.executeWithRecovery({
      messages: [
        {
          role: 'user',
          content: `Find relevant educational, technical, or documentary videos on YouTube or public video platforms for: "${cleanQuery}". Summarize what each discovered video covers based strictly on search results.`,
        },
      ],
      systemInstruction:
        'You are OPENNET Video Discovery. Search for real public videos and summarize only what is confirmed in search results. Never claim to have watched video frames.',
      researchEnabled: true,
      stream: false,
    });

    if (!result.ok || !result.output) {
      res.status(502).json({
        error:
          result.userErrorMessage ||
          'Video discovery is temporarily unavailable. Please try again shortly.',
      });
      return;
    }

    lastSuccessfulRequestAt = new Date().toISOString();
    const videos = result.output.sources.map((src) => ({
      title: src.title,
      channel:
        src.domain.includes('youtube') || src.domain.includes('youtu.be')
          ? 'YouTube'
          : src.domain,
      url: src.url,
      domain: src.domain,
      summary:
        'Discovered via live web search grounding. Open link or paste transcript for deep concept extraction.',
    }));

    res.json({
      query: cleanQuery,
      analysis: result.output.text,
      videos,
      transcriptAnalyzed: false,
      disclosure:
        'Video discovery uses live web search grounding. Paste a video transcript above for full concept-by-concept analysis.',
    });
  });

  app.post('/api/cyber/analyze', async (req, res) => {
    const { logs, authorized } = req.body ?? {};

    if (authorized !== true) {
      res.status(403).json({
        error: 'Explicit authorization confirmation is required before analyzing security logs.',
      });
      return;
    }

    if (!logs || typeof logs !== 'string' || !logs.trim()) {
      res.status(400).json({ error: 'Security log content is required for defensive analysis.' });
      return;
    }

    const result = await aiGateway.executeWithRecovery({
      messages: [
        {
          role: 'user',
          content: `Perform a defensive cybersecurity assessment on the following authorized system/network logs. Identify incident patterns, suspicious behaviors, potential misconfigurations, and concrete defensive hardening recommendations.\n\nLogs:\n${logs.trim().slice(0, 20000)}`,
        },
      ],
      systemInstruction:
        'You are OPENNET Cyber Defense Analyst. Strictly defensive security only: detection, triage, firewall hardening, incident response, and audit reporting. Never provide offensive exploit payloads.',
      stream: false,
    });

    if (!result.ok || !result.output) {
      res.status(502).json({
        error:
          result.userErrorMessage ||
          'AI log triage is temporarily unavailable. Deterministic local log classification remains active.',
      });
      return;
    }

    lastSuccessfulRequestAt = new Date().toISOString();
    res.json({
      analysis: result.output.text,
      modelUsed: result.model,
      recovered: result.recovered,
      analyzedAt: new Date().toISOString(),
    });
  });

  // Vite dev middleware or static dist serving
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OPENNET server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OPENNET server:', err);
  process.exit(1);
});
