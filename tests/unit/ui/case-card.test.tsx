// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ProjectCard } from '@shared/components/ProjectCard';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { parseManifest } from '@shared/registry/schema';
import { CASE, makeManifest } from '../registry/helpers';

function entry(over: Record<string, unknown>): RegistryEntry {
  const r = parseManifest(makeManifest(over));
  if (!r.ok) throw new Error(r.errors.join());
  return { ...r.manifest, ready: true, sourceDir: 'projects/x' };
}
const wrap = (e: RegistryEntry) =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <ProjectCard entry={e} />
      </MemoryRouter>
    </I18nProvider>,
  );

describe('ProjectCard 유형 표시', () => {
  it('설계 사례 카드는 실제 동작·시뮬레이션 배지 대신 설계 사례 배지를 보이고 데모 링크가 없다', () => {
    wrap(entry({ id: 'case-x', type: 'case-study', route: undefined }));
    expect(screen.getByTestId('case-badge').textContent).toBe('설계 사례');
    expect(screen.queryByText('실제 동작')).toBeNull();
    expect(screen.queryByText('시뮬레이션')).toBeNull();
    expect(screen.queryByRole('link', { name: /Live Demo/ })).toBeNull();
  });
  it('STAR 사례가 있는 카드는 배지와 사례 보기 링크', () => {
    wrap(entry({ id: 'star-x', route: '/demo/star-x', caseStudy: CASE }));
    expect(screen.getByTestId('star-badge').textContent).toBe('STAR 사례');
    expect(screen.getByRole('link', { name: '사례 보기 →' }).getAttribute('href')).toBe('/projects/star-x?view=case');
  });
  it('라이브 데모는 Live Demo 링크가 있고 사례 배지가 없다', () => {
    wrap(entry({ id: 'demo-x', route: '/demo/demo-x' }));
    expect(screen.getByRole('link', { name: /Live Demo/ })).toBeTruthy();
    expect(screen.queryByTestId('case-badge')).toBeNull();
  });
});
