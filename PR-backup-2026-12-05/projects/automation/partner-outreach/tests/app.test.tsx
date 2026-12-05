// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore } from '@shared/mock-api/store';
import PartnerOutreachDemo from '../src';
import { FAST_API, FAST_LLM } from './helpers';

function renderDemo(query = 'seed=42') {
  render(
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-outreach?${query}`]}>
        <PartnerOutreachDemo store={createMemoryStore()} apiOptions={FAST_API} llmOptions={FAST_LLM} runRetryDelayMs={0} />
      </MemoryRouter>
    </I18nProvider>,
  );
}
const statusOf = (id: string) => document.querySelector(`[data-lead-id="${id}"]`)?.getAttribute('data-status');
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => vi.restoreAllMocks());

describe('Partner Outreach 데모', () => {
  it('개인정보 최소 수집 안내 · How it works · 수집 → 제외 매칭 · 단계 차트', async () => {
    renderDemo();
    expect(await screen.findByText('아직 수집한 후보가 없습니다')).toBeTruthy();
    expect(screen.getByTestId('po-pii').textContent).toContain('전화번호');
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    click('후보 수집 실행');
    await waitFor(() => expect(screen.getByTestId('po-run-live').textContent).toBe('후보 수집: 성공 · 시도 1회'));
    await screen.findByRole('table', { name: '후보 목록' });
    await waitFor(() => expect(screen.getByRole('button', { name: '제외 매칭 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('제외 매칭 실행');
    await waitFor(() => expect(screen.getByRole('button', { name: '수집됨 0' })).toBeTruthy());
    expect(screen.getByRole('img', { name: /단계별 후보 수/ })).toBeTruthy();
  });
  it('빈 데이터 + 데이터 추가: AI 초안 → 승인 → dry-run 미리보기 → 시뮬레이션 발송', async () => {
    renderDemo('seed=42&scenario=empty');
    expect(await screen.findByText('가상 소스에 후보가 없습니다')).toBeTruthy();
    fireEvent.click(screen.getByText('데이터 추가'));
    expect(await screen.findByText('아직 수집한 후보가 없습니다')).toBeTruthy();
    click('후보 수집 실행');
    await waitFor(() => expect(statusOf('extra-001')).toBe('collected'));
    await waitFor(() => expect(screen.getByRole('button', { name: '제외 매칭 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('제외 매칭 실행');
    await waitFor(() => expect(statusOf('extra-001')).toBe('ready'));
    click('AI 초안 일괄 생성');
    await waitFor(() => expect(statusOf('extra-001')).toBe('drafted'));
    click(/^열기: /);
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('AI 시뮬레이션')).toBeTruthy();
    await waitFor(() => expect((within(dialog).getByRole('button', { name: '승인 (발송 대기열로)' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(within(dialog).getByRole('button', { name: '승인 (발송 대기열로)' }));
    await waitFor(() => expect(statusOf('extra-001')).toBe('approved'));
    fireEvent.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '발송 큐 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('발송 큐 실행');
    expect(await screen.findByText('dry-run: 1건 발송 예정 (상태 변경 없음 · 실제로 보내지 않음)')).toBeTruthy();
    expect(statusOf('extra-001')).toBe('approved');
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByLabelText(/dry-run/));
    await waitFor(() => expect((screen.getByLabelText(/dry-run/) as HTMLInputElement).checked).toBe(false));
    await waitFor(() => expect(screen.getByRole('button', { name: '발송 큐 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('발송 큐 실행');
    await waitFor(() => expect(['sent', 'bounced']).toContain(statusOf('extra-001')));
    expect(screen.getByTestId('po-today').textContent).toBe('오늘(가상) 2026-06-30 · 발송 1/5');
  });
  it('오류 시나리오: 발송 큐는 1차 시도 실패 후 자동 재시도로 성공하고 실행 이력에 남는다', async () => {
    renderDemo('seed=42&scenario=error');
    await waitFor(() => expect(screen.getByRole('button', { name: '발송 큐 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('발송 큐 실행');
    await waitFor(() => expect(screen.getByTestId('po-run-live').textContent).toBe('발송 큐: 성공 · 시도 2회'));
    const table = await screen.findByRole('table', { name: '작업 실행 이력' });
    expect(within(table).getByText('시뮬레이션 타임아웃')).toBeTruthy();
  });
  it('CSV 내보내기는 blob 하나를 내려받는다', async () => {
    renderDemo();
    await screen.findByText('아직 수집한 후보가 없습니다');
    click('후보 수집 실행');
    await screen.findByRole('table', { name: '후보 목록' });
    const blobs: Blob[] = [];
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: (b: Blob) => {
        blobs.push(b);
        return 'blob:test';
      },
    });
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: () => {} });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    click('CSV 내보내기');
    expect(blobs).toHaveLength(1);
    expect(blobs[0].size).toBeGreaterThan(100);
  });
  it('보낼 것이 없는 발송 큐 실행은 이유를 알린다(대기열 비어 있음)', async () => {
    renderDemo();
    await screen.findByText('아직 수집한 후보가 없습니다');
    click('발송 큐 실행');
    expect(await screen.findByText('보낼 메일이 없습니다: 발송 대기열이 비어 있습니다. 초안을 승인하면 대기열에 들어갑니다.')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('po-run-live').textContent).toBe('발송 큐: 성공 · 시도 1회'));
    expect(within(screen.getByRole('table', { name: '작업 실행 이력' })).getByText('보낼 대상 없음 (대기 0건)')).toBeTruthy();
  });
  it('dry-run 끄기는 확인을 취소하면 바뀌지 않는다', async () => {
    renderDemo();
    await screen.findByText('아직 수집한 후보가 없습니다');
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByLabelText(/dry-run/));
    expect(confirm).toHaveBeenCalledWith('dry-run 을 끄고 시뮬레이션 발송으로 바꿀까요? 실제 메일은 보내지 않습니다.');
    expect((screen.getByLabelText(/dry-run/) as HTMLInputElement).checked).toBe(true);
  });
  it('오류 시나리오: 3번째 발송 큐 실행은 실패하고 사유와 다음 할 일을 알린다', async () => {
    renderDemo('seed=42&scenario=error');
    const run = async (n: number) => {
      await waitFor(() => expect(screen.getByRole('button', { name: '발송 큐 실행' }).getAttribute('aria-disabled')).toBeNull());
      click('발송 큐 실행');
      await waitFor(() => expect(screen.getAllByRole('row').length).toBeGreaterThan(n));
    };
    for (const n of [1, 2]) await run(n);
    await waitFor(() => expect(screen.getByRole('button', { name: '발송 큐 실행' }).getAttribute('aria-disabled')).toBeNull());
    click('발송 큐 실행');
    expect(await screen.findByText('발송 큐 실패 (시도 3회) · 시뮬레이션 타임아웃 · 다시 실행하세요')).toBeTruthy();
  });
  it('개인정보 안내·파이프라인·실행 이력 제목은 h2', async () => {
    renderDemo();
    await screen.findByText('아직 수집한 후보가 없습니다');
    const h2 = screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(h2).toEqual(expect.arrayContaining(['개인정보 최소 수집', '자동화 파이프라인', '후보 목록', '실행 이력']));
  });
});

