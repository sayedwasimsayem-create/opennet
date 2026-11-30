import type {
  AttachmentItem,
  ChatMessage,
  Conversation,
  CyberEventLog,
  LanguagePref,
  ResearchReport,
} from '../types/opennet';

export const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB limit

const ALLOWED_IMAGE_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
]);

const ALLOWED_DOC_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/json',
  'text/html',
]);

const ALLOWED_CODE_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.go',
  '.rs',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.css',
  '.sql',
  '.yaml',
  '.yml',
  '.toml',
  '.sh',
  '.md',
  '.txt',
  '.csv',
  '.json',
  '.log',
]);

export function getTimeGreeting(hour: number, lang: LanguagePref): string {
  const normalizedHour = ((Math.floor(hour) % 24) + 24) % 24;
  if (lang === 'bn') {
    if (normalizedHour >= 5 && normalizedHour < 12) {
      return 'শুভ সকাল। আমি OPENNET।';
    }
    if (normalizedHour >= 12 && normalizedHour < 17) {
      return 'শুভ অপরাহ্ন। আমি OPENNET।';
    }
    if (normalizedHour >= 17 && normalizedHour < 21) {
      return 'শুভ সন্ধ্যা। আমি OPENNET।';
    }
    return 'শুভ রাত্রি। আমি OPENNET।';
  }

  if (normalizedHour >= 5 && normalizedHour < 12) {
    return 'Good morning. I am OPENNET.';
  }
  if (normalizedHour >= 12 && normalizedHour < 17) {
    return 'Good afternoon. I am OPENNET.';
  }
  if (normalizedHour >= 17 && normalizedHour < 22) {
    return 'Good evening. I am OPENNET.';
  }
  return 'Good night. I am OPENNET.';
}

export function isSafeExternalUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

export function validateAttachment(file: {
  name: string;
  size: number;
  type: string;
}): {
  valid: boolean;
  error?: string;
  category?: AttachmentItem['category'];
} {
  if (!file.name || file.size <= 0) {
    return { valid: false, error: 'Selected file is empty or invalid.' };
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return {
      valid: false,
      error: `File "${file.name}" exceeds the 8 MB upload limit.`,
    };
  }

  const lowerName = file.name.toLowerCase();
  const extIndex = lowerName.lastIndexOf('.');
  const ext = extIndex >= 0 ? lowerName.slice(extIndex) : '';

  if (ALLOWED_IMAGE_TYPES.has(file.type)) {
    return { valid: true, category: 'image' };
  }
  if (file.type === 'application/pdf' || ext === '.pdf') {
    return { valid: true, category: 'document' };
  }
  if (file.type === 'text/csv' || file.type === 'application/json' || ext === '.csv' || ext === '.json') {
    return { valid: true, category: 'data' };
  }
  if (ALLOWED_DOC_TYPES.has(file.type) || ALLOWED_CODE_EXTENSIONS.has(ext) || file.type.startsWith('text/')) {
    return { valid: true, category: 'code' };
  }

  return {
    valid: false,
    error: `Unsupported file type for "${file.name}". Supported: images (PNG/JPG/WEBP), PDF, text, CSV, JSON, and source code files.`,
  };
}

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371; // Earth radius in km
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function searchConversations(
  conversations: Conversation[],
  query: string
): Conversation[] {
  const q = query.trim().toLowerCase();
  if (!q) return conversations;
  return conversations.filter((conv) => {
    if (conv.title.toLowerCase().includes(q)) return true;
    return conv.messages.some((m) => m.content.toLowerCase().includes(q));
  });
}

export function renameConversationInList(
  conversations: Conversation[],
  id: string,
  newTitle: string
): Conversation[] {
  const clean = newTitle.trim();
  if (!clean) return conversations;
  return conversations.map((c) =>
    c.id === id ? { ...c, title: clean.slice(0, 80), updatedAt: Date.now() } : c
  );
}

export function deleteConversationFromList(
  conversations: Conversation[],
  id: string
): Conversation[] {
  return conversations.filter((c) => c.id !== id);
}

export function truncateMessagesForEdit(
  messages: ChatMessage[],
  messageId: string,
  newContent: string
): ChatMessage[] {
  const index = messages.findIndex((m) => m.id === messageId);
  if (index === -1) return messages;
  const target = messages[index];
  const updated: ChatMessage = {
    ...target,
    content: newContent.trim(),
    timestamp: Date.now(),
  };
  return [...messages.slice(0, index), updated];
}

export function prepareMessagesForRetry(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length === 0) return [];
  const last = messages[messages.length - 1];
  if (last.role === 'assistant' && (last.error || !last.content.trim())) {
    return messages.slice(0, -1);
  }
  return messages;
}

export function sanitizeClientErrorText(raw: string, lang: LanguagePref): string {
  const clean = (raw || '').trim();
  const looksTechnical =
    !clean ||
    /\b(503|502|504|500|429|401|403|ECONN|ETIMEDOUT|ENOTFOUND|TypeError|SyntaxError|FetchError|RESOURCE_EXHAUSTED|UNAVAILABLE|OVERLOADED)\b/i.test(
      clean
    ) ||
    /^(failed to fetch|networkerror|unexpected token|request failed)/i.test(clean) ||
    clean.startsWith('{') ||
    clean.startsWith('<') ||
    clean.includes('at ') ||
    clean.includes('AIza') ||
    clean.includes('sk-') ||
    clean.includes('Bearer ');

  if (!looksTechnical) {
    return clean;
  }

  return lang === 'bn'
    ? 'এই মুহূর্তে AI পরিষেবাগুলোর সঙ্গে সংযোগ স্থাপন করা যাচ্ছে না। তোমার প্রশ্নটি সংরক্ষিত আছে। পরে আবার চেষ্টা করতে পারবে।'
    : 'AI services are temporarily unavailable. Your question has been preserved.';
}

export function formatResearchReportMarkdown(report: ResearchReport): string {
  const lines: string[] = [];
  lines.push(`# OPENNET Research Report`);
  lines.push('');
  lines.push(`- **Research Question:** ${report.query}`);
  lines.push(`- **Mode:** ${report.mode}`);
  lines.push(`- **Confidence:** ${report.confidence.toUpperCase()} — ${report.confidenceReason}`);
  lines.push(`- **Generated:** ${new Date(report.createdAt).toISOString()}`);
  lines.push(`- **Live Search Status:** ${report.liveSearchAvailable ? 'Verified Web Grounding' : 'Unavailable / Offline Synthesis'}`);
  lines.push('');

  if (report.plan.length > 0) {
    lines.push('## Research Plan');
    report.plan.forEach((step, idx) => lines.push(`${idx + 1}. ${step}`));
    lines.push('');
  }

  if (report.verifiedFindings.length > 0) {
    lines.push('## Verified Findings');
    report.verifiedFindings.forEach((item) => lines.push(`- ${item}`));
    lines.push('');
  }

  if (report.contradictions.length > 0) {
    lines.push('## Disagreements & Contradictions');
    report.contradictions.forEach((item) => lines.push(`- ${item}`));
    lines.push('');
  }

  if (report.uncertainties.length > 0) {
    lines.push('## Uncertainties & Gaps');
    report.uncertainties.forEach((item) => lines.push(`- ${item}`));
    lines.push('');
  }

  lines.push('## Synthesis & Final Report');
  lines.push(report.finalReport);
  lines.push('');

  if (report.sources.length > 0) {
    lines.push('## Verified Sources');
    report.sources.forEach((src, idx) => {
      lines.push(`${idx + 1}. [${src.title || src.domain}](${src.url})`);
    });
    lines.push('');
  }

  return lines.join('\n');
}

export function parseDefensiveLogs(
  rawLog: string,
  options: { isSimulated?: boolean } = {}
): {
  events: CyberEventLog[];
  summary: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
    uniqueIps: string[];
  };
} {
  const lines = rawLog
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 200);

  const ipRegex = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
  const explicitPortRegex = /\b(?:port|dpt|dst_port|spt|src_port)\s*[:=]?\s*(\d{1,5})\b/i;
  const ipPortRegex = /\b(?:\d{1,3}\.){3}\d{1,3}:(\d{1,5})\b/;
  const tsRegex = /^(\d{4}-\d{2}-\d{2}[T\s]\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?|[A-Z][a-z]{2}\s+\d{1,2}\s+\d{2}:\d{2}:\d{2})/;

  const ipSet = new Set<string>();
  let critical = 0;
  let high = 0;
  let medium = 0;
  let low = 0;

  const events: CyberEventLog[] = lines.map((line, index) => {
    const lower = line.toLowerCase();
    const ipMatch = line.match(ipRegex);
    const sourceIp = ipMatch ? ipMatch[0] : 'internal';
    if (ipMatch) ipSet.add(ipMatch[0]);

    const portMatch = line.match(explicitPortRegex) ?? line.match(ipPortRegex);
    const parsedPort = portMatch ? Number(portMatch[1]) : null;
    const destinationPort =
      parsedPort !== null && parsedPort >= 1 && parsedPort <= 65535 ? parsedPort : null;

    const tsMatch = line.match(tsRegex);
    const timestamp = tsMatch ? tsMatch[1] : `Line ${index + 1}`;

    let severity: CyberEventLog['severity'] = 'low';
    let eventType = 'System Audit Notice';

    if (
      lower.includes('critical') ||
      lower.includes('ransomware') ||
      lower.includes('privilege escalation') ||
      lower.includes('unauthorized root') ||
      lower.includes('sql injection') ||
      lower.includes('rce')
    ) {
      severity = 'critical';
      eventType = 'Critical Security Alert';
      critical += 1;
    } else if (
      lower.includes('failed password') ||
      lower.includes('brute') ||
      lower.includes('denied') ||
      lower.includes('blocked') ||
      lower.includes('invalid user') ||
      lower.includes('403') ||
      lower.includes('401')
    ) {
      severity = 'high';
      eventType = 'Access Control / Auth Failure';
      high += 1;
    } else if (
      lower.includes('warn') ||
      lower.includes('timeout') ||
      lower.includes('scan') ||
      lower.includes('rate limit') ||
      lower.includes('429')
    ) {
      severity = 'medium';
      eventType = 'Anomaly / Rate Threshold';
      medium += 1;
    } else {
      low += 1;
    }

    let protocol = 'TCP';
    if (lower.includes('udp')) protocol = 'UDP';
    else if (lower.includes('icmp')) protocol = 'ICMP';
    else if (lower.includes('https')) protocol = 'HTTPS';
    else if (lower.includes('ssh')) protocol = 'SSH';

    return {
      id: `evt-${index + 1}`,
      timestamp,
      sourceIp,
      destinationPort,
      protocol,
      severity,
      eventType,
      rawLine: line,
      isSimulated: options.isSimulated,
    };
  });

  return {
    events,
    summary: {
      total: events.length,
      critical,
      high,
      medium,
      low,
      uniqueIps: Array.from(ipSet),
    },
  };
}
