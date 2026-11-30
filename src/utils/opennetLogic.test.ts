import test from 'node:test';
import assert from 'node:assert/strict';
import {
  deleteConversationFromList,
  formatResearchReportMarkdown,
  getTimeGreeting,
  haversineDistanceKm,
  isSafeExternalUrl,
  parseDefensiveLogs,
  prepareMessagesForRetry,
  renameConversationInList,
  sanitizeClientErrorText,
  searchConversations,
  truncateMessagesForEdit,
  validateAttachment,
} from './opennetLogic';
import type { Conversation, ResearchReport } from '../types/opennet';

test('getTimeGreeting returns localized time-aware greeting', () => {
  assert.equal(getTimeGreeting(9, 'en'), 'Good morning. I am OPENNET.');
  assert.equal(getTimeGreeting(14, 'en'), 'Good afternoon. I am OPENNET.');
  assert.equal(getTimeGreeting(19, 'en'), 'Good evening. I am OPENNET.');
  assert.equal(getTimeGreeting(2, 'en'), 'Good night. I am OPENNET.');
  assert.equal(getTimeGreeting(19, 'bn'), 'শুভ সন্ধ্যা। আমি OPENNET।');
});

test('isSafeExternalUrl blocks dangerous schemes and permits http/https', () => {
  assert.equal(isSafeExternalUrl('https://example.com/research'), true);
  assert.equal(isSafeExternalUrl('http://localhost:3000'), true);
  assert.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  assert.equal(isSafeExternalUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeExternalUrl('not-a-url'), false);
});

test('validateAttachment enforces size limits and allowed formats', () => {
  assert.deepEqual(
    validateAttachment({ name: 'diagram.png', size: 1024, type: 'image/png' }),
    { valid: true, category: 'image' }
  );
  assert.deepEqual(
    validateAttachment({ name: 'paper.pdf', size: 2048, type: 'application/pdf' }),
    { valid: true, category: 'document' }
  );
  assert.deepEqual(
    validateAttachment({ name: 'app.ts', size: 512, type: '' }),
    { valid: true, category: 'code' }
  );

  const oversized = validateAttachment({
    name: 'huge.png',
    size: 10 * 1024 * 1024,
    type: 'image/png',
  });
  assert.equal(oversized.valid, false);

  const executable = validateAttachment({
    name: 'payload.exe',
    size: 1024,
    type: 'application/x-msdownload',
  });
  assert.equal(executable.valid, false);
});

test('haversineDistanceKm calculates accurate great-circle distance', () => {
  // Dhaka (23.8103, 90.4125) to Chattogram (22.3569, 91.7832) ~ 214 km
  const km = haversineDistanceKm(23.8103, 90.4125, 22.3569, 91.7832);
  assert.ok(km > 205 && km < 225, `Expected ~214km, got ${km}`);
  assert.equal(haversineDistanceKm(0, 0, 0, 0), 0);
});

test('conversation list search, rename, delete, and edit truncation', () => {
  const sample: Conversation[] = [
    {
      id: 'c1',
      title: 'Quantum Computing Notes',
      createdAt: 1,
      updatedAt: 1,
      messages: [
        { id: 'm1', role: 'user', content: 'Explain qubits', timestamp: 1 },
        { id: 'm2', role: 'assistant', content: 'A qubit uses superposition.', timestamp: 2 },
      ],
    },
    {
      id: 'c2',
      title: 'Firewall Hardening',
      createdAt: 3,
      updatedAt: 3,
      messages: [{ id: 'm3', role: 'user', content: 'Check port 22 rules', timestamp: 3 }],
    },
  ];

  assert.equal(searchConversations(sample, 'superposition').length, 1);
  assert.equal(searchConversations(sample, 'firewall')[0].id, 'c2');

  const renamed = renameConversationInList(sample, 'c1', 'Qubit Deep Dive');
  assert.equal(renamed[0].title, 'Qubit Deep Dive');

  const truncated = truncateMessagesForEdit(sample[0].messages, 'm1', 'Explain entanglement');
  assert.equal(truncated.length, 1);
  assert.equal(truncated[0].content, 'Explain entanglement');

  const deleted = deleteConversationFromList(sample, 'c1');
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].id, 'c2');
});

test('parseDefensiveLogs classifies severities and extracts unique IPs', () => {
  const raw = [
    '2026-11-30T01:12:00Z sshd[1201]: Failed password for invalid user admin from 203.0.113.45 port 22 ssh2',
    '2026-11-30T01:13:02Z waf: CRITICAL SQL injection attempt blocked from 198.51.100.12 port 443',
    '2026-11-30T01:14:10Z nginx: rate limit warning 429 from 203.0.113.45',
    '2026-11-30T01:15:00Z systemd: Health check completed successfully',
  ].join('\n');

  const result = parseDefensiveLogs(raw, { isSimulated: true });
  assert.equal(result.summary.total, 4);
  assert.equal(result.summary.critical, 1);
  assert.equal(result.summary.high, 1);
  assert.equal(result.summary.medium, 1);
  assert.equal(result.summary.low, 1);
  assert.deepEqual(result.summary.uniqueIps, ['203.0.113.45', '198.51.100.12']);
  assert.equal(result.events[0].destinationPort, 22);
  assert.equal(result.events[0].isSimulated, true);
});

test('formatResearchReportMarkdown builds structured export document', () => {
  const report: ResearchReport = {
    id: 'r1',
    query: 'Solid-state battery energy density 2026',
    mode: 'technical',
    createdAt: 1796000000000,
    plan: ['Query recent peer-reviewed benchmarks', 'Compare cathode chemistries'],
    verifiedFindings: ['Laboratory prototypes exceed 400 Wh/kg.'],
    uncertainties: ['Cycle life at sub-zero temperatures varies by electrolyte.'],
    contradictions: [],
    confidence: 'medium',
    confidenceReason: 'Multiple lab disclosures with limited mass-production data.',
    finalReport: 'Solid-state cells show steady gains.',
    sources: [
      { title: 'Battery Research Journal', url: 'https://example.org/battery', domain: 'example.org' },
    ],
    searchQueries: ['solid state battery 2026'],
    liveSearchAvailable: true,
  };

  const md = formatResearchReportMarkdown(report);
  assert.ok(md.includes('# OPENNET Research Report'));
  assert.ok(md.includes('Solid-state battery energy density 2026'));
  assert.ok(md.includes('[Battery Research Journal](https://example.org/battery)'));
});

test('Test G: prepareMessagesForRetry preserves user prompt without creating duplicate messages', () => {
  const msgs = [
    { id: 'u1', role: 'user' as const, content: 'Explain black holes', timestamp: 1 },
    {
      id: 'a1',
      role: 'assistant' as const,
      content: '',
      timestamp: 2,
      error: 'AI services are temporarily unavailable.',
    },
  ];
  const retried = prepareMessagesForRetry(msgs);
  assert.equal(retried.length, 1);
  assert.equal(retried[0].id, 'u1');
  assert.equal(retried[0].content, 'Explain black holes');
});

test('sanitizeClientErrorText masks raw HTTP 503, JSON, and API keys', () => {
  const masked = sanitizeClientErrorText(
    'HTTP 503 UNAVAILABLE {"error":{"message":"overloaded","key":"AIzaSecret"}}',
    'en'
  );
  assert.equal(masked.includes('503'), false);
  assert.equal(masked.includes('AIzaSecret'), false);
  assert.ok(masked.includes('Your question has been preserved'));

  const maskedQuota = sanitizeClientErrorText('RESOURCE_EXHAUSTED: Research request failed (503)', 'en');
  assert.equal(maskedQuota.includes('RESOURCE_EXHAUSTED'), false);
  assert.equal(maskedQuota.includes('503'), false);

  const preservedValidation = sanitizeClientErrorText('Please enter a research question.', 'en');
  assert.equal(preservedValidation, 'Please enter a research question.');

  const maskedBn = sanitizeClientErrorText('TypeError: fetch failed', 'bn');
  assert.ok(maskedBn.includes('তোমার প্রশ্নটি সংরক্ষিত আছে'));
});

