// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { emptyCounts, makeIngest } from '../domain';
import { StatusLine } from '../src/StatusLine';
import { row } from './helpers';

describe('StatusLine', () => {
  it('기준일, 대기 안내, 품질 경고', () => {
    const ingest = makeIngest(2, '2026-07-01T09:00:00.000Z', 'upload', 'a.csv', [row('2026-06-02', 'ttl-001', 'ch-dom', 1)], { ...emptyCounts(), duplicate: 1, 'missing-day': 1 });
    render(
      <I18nProvider>
        <StatusLine asOf="2026-06-02" latestIngest={ingest} pendingDays={3} />
      </I18nProvider>,
    );
    expect(screen.getByTestId('ra-asof').textContent).toBe('기준일 2026-06-02');
    expect(screen.getByTestId('ra-pending').textContent).toContain('최근 3일');
    expect(screen.getByTestId('ra-quality').textContent).toContain('2건');
  });
  it('대기 일수 0·품질 문제 없음이면 안내를 숨긴다', () => {
    render(
      <I18nProvider>
        <StatusLine asOf="2026-06-02" latestIngest={null} pendingDays={0} />
      </I18nProvider>,
    );
    expect(screen.queryByTestId('ra-pending')).toBeNull();
    expect(screen.queryByTestId('ra-quality')).toBeNull();
  });
});
