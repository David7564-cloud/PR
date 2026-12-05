// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoToolbar } from '@shared/components/DemoToolbar';
import { FilterBar } from '@shared/components/FilterBar';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { SyntheticBanner } from '@shared/components/SyntheticBanner';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const wrap = (ui: ReactNode) => render(<I18nProvider>{ui}</I18nProvider>);

describe('RoiSimulator v2', () => {
  it('기본값: 시나리오 3열, 기본 월 절감 181.5시간, 비용 0 이면 ROI 산출 불가', () => {
    wrap(<RoiSimulator />);
    expect(screen.getByTestId('roi-base-savedHours').textContent).toContain('181.5');
    expect(screen.getByTestId('roi-conservative-savedHours').textContent).toContain('108.9');
    expect(screen.getByTestId('roi-base-year1Roi').textContent).toContain('산출 불가');
    expect(screen.getByTestId('roi-base-paybackMonths').textContent).toContain('초기 비용 없음');
    fireEvent.change(screen.getByLabelText('자동화 전 처리 시간 (분/건)'), { target: { value: '120' } });
    expect(screen.getByTestId('roi-base-savedHours').textContent).toContain('379.5');
  });
  it('잘못된 입력은 칸 옆 오류와 aria-invalid, 결과 대신 안내', () => {
    wrap(<RoiSimulator />);
    const adoption = screen.getByLabelText('도입률 (%)');
    fireEvent.change(adoption, { target: { value: '150' } });
    expect(adoption.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('0~100 사이로 입력하세요.')).toBeTruthy();
    expect(screen.queryByTestId('roi-base-savedHours')).toBeNull();
    expect(screen.getByRole('alert').textContent).toContain('입력을 확인하세요');
  });
  it('자동화 후가 더 느리면 시간 증가 경고', () => {
    wrap(<RoiSimulator />);
    fireEvent.change(screen.getByLabelText('자동화 후 처리 시간 (분/건)'), { target: { value: '90' } });
    expect(screen.getByRole('status').textContent).toContain('시간이 늘어');
  });
  it('비용을 넣으면 ROI·회수 기간, 손실이면 손실 경고', () => {
    wrap(<RoiSimulator />);
    fireEvent.change(screen.getByLabelText('초기 구축비 (원)'), { target: { value: '10000000' } });
    fireEvent.change(screen.getByLabelText('월 유지보수 비용 (원)'), { target: { value: '350000' } });
    expect(screen.getByTestId('roi-base-year1Roi').textContent).toMatch(/%$/);
    expect(screen.getByTestId('roi-base-paybackMonths').textContent).toContain('개월');
    fireEvent.change(screen.getByLabelText('시간당 인건비 (원)'), { target: { value: '100' } });
    expect(screen.getByTestId('roi-base-paybackMonths').textContent).toContain('회수 불가');
    expect(screen.getByRole('status').textContent).toContain('손실');
  });
  it('인건비 환산 가치는 실제 비용 절감이 아님을 밝히고, 시나리오 배수를 공개한다', () => {
    wrap(<RoiSimulator />);
    expect(screen.getByText(/실제 비용 절감이 아닙니다/)).toBeTruthy();
    expect(screen.getByText(/도입률 ×0.6/)).toBeTruthy();
  });
  describe('결과 복사 (클립보드 없음)', () => {
    let original: PropertyDescriptor | undefined;
    beforeEach(() => {
      original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    });
    afterEach(() => {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else delete (navigator as { clipboard?: unknown }).clipboard;
    });
    const copied = async () => {
      fireEvent.click(screen.getByRole('button', { name: '결과 복사' }));
      let value = '';
      await waitFor(() => {
        value = (screen.getByLabelText('복사할 결과') as HTMLTextAreaElement).value;
        expect(value).not.toBe('');
      });
      return value;
    };
    it('텍스트 영역으로 보여 준다', async () => {
      wrap(<RoiSimulator />);
      expect(await copied()).toContain('실제 비용 절감이나 성과를 보장하지 않습니다');
    });
    it('입력값 행은 시나리오별 실제 계산 입력이다(보수 도입률 ×0.6, 유지보수비 ×1.5)', async () => {
      wrap(<RoiSimulator />);
      fireEvent.change(screen.getByLabelText('월 유지보수 비용 (원)'), { target: { value: '350000' } });
      const text = await copied();
      expect(text).toContain('도입률 (%) | 54 | 90 | 100');
      expect(text).toContain('월 유지보수 비용 (원) | 525000 | 350000 | 350000');
    });
  });
  it('반올림해서 0 이 되는 음수는 -0 이 아니라 0 으로 보인다', () => {
    wrap(<RoiSimulator />);
    fireEvent.change(screen.getByLabelText('자동화 전 처리 시간 (분/건)'), { target: { value: '5' } });
    fireEvent.change(screen.getByLabelText('자동화 후 처리 시간 (분/건)'), { target: { value: '5.01' } });
    expect(screen.getByTestId('roi-base-savedHours').textContent).toBe('0시간');
  });
});

describe('FilterBar', () => {
  it('카테고리 클릭과 검색어 입력을 알린다', () => {
    const onChange = vi.fn();
    wrap(<FilterBar categories={['analytics', 'monitoring']} value={{ category: 'all', query: '' }} onChange={onChange} />);
    fireEvent.click(screen.getByRole('button', { name: '모니터링·인텔리전스' }));
    expect(onChange).toHaveBeenLastCalledWith({ category: 'monitoring', query: '' });
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'react' } });
    expect(onChange).toHaveBeenLastCalledWith({ category: 'all', query: 'react' });
  });
  it('focusAreas 를 주면 업무 영역 칩, 카테고리 칩은 숨김', () => {
    const onChange = vi.fn();
    wrap(<FilterBar categories={['analytics']} focusAreas={['business', 'automation']} value={{ category: 'all', query: '', focus: 'all' }} onChange={onChange} />);
    expect(screen.queryByRole('button', { name: '데이터 분석·대시보드' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '자동화' }));
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ focus: 'automation' }));
  });
});

describe('SyntheticBanner / DemoToolbar', () => {
  it('배너에 시드 표시', () => {
    wrap(<SyntheticBanner seed={42} />);
    expect(screen.getByRole('note').textContent).toContain('42');
  });
  it('툴바 버튼 콜백', () => {
    const cb = { onSeedChange: vi.fn(), onScenarioChange: vi.fn(), onRegenerate: vi.fn(), onReset: vi.fn(), onAdd: vi.fn() };
    wrap(<DemoToolbar seed={1} scenario="normal" {...cb} />);
    fireEvent.change(screen.getByLabelText('시나리오'), { target: { value: 'error' } });
    fireEvent.change(screen.getByLabelText('시드'), { target: { value: '7' } });
    fireEvent.blur(screen.getByLabelText('시드'));
    fireEvent.click(screen.getByText('재생성'));
    fireEvent.click(screen.getByText('초기화'));
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(cb.onScenarioChange).toHaveBeenCalledWith('error');
    expect(cb.onSeedChange).toHaveBeenCalledWith(7);
    expect(cb.onRegenerate).toHaveBeenCalled();
    expect(cb.onReset).toHaveBeenCalled();
    expect(cb.onAdd).toHaveBeenCalled();
  });
  it('시드 입력은 입력 중 빈 값을 허용하고, 잘못된 값은 blur 때 되돌린다', () => {
    const onSeedChange = vi.fn();
    wrap(<DemoToolbar seed={3} scenario="normal" onSeedChange={onSeedChange} onScenarioChange={vi.fn()} onRegenerate={vi.fn()} onReset={vi.fn()} />);
    const input = screen.getByLabelText('시드') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    expect(onSeedChange).not.toHaveBeenCalled();
    fireEvent.blur(input);
    expect(input.value).toBe('3');
  });
  it('시드는 입력 중에는 반영하지 않고 Enter·blur 때 올바른 값만 반영한다', () => {
    const onSeedChange = vi.fn();
    wrap(<DemoToolbar seed={3} scenario="normal" onSeedChange={onSeedChange} onScenarioChange={vi.fn()} onRegenerate={vi.fn()} onReset={vi.fn()} />);
    const input = screen.getByLabelText('시드') as HTMLInputElement;
    fireEvent.change(input, { target: { value: '12' } });
    expect(onSeedChange).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onSeedChange).toHaveBeenLastCalledWith(12);
    fireEvent.change(input, { target: { value: '99999999999' } });
    fireEvent.blur(input);
    expect(onSeedChange).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('3');
    fireEvent.change(input, { target: { value: '3' } });
    fireEvent.blur(input);
    expect(onSeedChange).toHaveBeenCalledTimes(1);
  });
  it('데이터 추가 비활성화', () => {
    wrap(<DemoToolbar seed={1} scenario="normal" onSeedChange={vi.fn()} onScenarioChange={vi.fn()} onRegenerate={vi.fn()} onReset={vi.fn()} onAdd={vi.fn()} addDisabled />);
    expect((screen.getByText('데이터 추가') as HTMLButtonElement).disabled).toBe(true);
  });
});
