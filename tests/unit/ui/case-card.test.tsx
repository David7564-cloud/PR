// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ProjectCard } from '@shared/components/ProjectCard';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import type { RegistryEntry } from '@shared/registry/aggregate';
import { parseManifest } from '@shared/registry/schema';
import { makeManifest } from '../registry/helpers';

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
  it('사례 카드는 실제 동작·시뮬레이션 배지 대신 Case Study 배지를 보이고 데모 링크가 없다', () => {
    wrap(entry({ id: 'case-x', type: 'case-study', route: undefined }));
    expect(screen.getByTestId('case-badge').textContent).toBe('Case Study');
    expect(screen.queryByText('실제 동작')).toBeNull();
    expect(screen.queryByText('시뮬레이션')).toBeNull();
    expect(screen.queryByRole('link', { name: /Live Demo/ })).toBeNull();
  });
  it('라이브 데모는 기능 배지를 그대로 보인다', () => {
    wrap(entry({ id: 'demo-x', route: '/demo/demo-x' }));
    expect(screen.getByText('실제 동작')).toBeTruthy();
    expect(screen.getByText('시뮬레이션')).toBeTruthy();
    expect(screen.queryByTestId('case-badge')).toBeNull();
  });
});
