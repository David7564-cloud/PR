// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { I18nProvider } from '@shared/i18n/I18nProvider';

describe('RoiSimulator 프리셋', () => {
  it('프리셋을 고르면 입력이 바뀌고, 기본 가정값으로 되돌릴 수 있다', () => {
    render(
      <I18nProvider>
        <RoiSimulator presets={[{ id: 'market-watch', label: 'Market' }]} />
      </I18nProvider>,
    );
    const before = screen.getByLabelText('자동화 전 처리 시간 (분/건)') as HTMLInputElement;
    expect(before.value).toBe('60');
    fireEvent.change(screen.getByLabelText(/^프리셋/), { target: { value: 'market-watch' } });
    expect(before.value).toBe(String(ROI_PRESETS['market-watch'].beforeMinutes));
    expect((screen.getByLabelText('도입률 (%)') as HTMLInputElement).value).toBe(String(ROI_PRESETS['market-watch'].adoptionRate));
    expect(screen.getByText('프리셋은 데모별 설명용 가정값(SIMULATION)이며 실제 업무 수치가 아닙니다. 비용은 0으로 두었습니다.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/^프리셋/), { target: { value: '' } });
    expect(before.value).toBe('60');
  });
  it('입력값을 직접 고치면 선택이 "직접 입력값"으로 바뀌고, 프리셋을 다시 고를 수 있다', () => {
    render(
      <I18nProvider>
        <RoiSimulator presets={[{ id: 'market-watch', label: 'Market' }]} />
      </I18nProvider>,
    );
    const select = screen.getByLabelText(/^프리셋/) as HTMLSelectElement;
    fireEvent.change(select, { target: { value: 'market-watch' } });
    fireEvent.change(screen.getByLabelText('자동화 전 처리 시간 (분/건)'), { target: { value: '33' } });
    expect(select.value).toBe('custom');
    expect(select.selectedOptions[0].textContent).toBe('직접 입력값');
    fireEvent.change(select, { target: { value: 'market-watch' } });
    expect((screen.getByLabelText('자동화 전 처리 시간 (분/건)') as HTMLInputElement).value).toBe(String(ROI_PRESETS['market-watch'].beforeMinutes));
    expect(screen.queryByRole('option', { name: '직접 입력값' })).toBeNull();
  });
  it('프리셋을 주지 않으면 선택이 없다', () => {
    render(
      <I18nProvider>
        <RoiSimulator />
      </I18nProvider>,
    );
    expect(screen.queryByLabelText(/^프리셋/)).toBeNull();
  });
});
