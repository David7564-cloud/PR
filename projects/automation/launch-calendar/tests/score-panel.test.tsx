// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import { API, type BoardData } from '../domain';
import type { ScoreResult } from '../score';
import { ScorePanel, type ScorePanelProps } from '../src/ScorePanel';
import { setup as setupApi } from './api-helpers';
import { makeCard } from './helpers';

const RESULT: ScoreResult = { cardId: 'card-001', items: { fit: 70, demand: 80, timing: 90, readiness: 100, support: 60 }, total: 81, confidence: 1, grade: 's' };

function setup(over: Partial<ScorePanelProps> = {}) {
  const props: ScorePanelProps = { card: makeCard(), score: vi.fn(async () => RESULT), onApply: vi.fn(async () => true), ...over };
  const view = render(
    <I18nProvider>
      <ScorePanel {...props} />
    </I18nProvider>,
  );
  const rerender = (over2: Partial<ScorePanelProps>) =>
    view.rerender(
      <I18nProvider>
        <ScorePanel {...props} {...over2} />
      </I18nProvider>,
    );
  return { props, container: view.container, rerender };
}

describe('ScorePanel', () => {
  it('계산하면 항목 막대·종합·신뢰도·추정 등급·현재 등급을 보이고 AI 시뮬레이션 배지가 붙는다', async () => {
    const { props, container } = setup();
    expect(screen.getByTestId('ai-sim-badge')).toBeTruthy();
    expect(screen.queryByRole('group', { name: '항목별 점수' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    expect(await screen.findByRole('group', { name: '항목별 점수' })).toBeTruthy();
    expect(props.score).toHaveBeenCalledWith('card-001');
    for (const text of ['종합 81점', '신뢰도 100%', '추정 등급 S', '현재 등급 B']) expect(screen.getByText(text)).toBeTruthy();
    const rows = [...container.querySelectorAll('.chart-data tbody tr')].map((r) => r.textContent);
    expect(rows).toEqual(['적합도70점', '장르 수요80점', '공개 시기90점', '정보 준비도100점', '지원 여유60점']);
    expect(screen.queryByText(/신뢰도가 낮습니다/)).toBeNull();
  });
  it('등급은 사람이 이 등급 적용을 눌러야 바뀐다', async () => {
    const { props } = setup();
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    const apply = await screen.findByRole('button', { name: '이 등급 적용' });
    expect(props.onApply).not.toHaveBeenCalled();
    fireEvent.click(apply);
    await waitFor(() => expect(props.onApply).toHaveBeenCalledWith('s'));
    expect(await screen.findByText('내부 등급을 S 로 바꿨습니다.')).toBeTruthy();
  });
  it('추정 등급이 지금 등급과 같으면 적용 버튼을 끄고, 신뢰도가 낮으면 안내한다', async () => {
    const { props } = setup({ card: makeCard({ grade: 's' }), score: vi.fn(async () => ({ ...RESULT, confidence: 0.5 })) });
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    const apply = (await screen.findByRole('button', { name: '이 등급 적용' })) as HTMLButtonElement;
    // 2026-12-07 리뷰 수정: disabled 속성은 눌러서 끝난 버튼의 포커스를 잃게 해서 aria-disabled 와 코드 막기로 바꿨다(옛 기대값 apply.disabled === true).
    expect(apply.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(apply);
    expect(props.onApply).not.toHaveBeenCalled();
    expect(screen.getByText('신뢰도 50%')).toBeTruthy();
    expect(screen.getByText(/신뢰도가 낮습니다/)).toBeTruthy();
  });
  it('응답 형식 오류는 알림으로 보인다', async () => {
    setup({
      score: vi.fn(async () => {
        throw new MockApiError('INVALID_OUTPUT', 'bad shape');
      }),
    });
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    expect((await screen.findByRole('alert')).textContent).toBe('점수를 계산하지 못했습니다: AI 시뮬레이션 응답 형식 오류');
  });
  it('Mock API 의 점수 응답을 그대로 그린다', async () => {
    const { call } = setupApi();
    const { cards } = await call<BoardData>(`GET ${API}/board`);
    const card = cards[0];
    setup({ card, score: (id) => call<ScoreResult>(`POST ${API}/cards/${id}/score`) });
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    expect(await screen.findByRole('group', { name: '항목별 점수' })).toBeTruthy();
    expect(screen.getByText(/^종합 \d+점$/)).toBeTruthy();
    expect(screen.getByText(/^추정 등급 [SABCD]$/)).toBeTruthy();
  });
  it('신뢰도는 반올림한 백분율로 보이고, 결과 요약은 처음부터 있는 알림 영역 안에 나타난다', async () => {
    setup({ score: vi.fn(async () => ({ ...RESULT, confidence: 0.5612 })) });
    const live = document.querySelector<HTMLElement>('[aria-live="polite"]');
    expect(live).not.toBeNull();
    expect(live!.textContent).toBe('');
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    await waitFor(() => expect(within(live!).getByText('신뢰도 56%')).toBeTruthy());
    expect(within(live!).getByText('종합 81점')).toBeTruthy();
    expect(within(live!).getByText('추정 등급 S')).toBeTruthy();
  });
  it('계산 중에는 버튼을 끄지 않고(포커스 유지) 다시 눌러도 한 번만 계산한다', async () => {
    let finish: (r: ScoreResult) => void = () => {};
    const score = vi.fn(() => new Promise<ScoreResult>((r) => (finish = r)));
    setup({ score });
    const run = screen.getByRole('button', { name: '점수 계산' });
    run.focus();
    fireEvent.click(run);
    expect(run.getAttribute('aria-disabled')).toBe('true');
    expect((run as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(run);
    expect(score).toHaveBeenCalledTimes(1);
    expect(document.activeElement).toBe(run);
    await act(async () => finish(RESULT));
    expect(run.getAttribute('aria-disabled')).toBeNull();
  });
  it('적용이 실패하면 적용 안내를 보이지 않고 다시 누를 수 있다', async () => {
    const onApply = vi.fn(async () => false);
    setup({ onApply });
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    const apply = await screen.findByRole('button', { name: '이 등급 적용' });
    fireEvent.click(apply);
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apply.getAttribute('aria-disabled')).toBeNull());
    expect(screen.queryByText(/로 바꿨습니다/)).toBeNull();
    fireEvent.click(apply);
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(2));
  });
  it('적용 중에는 두 번 보내지 않고, 적용한 뒤 버튼이 잠겨도 포커스는 그 버튼에 남는다', async () => {
    let done: (ok: boolean) => void = () => {};
    const onApply = vi.fn(() => new Promise<boolean>((r) => (done = r)));
    const { rerender } = setup({ onApply });
    fireEvent.click(screen.getByRole('button', { name: '점수 계산' }));
    const apply = await screen.findByRole('button', { name: '이 등급 적용' });
    apply.focus();
    fireEvent.click(apply);
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(apply.getAttribute('aria-disabled')).toBe('true');
    await act(async () => done(true));
    rerender({ card: makeCard({ grade: 's' }) });
    expect(await screen.findByText('내부 등급을 S 로 바꿨습니다.')).toBeTruthy();
    expect(apply.getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(apply);
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledTimes(1);
  });
  it('다시 계산하면 적용 안내를 지우고, 적용 응답이 오기 전에 다시 계산한 결과는 적용됨으로 보지 않는다', async () => {
    const score = vi.fn<ScorePanelProps['score']>().mockResolvedValueOnce(RESULT).mockResolvedValueOnce({ ...RESULT, total: 70, grade: 'a' }).mockResolvedValue(RESULT);
    let done: (ok: boolean) => void = () => {};
    const onApply = vi.fn<ScorePanelProps['onApply']>().mockResolvedValueOnce(true).mockImplementationOnce(() => new Promise<boolean>((r) => (done = r)));
    setup({ score, onApply });
    const run = screen.getByRole('button', { name: '점수 계산' });
    fireEvent.click(run);
    fireEvent.click(await screen.findByRole('button', { name: '이 등급 적용' }));
    expect(await screen.findByText('내부 등급을 S 로 바꿨습니다.')).toBeTruthy();
    fireEvent.click(run);
    await waitFor(() => expect(screen.getByText('추정 등급 A')).toBeTruthy());
    expect(screen.queryByText(/로 바꿨습니다/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '이 등급 적용' }));
    expect(onApply).toHaveBeenLastCalledWith('a');
    fireEvent.click(run);
    await waitFor(() => expect(screen.getByText('추정 등급 S')).toBeTruthy());
    await act(async () => done(true));
    expect(screen.queryByText(/로 바꿨습니다/)).toBeNull();
  });
});
