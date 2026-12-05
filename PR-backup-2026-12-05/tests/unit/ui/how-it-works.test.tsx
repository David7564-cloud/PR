// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AiSimBadge } from '@shared/components/Badge';
import { HowItWorks } from '@shared/components/HowItWorks';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const L = (s: string) => ({ ko: `${s}-ko`, en: `${s}-en` });
const workflow = { input: L('in'), processing: L('proc'), agent: L('agent'), validation: L('val'), output: L('out'), feedback: L('fb') };

describe('HowItWorks / AiSimBadge', () => {
  it('접힌 details 에 6단계 워크플로를 담는다', () => {
    const { container } = render(
      <I18nProvider>
        <HowItWorks workflow={workflow} />
      </I18nProvider>,
    );
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    expect(container.querySelector('details')?.hasAttribute('open')).toBe(false);
    expect(container.querySelectorAll('.workflow li')).toHaveLength(6);
    expect(screen.getByText('agent-ko')).toBeTruthy();
  });
  it('AI 시뮬레이션 배지', () => {
    render(
      <I18nProvider>
        <AiSimBadge />
      </I18nProvider>,
    );
    expect(screen.getByTestId('ai-sim-badge').textContent).toBe('AI 시뮬레이션');
  });
});
