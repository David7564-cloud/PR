import type { ComponentType } from 'react';

/** 데모 id → 지연 로딩 모듈. P2 에서 데모마다 한 줄씩 추가한다. */
export const demoLoaders: Record<string, () => Promise<{ default: ComponentType }>> = {
  'launch-calendar': () => import('@projects/automation/launch-calendar/src'),
  'agent-office': () => import('@projects/ai-agents/agent-office/src'),
  'revenue-analytics': () => import('@projects/analytics/revenue-analytics/src'),
  'market-watch': () => import('@projects/monitoring/market-watch/src'),
  'partner-outreach': () => import('@projects/automation/partner-outreach/src'),
  'partner-landing': () => import('@projects/web-apps/partner-landing/src'),
};
