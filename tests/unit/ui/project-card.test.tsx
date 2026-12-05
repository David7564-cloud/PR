// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { ProjectCard } from '@shared/components/ProjectCard';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { COMPLETE, STATUS, makeManifest } from '../registry/helpers';

const entry = (over: Record<string, unknown> = {}) =>
  ({ ...makeManifest({ ...COMPLETE, ...over }), ready: true, sourceDir: 'projects/x', secondaryCategories: [], featured: false, order: 1, lessons: [] }) as unknown as RegistryEntry;
const show = (e: RegistryEntry) =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <ProjectCard entry={e} />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('ProjectCard', () => {
  it('문제·내 역할·상태·상세·Live Demo (기능 목록은 상세 페이지)', () => {
    show(entry());
    expect(screen.getByText('Problem (ko)')).toBeTruthy();
    expect(screen.queryByText('Live feature (ko)')).toBeNull();
    expect(screen.getByText('problem (ko)')).toBeTruthy();
    expect(screen.getByTestId('status-badges').textContent).toContain('라이브 데모');
    expect(screen.getByRole('link', { name: '상세 보기' }).getAttribute('href')).toBe('/projects/sample-demo');
    expect(screen.getByRole('link', { name: /Live Demo/ }).getAttribute('href')).toBe('/demo/sample-demo');
  });
  it('캡처가 없는 id 는 이미지 칸이 없다', () => {
    show(entry());
    expect(screen.queryByRole('img')).toBeNull();
  });
  it('사례 카드는 Live Demo 링크 없이 사례 배지', () => {
    const e = entry({ type: 'case-study', status: { ...STATUS, implementationStatus: 'design-only', demoMode: 'none', evidenceType: 'design-doc' } });
    delete (e as { route?: string }).route;
    show(e);
    expect(screen.queryByRole('link', { name: /Live Demo/ })).toBeNull();
    expect(screen.getByTestId('case-badge')).toBeTruthy();
  });
});
