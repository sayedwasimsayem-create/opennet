import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Image as ImageIcon,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  RefreshCw,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AttachmentItem,
  ChatMessage,
  Conversation,
  KnowledgeLevel,
  LanguagePref,
  OpennetSettings,
  RecoveryPhase,
} from '../types/opennet';
import {
  isSafeExternalUrl,
  prepareMessagesForRetry,
  sanitizeClientErrorText,
  truncateMessagesForEdit,
  validateAttachment,
} from '../utils/opennetLogic';
import { MarkdownRenderer } from './MarkdownRenderer';

interface ChatWorkspaceProps {
  conversation: Conversation;
  settings: OpennetSettings;
  onUpdateConversation: (updated: Conversation) => void;
  onUpdateSettings: (partial: Partial<OpennetSettings>) => void;
  pendingPrompt: string | null;
  onConsumePendingPrompt: () => void;
  onSuccessfulAiCall: () => void;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  conversation,
  settings,
  onUpdateConversation,
  onUpdateSettings,
  pendingPrompt,
  onConsumePendingPrompt,
  onSuccessfulAiCall,
}) => {
  const [input, setInput] = useState('');
  const [attachments, setAttachments] = useState<AttachmentItem[]>([]);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [recoveryState, setRecoveryState] = useState<{
    phase: RecoveryPhase;
    message: string;
    model?: string;
  } | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editingText, setEditingText] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [researchMode, setResearchMode] = useState(
    conversation.researchEnabled ?? settings.researchInChatByDefault
  );

  const abortRef = useRef<AbortController | null>(null);
  const inFlightRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const latestConvRef = useRef(conversation);
  latestConvRef.current = conversation;

  const speechRecognitionSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [conversation.messages.length, isStreaming]);

  useEffect(() => {
    if (pendingPrompt && pendingPrompt.trim()) {
      const promptToSend = pendingPrompt.trim();
      onConsumePendingPrompt();
      void sendMessageFlow(promptToSend, []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingPrompt]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop();
      if (ttsSupported) window.speechSynthesis.cancel();
    };
  }, [ttsSupported]);

  const readFileAsAttachment = (file: File): Promise<AttachmentItem> => {
    return new Promise((resolve, reject) => {
      const check = validateAttachment({
        name: file.name,
        size: file.size,
        type: file.type,
      });
      if (!check.valid || !check.category) {
        reject(new Error(check.error || 'Invalid file'));
        return;
      }

      const reader = new FileReader();
      if (check.category === 'image' || check.category === 'document') {
        reader.onload = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          resolve({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            mimeType: file.type || (check.category === 'document' ? 'application/pdf' : 'image/png'),
            size: file.size,
            category: check.category!,
            base64Data: base64,
          });
        };
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsDataURL(file);
      } else {
        reader.onload = () => {
          resolve({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: file.name,
            mimeType: file.type || 'text/plain',
            size: file.size,
            category: check.category!,
            textPreview: String(reader.result || ''),
          });
        };
        reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
        reader.readAsText(file);
      }
    });
  };

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError(null);
    const next: AttachmentItem[] = [];
    for (const file of Array.from(files).slice(0, 4)) {
      try {
        const item = await readFileAsAttachment(file);
        next.push(item);
      } catch (err) {
        setAttachmentError(err instanceof Error ? err.message : 'File upload failed.');
      }
    }
    if (next.length > 0) {
      setAttachments((prev) => [...prev, ...next].slice(0, 4));
    }
  };

  const streamAssistantResponse = async (historyMessages: ChatMessage[], activeTitle: string) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    const assistantMsgId = `msg-${Date.now()}-ai`;
    const placeholderAssistant: ChatMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      timestamp: Date.now(),
      model: settings.model,
      isStreaming: true,
    };

    const withPlaceholder: Conversation = {
      ...latestConvRef.current,
      title: activeTitle,
      updatedAt: Date.now(),
      researchEnabled: researchMode,
      messages: [...historyMessages, placeholderAssistant],
    };
    onUpdateConversation(withPlaceholder);

    const controller = new AbortController();
    abortRef.current = controller;
    setIsStreaming(true);
    setRecoveryState({
      phase: researchMode ? 'researching' : 'thinking',
      message: researchMode
        ? 'Searching and verifying relevant information...'
        : 'OPENNET is analyzing your request...',
    });

    let accumulatedText = '';
    let collectedSources: ChatMessage['sources'] = [];
    let collectedQueries: string[] = [];
    let resolvedModel = settings.model;
    let resolvedProvider = 'gemini';
    let wasRecovered = false;
    let streamError: string | undefined;
    let wasAborted = false;

    try {
      const response = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyMessages.map((m) => ({
            role: m.role,
            content: m.content,
            attachments: m.attachments,
          })),
          model: settings.model,
          knowledgeLevel: settings.knowledgeLevel,
          language: settings.language,
          researchEnabled: researchMode,
        }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(
          typeof errBody.error === 'string'
            ? errBody.error
            : `HTTP ${response.status}`
        );
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error('Streaming response body unavailable.');
      }

      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const chunk of lines) {
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data: '));
          if (!dataLine) continue;
          const jsonText = dataLine.slice(6).trim();
          if (!jsonText) continue;

          try {
            const evt = JSON.parse(jsonText);
            if (evt.type === 'status') {
              setRecoveryState({
                phase: evt.phase as RecoveryPhase,
                message: String(evt.message || ''),
                model: typeof evt.model === 'string' ? evt.model : undefined,
              });
            } else if (evt.type === 'reset') {
              accumulatedText = '';
              onUpdateConversation({
                ...withPlaceholder,
                updatedAt: Date.now(),
                messages: [
                  ...historyMessages,
                  { ...placeholderAssistant, content: '', isStreaming: true },
                ],
              });
            } else if (evt.type === 'delta' && typeof evt.text === 'string') {
              accumulatedText += evt.text;
              onUpdateConversation({
                ...withPlaceholder,
                updatedAt: Date.now(),
                messages: [
                  ...historyMessages,
                  {
                    ...placeholderAssistant,
                    content: accumulatedText,
                    isStreaming: true,
                  },
                ],
              });
            } else if (evt.type === 'done') {
              collectedSources = Array.isArray(evt.sources) ? evt.sources : [];
              collectedQueries = Array.isArray(evt.searchQueries) ? evt.searchQueries : [];
              if (typeof evt.model === 'string') resolvedModel = evt.model;
              if (typeof evt.provider === 'string') resolvedProvider = evt.provider;
              wasRecovered = Boolean(evt.recovered);
              onSuccessfulAiCall();
            } else if (evt.type === 'error') {
              streamError = sanitizeClientErrorText(
                String(evt.error || ''),
                settings.language
              );
            }
          } catch {
            // Ignore malformed SSE frame
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        wasAborted = true;
      } else {
        streamError = sanitizeClientErrorText(
          err instanceof Error ? err.message : '',
          settings.language
        );
      }
    } finally {
      inFlightRef.current = false;
      setIsStreaming(false);
      setRecoveryState(null);
      abortRef.current = null;

      if (!accumulatedText.trim() && !streamError && !wasAborted) {
        streamError = sanitizeClientErrorText('', settings.language);
      }

      const finalAssistant: ChatMessage = {
        ...placeholderAssistant,
        model: resolvedModel,
        provider: resolvedProvider,
        recovered: wasRecovered,
        content: accumulatedText || (wasAborted ? 'Generation stopped.' : ''),
        sources: collectedSources,
        searchQueries: collectedQueries,
        error: streamError,
        isStreaming: false,
      };
      onUpdateConversation({
        ...withPlaceholder,
        updatedAt: Date.now(),
        messages: [...historyMessages, finalAssistant],
      });
    }
  };

  const sendMessageFlow = async (textOverride?: string, attOverride?: AttachmentItem[]) => {
    const content = (textOverride !== undefined ? textOverride : input).trim();
    const msgAttachments = attOverride !== undefined ? attOverride : attachments;
    if (!content && msgAttachments.length === 0) return;
    if (isStreaming || inFlightRef.current) return;

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      content: content || 'Analyze attached files.',
      timestamp: Date.now(),
      attachments: msgAttachments.length > 0 ? msgAttachments : undefined,
    };

    const cleanedHistory = prepareMessagesForRetry(latestConvRef.current.messages);
    const nextMessages = [...cleanedHistory, userMsg];
    const nextTitle =
      cleanedHistory.length === 0 && content
        ? content.slice(0, 48) + (content.length > 48 ? '...' : '')
        : latestConvRef.current.title;

    if (textOverride === undefined) setInput('');
    if (attOverride === undefined) setAttachments([]);

    await streamAssistantResponse(nextMessages, nextTitle);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleRetryFailed = async () => {
    if (isStreaming || inFlightRef.current) return;
    const cleaned = prepareMessagesForRetry(conversation.messages);
    if (cleaned.length === 0) return;
    await streamAssistantResponse(cleaned, conversation.title);
  };

  const handleCancelFailedToDraft = () => {
    const msgs = [...conversation.messages];
    const last = msgs[msgs.length - 1];
    if (last && last.role === 'assistant' && last.error) {
      msgs.pop();
    }
    const lastUser = msgs[msgs.length - 1];
    if (lastUser && lastUser.role === 'user') {
      setInput(lastUser.content);
      if (lastUser.attachments && lastUser.attachments.length > 0) {
        setAttachments(lastUser.attachments);
      }
      msgs.pop();
    }
    onUpdateConversation({
      ...conversation,
      updatedAt: Date.now(),
      messages: msgs,
    });
  };

  const handleRegenerate = async () => {
    if (isStreaming || inFlightRef.current) return;
    const msgs = [...conversation.messages];
    if (msgs.length === 0) return;
    if (msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    if (msgs.length === 0) return;
    await streamAssistantResponse(msgs, conversation.title);
  };

  const handleEditSave = async (messageId: string) => {
    if (!editingText.trim() || isStreaming || inFlightRef.current) return;
    const truncated = truncateMessagesForEdit(conversation.messages, messageId, editingText);
    setEditingMsgId(null);
    setEditingText('');
    await streamAssistantResponse(truncated, conversation.title);
  };

  const handleContinue = async () => {
    if (isStreaming || inFlightRef.current) return;
    await sendMessageFlow('Please continue and expand on your previous answer.', []);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(id);
      setTimeout(() => setCopiedMsgId(null), 1600);
    } catch {
      // Clipboard error ignored
    }
  };

  const toggleVoiceInput = () => {
    if (!speechRecognitionSupported) return;
    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionInstance }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionInstance })
        .webkitSpeechRecognition;
    if (!SpeechRecCtor) return;

    const rec = new SpeechRecCtor();
    rec.lang = settings.language === 'bn' ? 'bn-BD' : 'en-US';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((r) => r[0]?.transcript || '')
        .join(' ')
        .trim();
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    recognitionRef.current = rec;
    setIsListening(true);
    rec.start();
  };

  const toggleSpeak = (msgId: string, text: string) => {
    if (!ttsSupported) return;
    if (speakingMsgId === msgId) {
      window.speechSynthesis.cancel();
      setSpeakingMsgId(null);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[#*`]/g, ''));
    utterance.rate = settings.voiceRate;
    utterance.lang = settings.language === 'bn' ? 'bn-BD' : 'en-US';
    utterance.onend = () => setSpeakingMsgId(null);
    utterance.onerror = () => setSpeakingMsgId(null);
    setSpeakingMsgId(msgId);
    window.speechSynthesis.speak(utterance);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-primary)]">
      {/* Contextual Controls Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setResearchMode((v) => !v)}
            aria-pressed={researchMode}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 font-medium transition-colors whitespace-nowrap ${
              researchMode
                ? 'border-[#C90020] bg-[#C90020]/15 text-[#FF303D]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Live Web Search: {researchMode ? 'On' : 'Off'}</span>
          </button>

          <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>Depth:</span>
            <select
              value={settings.knowledgeLevel}
              onChange={(e) =>
                onUpdateSettings({ knowledgeLevel: e.target.value as KnowledgeLevel })
              }
              aria-label="Explanation depth"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="simple">Simple</option>
              <option value="standard">Standard</option>
              <option value="technical">Technical</option>
              <option value="academic">Academic</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
            <span>Language:</span>
            <select
              value={settings.language}
              onChange={(e) => onUpdateSettings({ language: e.target.value as LanguagePref })}
              aria-label="Response language"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2 py-1 text-xs text-[var(--text-primary)] focus:border-[#C90020] focus:outline-none"
            >
              <option value="auto">Auto (EN / বাংলা)</option>
              <option value="en">English</option>
              <option value="bn">বাংলা (Bengali)</option>
            </select>
          </label>
        </div>

        <span className="font-mono text-[11px] text-[var(--text-secondary)] hidden sm:inline">
          Primary: {settings.model} · Auto-Fallback Ready
        </span>
      </div>

      {/* Messages Viewport */}
      <div className="flex-1 overflow-y-auto px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-6">
          {conversation.messages.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-6 sm:p-8 text-center space-y-4">
              <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
                OPENNET Conversation Engine
              </h2>
              <p className="mx-auto max-w-lg text-sm text-[var(--text-secondary)] leading-relaxed">
                Ask technical questions, upload images or documents, write code, solve equations, or
                enable Live Web Search for cited answers in English or বাংলা.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 text-left">
                {[
                  'Explain how TLS 1.3 handshakes protect data in simple language.',
                  'Write a TypeScript binary search implementation with complexity analysis.',
                  'সহজ ভাষায় কৃত্রিম বুদ্ধিমত্তা (AI) কীভাবে কাজ করে তা ব্যাখ্যা করো।',
                  'Compare Lithium-Iron-Phosphate (LFP) vs NMC batteries with a table.',
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => sendMessageFlow(sample, [])}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3 text-xs text-[var(--text-primary)] hover:border-[#C90020] transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            conversation.messages.map((msg, idx) => {
              const isUser = msg.role === 'user';
              const isLastAssistant =
                !isUser && idx === conversation.messages.length - 1;

              return (
                <article
                  key={msg.id}
                  className={`flex flex-col gap-2 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                    <span className="font-medium text-[var(--text-primary)]">
                      {isUser ? settings.userName || 'You' : 'OPENNET'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    {msg.model && !msg.error && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{msg.model}</span>
                      </>
                    )}
                    {msg.recovered && !msg.error && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-emerald-400">Auto-Recovered</span>
                      </>
                    )}
                  </div>

                  <div
                    className={`w-fit max-w-[92%] sm:max-w-[85%] rounded-2xl border px-4 py-3.5 ${
                      isUser
                        ? 'border-[#C90020]/40 bg-[#C90020]/10 text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)]'
                    }`}
                  >
                    {/* Attachments */}
                    {msg.attachments && msg.attachments.length > 0 && (
                      <div className="mb-3 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => (
                          <div
                            key={att.id}
                            className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-2.5 py-1.5 text-xs"
                          >
                            {att.category === 'image' && att.base64Data ? (
                              <img
                                src={`data:${att.mimeType};base64,${att.base64Data}`}
                                alt={att.name}
                                className="h-10 w-10 rounded object-cover"
                              />
                            ) : (
                              <FileText className="h-4 w-4 text-[#FF303D]" />
                            )}
                            <span className="max-w-[140px] truncate">{att.name}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Message Body or Inline Editor */}
                    {editingMsgId === msg.id ? (
                      <div className="space-y-2 min-w-[260px]">
                        <textarea
                          value={editingText}
                          onChange={(e) => setEditingText(e.target.value)}
                          rows={3}
                          aria-label="Edit user prompt"
                          className="w-full rounded-lg border border-[#C90020] bg-[var(--bg-primary)] p-2.5 text-sm text-[var(--text-primary)] focus:outline-none"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-xs"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEditSave(msg.id)}
                            className="rounded-lg bg-[#C90020] px-3 py-1 text-xs font-medium text-[#F5F5F5]"
                          >
                            Save & Resend
                          </button>
                        </div>
                      </div>
                    ) : isUser ? (
                      <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.content}</p>
                    ) : (
                      <>
                        {msg.content ? (
                          <MarkdownRenderer content={msg.content} />
                        ) : msg.isStreaming ? (
                          <div
                            data-testid="recovery-status-banner"
                            className="flex items-center gap-2.5 text-xs text-[var(--text-primary)]"
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                recoveryState?.phase === 'recovering' ||
                                recoveryState?.phase === 'switching_model'
                                  ? 'bg-[#FF303D]'
                                  : 'bg-[#C90020]'
                              }`}
                            />
                            <span>
                              {recoveryState?.message || 'OPENNET is analyzing your request...'}
                            </span>
                          </div>
                        ) : null}

                        {msg.error && (
                          <div
                            data-testid="recovery-failed-card"
                            className="space-y-3 rounded-xl border border-[#C90020]/50 bg-[#0A0A0A] p-3.5 text-xs text-[#F5F5F5]"
                          >
                            <div className="flex items-start gap-2.5">
                              <AlertCircle className="h-4 w-4 shrink-0 text-[#FF303D] mt-0.5" />
                              <div className="space-y-1">
                                <p className="font-medium text-[#F5F5F5]">{msg.error}</p>
                                <p className="text-[11px] text-[#999999]">
                                  Your question and context remain preserved. Retry safely without
                                  retyping.
                                </p>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleRetryFailed()}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[#C90020] px-3 py-1.5 text-xs font-medium text-[#F5F5F5] hover:bg-[#FF303D] transition-colors"
                              >
                                <RotateCcw className="h-3.5 w-3.5" />
                                <span>Retry</span>
                              </button>
                              <button
                                type="button"
                                onClick={handleCancelFailedToDraft}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#292929] bg-[#151515] px-3 py-1.5 text-xs font-medium text-[#999999] hover:text-[#F5F5F5] transition-colors"
                              >
                                <span>Cancel & Edit Prompt</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Grounding Sources */}
                        {msg.sources && msg.sources.length > 0 && (
                          <div className="mt-4 border-t border-[var(--border-subtle)] pt-3 space-y-2">
                            <p className="text-xs font-medium text-[var(--text-secondary)]">
                              Verified Web Sources ({msg.sources.length})
                            </p>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              {msg.sources.map((src) =>
                                isSafeExternalUrl(src.url) ? (
                                  <a
                                    key={src.url}
                                    href={src.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-3 py-2 text-xs hover:border-[#C90020] transition-colors"
                                  >
                                    <span className="truncate font-medium text-[var(--text-primary)]">
                                      {src.title}
                                    </span>
                                    <span className="inline-flex items-center gap-1 text-[11px] text-[#999999] shrink-0">
                                      {src.domain}
                                      <ExternalLink className="h-3 w-3 text-[#FF303D]" />
                                    </span>
                                  </a>
                                ) : null
                              )}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {/* Message Action Controls */}
                  {editingMsgId !== msg.id && !msg.isStreaming && !msg.error && (
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-secondary)]">
                      {msg.content && (
                        <button
                          type="button"
                          onClick={() => handleCopyMessage(msg.id, msg.content)}
                          aria-label="Copy message"
                          className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)]"
                        >
                          {copiedMsgId === msg.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#FF303D]" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      )}

                      {isUser && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMsgId(msg.id);
                            setEditingText(msg.content);
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      )}

                      {!isUser && ttsSupported && msg.content && (
                        <button
                          type="button"
                          onClick={() => toggleSpeak(msg.id, msg.content)}
                          className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)]"
                        >
                          {speakingMsgId === msg.id ? (
                            <>
                              <VolumeX className="h-3.5 w-3.5 text-[#FF303D]" />
                              <span>Stop Audio</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3.5 w-3.5" />
                              <span>Listen</span>
                            </>
                          )}
                        </button>
                      )}

                      {isLastAssistant && msg.content && (
                        <>
                          <button
                            type="button"
                            onClick={handleRegenerate}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)]"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Regenerate</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleContinue}
                            className="inline-flex items-center gap-1 rounded px-2 py-1 hover:bg-[var(--bg-panel)] hover:text-[var(--text-primary)]"
                          >
                            <span>Continue</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Intelligent Composer */}
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-secondary)] px-4 py-3 mb-14 lg:mb-0">
        <div className="mx-auto max-w-3xl space-y-2">
          {attachmentError && (
            <div className="flex items-center justify-between rounded-lg border border-[#FF303D]/50 bg-[#C90020]/15 px-3 py-2 text-xs text-[#FF303D]">
              <span>{attachmentError}</span>
              <button
                type="button"
                onClick={() => setAttachmentError(null)}
                aria-label="Dismiss file error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {attachments.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-2.5 py-1 text-xs"
                >
                  {att.category === 'image' ? (
                    <ImageIcon className="h-3.5 w-3.5 text-[#FF303D]" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 text-[#FF303D]" />
                  )}
                  <span className="max-w-[160px] truncate">{att.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((a) => a.id !== att.id))
                    }
                    aria-label={`Remove ${att.name}`}
                    className="text-[var(--text-secondary)] hover:text-[#FF303D]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessageFlow();
            }}
            className="flex items-end gap-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-2 focus-within:border-[#C90020]"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.py,.log"
              onChange={(e) => {
                void handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach image, PDF, or code file"
              title="Attach image, PDF, or code file (max 8 MB)"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]"
            >
              <Paperclip className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={toggleVoiceInput}
              disabled={!speechRecognitionSupported}
              aria-label={
                speechRecognitionSupported
                  ? isListening
                    ? 'Stop voice input'
                    : 'Start voice input'
                  : 'Voice input unavailable in this browser'
              }
              title={
                speechRecognitionSupported
                  ? isListening
                    ? 'Listening... Click to stop'
                    : 'Voice input'
                  : 'Voice input not supported in this browser'
              }
              className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl transition-colors ${
                !speechRecognitionSupported
                  ? 'opacity-40 cursor-not-allowed text-[var(--text-secondary)]'
                  : isListening
                    ? 'bg-[#C90020] text-[#F5F5F5]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>

            <label htmlFor="chat-composer-input" className="sr-only">
              Message OPENNET
            </label>
            <textarea
              id="chat-composer-input"
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void sendMessageFlow();
                }
              }}
              placeholder="Message OPENNET..."
              className="max-h-36 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm leading-snug text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:outline-none"
            />

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStop}
                aria-label="Stop generation"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#292929] px-3.5 text-xs font-medium text-[#F5F5F5] hover:bg-[#C90020] transition-colors"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && attachments.length === 0}
                aria-label="Send message"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl bg-[#C90020] px-3.5 text-sm font-medium text-[#F5F5F5] hover:bg-[#FF303D] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
