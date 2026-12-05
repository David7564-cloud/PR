import type { Draft, Lead } from '../domain';

export const NOW = new Date('2026-07-01T09:00:00.000Z');
export const noSleep = async (): Promise<void> => {};
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };
export const FAST_LLM = { latencyMs: [0, 0] as [number, number], sleep: noSleep };

export const SAMPLE_DRAFT: Draft = {
  language: 'ko',
  subject: 'Sample subject',
  body: 'Sample body',
  hook: 'general',
  edited: false,
  generatedAt: '2026-07-01T09:00:00.000Z',
};

export function makeLead(over: Partial<Lead> = {}): Lead {
  return {
    id: 'cand-001',
    name: 'Studio Pebble-33',
    source: 'directory',
    region: 'KR',
    contentType: 'Game',
    contact: { email: 'studio.pebble.33@example.com', language: 'ko' },
    status: 'ready',
    match: null,
    excludedBy: null,
    draft: null,
    approvedSeq: null,
    sendAttempts: 0,
    lastBounce: null,
    replyChecked: false,
    updatedAt: '2026-07-01T09:00:00.000Z',
    ...over,
  };
}
