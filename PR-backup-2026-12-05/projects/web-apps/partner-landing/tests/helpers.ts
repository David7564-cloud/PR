import type { Application, ReferralManager, Visit } from '../domain';

export const NOW = new Date('2026-07-01T09:00:00.000Z');
export const TODAY = '2026-06-30';
export const noSleep = async (): Promise<void> => {};
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };
export const VALID_FORM = {
  company: 'Studio Sample-01',
  contact: 'Demo Contact 01',
  email: 'sample.team@example.com',
  contentType: 'Game',
  message: '',
  consent: true,
};

export const manager = (code: string, name: string): ReferralManager => ({ code, name, createdAt: NOW.toISOString(), source: 'manual' });
export const visit = (id: string, date: string, ref: string, lang: Visit['lang'] = 'ko'): Visit => ({ id, date, ref, lang, origin: 'live' });
export const application = (id: string, date: string, ref: string | null, lang: Application['lang'] = 'ko', visitId: string | null = null): Application => ({
  id,
  date,
  ref,
  visitId,
  lang,
  origin: 'live',
  company: 'Studio Sample-01',
  contact: 'Demo Contact 01',
  email: 'sample.team@example.com',
  contentType: 'Game',
  message: '',
});
