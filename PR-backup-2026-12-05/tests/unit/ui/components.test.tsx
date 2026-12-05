// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DemoToolbar } from '@shared/components/DemoToolbar';
import { FilterBar } from '@shared/components/FilterBar';
import { RoiSimulator } from '@shared/components/RoiSimulator';
import { SyntheticBanner } from '@shared/components/SyntheticBanner';
import { I18nProvider } from '@shared/i18n/I18nProvider';

const wrap = (ui: ReactNode) => render(<I18nProvider>{ui}</I18nProvider>);

describe('RoiSimulator', () => {
  it('입력을 바꾸면 결과가 갱신된다', () => {
    wrap(<RoiSimulator />);
    expect(screen.getByTestId('roi-monthlyHours').textContent).toContain('181.5');
    fireEvent.change(screen.getByLabelText('자동화 전 처리 시간 (분/건)'), { target: { value: '120' } });
    expect(screen.getByTestId('roi-monthlyHours').textContent).toContain('379.5');
  });
  it('잘못된 입력이면 안내 문구', () => {
    wrap(<RoiSimulator />);
    fireEvent.change(screen.getByLabelText('자동화 성공률 (%)'), { target: { value: '150' } });
    expect(screen.getByRole('alert').textContent).toContain('0~100');
  });
  it('자동화 후가 더 느리면 경고 문구', () => {
    wrap(<RoiSimulator />);
    expect(screen.queryByRole('status')).toBeNull();
    fireEvent.change(screen.getByLabelText('자동화 후 처리 시간 (분/건)'), { target: { value: '90' } });
    expect(screen.getByRole('status').textContent).toContain('음수');
  });
  it('compact 는 슬라이더 하나와 월 절감 시간', () => {
    wrap(<RoiSimulator compact />);
    expect(screen.getByTestId('roi-compact-output').textContent).toContain('181.5');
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
