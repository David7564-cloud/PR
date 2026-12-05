// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { createMemoryStore } from '@shared/mock-api/store';
import { LANDING_CONTENT } from '../content';
import { aggregateStats } from '../domain';
import { initialState } from '../generator';
import { worldFor } from '../handlers';
import PartnerLandingDemo from '../src';
import { FAST_API, NOW } from './helpers';

/** 현재 주소의 검색 문자열(ref·hl 이 지워졌는지 확인). */
function Loc() {
  return <output data-testid="loc">{useLocation().search}</output>;
}

function renderDemo(query = 'seed=42', strict = false) {
  const tree = (
    <I18nProvider>
      <MemoryRouter initialEntries={[`/demo/partner-landing?${query}`]}>
        <PartnerLandingDemo store={createMemoryStore()} apiOptions={FAST_API} />
        <Loc />
      </MemoryRouter>
    </I18nProvider>
  );
  render(strict ? <StrictMode>{tree}</StrictMode> : tree);
}
const baseline = aggregateStats(initialState(worldFor(42, 'normal'), NOW.toISOString()));
const baseRow = (code: string) => baseline.byManager.find((m) => m.code === code)!;

/** 통계 탭의 담당자 행에서 [방문, 신청] 숫자. */
async function managerCounts(name: string): Promise<[number, number]> {
  fireEvent.click(screen.getByRole('tab', { name: '유입 통계' }));
  const table = await screen.findByRole('table', { name: '담당자별 유입·전환' });
  const row = await waitFor(() => within(table).getAllByRole('row').find((r) => within(r).queryAllByRole('cell')[0]?.textContent === name)!);
  const cells = within(row).getAllByRole('cell');
  return [Number(cells[2].textContent), Number(cells[3].textContent)];
}

function fillForm() {
  const f = LANDING_CONTENT.ko.form;
  fireEvent.change(screen.getByLabelText(f.company), { target: { value: 'Studio Sample-01' } });
  fireEvent.change(screen.getByLabelText(f.contact), { target: { value: 'Demo Contact 01' } });
  fireEvent.change(screen.getByLabelText(f.email), { target: { value: 'sample.team@example.com' } });
  fireEvent.change(screen.getByLabelText(f.contentType), { target: { value: 'Game' } });
  fireEvent.click(screen.getByLabelText(f.consent));
  fireEvent.click(screen.getByRole('button', { name: f.submit }));
}

describe('Partner Landing 데모', () => {
  it('추천 코드 없이 열면 안내만, How it works·배너가 있다', async () => {
    renderDemo();
    expect(await screen.findByText(/추천 코드 없이 열었습니다/)).toBeTruthy();
    expect(screen.getByText('동작 방식 (How it works)')).toBeTruthy();
    expect(screen.getByTestId('pl-landing').getAttribute('lang')).toBe('ko');
  });
  it('?ref=&hl=ja 로 열면 일본어 랜딩, 방문 1건 기록, 통계에 +1', async () => {
    renderDemo('seed=42&ref=demo-manager-a-01&hl=ja');
    // 언어 이름은 사이트 언어로(한국어 화면에 일본어 글자를 섞지 않음)
    expect(await screen.findByText('방문 1건을 기록했습니다 · 코드 demo-manager-a-01 · 일본어')).toBeTruthy();
    expect(screen.getByTestId('pl-landing').getAttribute('lang')).toBe('ja');
    expect(await managerCounts('Demo Manager A')).toEqual([baseRow('demo-manager-a-01').visits + 1, baseRow('demo-manager-a-01').applications]);
  });
  it('방문 뒤 신청하면 그 코드의 전환으로 집계된다', async () => {
    renderDemo('seed=42&ref=demo-manager-b-02&hl=ko');
    await screen.findByText(/방문 1건을 기록했습니다/);
    fillForm();
    expect(await screen.findByText(/신청서를 저장했습니다\. \(접수 번호 app-\d{4}\)/)).toBeTruthy();
    expect(await managerCounts('Demo Manager B')).toEqual([baseRow('demo-manager-b-02').visits + 1, baseRow('demo-manager-b-02').applications + 1]);
  });
  it('탭은 화살표 키로 이동, 추천 QR 의 방문 시뮬레이션은 랜딩 탭으로 돌아와 방문을 기록', async () => {
    renderDemo();
    const landingTab = await screen.findByRole('tab', { name: '랜딩 미리보기' });
    landingTab.focus();
    fireEvent.keyDown(landingTab, { key: 'ArrowRight' });
    const qrTab = screen.getByRole('tab', { name: '추천 QR' });
    expect(qrTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(qrTab);
    await screen.findByRole('img', { name: /Demo Manager A 담당자의 추천 링크 QR 코드/ });
    fireEvent.change(screen.getByLabelText('QR 랜딩 언어'), { target: { value: 'en' } });
    fireEvent.click(screen.getByRole('button', { name: '이 링크로 방문 시뮬레이션' }));
    expect(await screen.findByText('방문 1건을 기록했습니다 · 코드 demo-manager-a-01 · 영어')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '랜딩 미리보기' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('pl-landing').getAttribute('lang')).toBe('en');
  });
  it('잘못된 코드는 코드 없는 방문으로 기록한다(코디네이터 결정)', async () => {
    renderDemo('seed=42&ref=Bad_Code');
    expect(await screen.findByText('추천 코드 형식이 올바르지 않아 코드 없는 방문으로 기록했습니다.')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '유입 통계' }));
    const table = await screen.findByRole('table', { name: '담당자별 유입·전환' });
    await waitFor(() => expect(within(table).getByText('직접 유입(코드 없음)')).toBeTruthy());
  });
  it('오류 시나리오: 첫 제출 실패 → 입력 유지 → 다시 시도 성공', async () => {
    renderDemo('seed=42&scenario=error');
    await screen.findByTestId('pl-landing');
    fillForm();
    expect(await screen.findByText(LANDING_CONTENT.ko.form.failure)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: LANDING_CONTENT.ko.form.retry }));
    expect(await screen.findByText(/신청서를 저장했습니다/)).toBeTruthy();
  });
  it('툴바 데이터 추가 = 가상 트래픽 한 묶음', async () => {
    renderDemo();
    await screen.findByTestId('pl-landing');
    fireEvent.click(screen.getByRole('button', { name: '데이터 추가' }));
    expect(await screen.findByText(/가상 방문 \d+건 · 신청 \d+건을 추가했습니다\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: '유입 통계' }));
    const visits = await screen.findByTestId('pl-kpi-visits');
    await waitFor(() => expect(Number(visits.querySelector('dd')?.textContent)).toBeGreaterThan(baseline.totals.visits));
  });
});

describe('Partner Landing 데모(추가: 방문 기록·방문 연결·탭)', () => {
  it('방문을 기록한 뒤 주소에서 ref·hl 만 지운다(시드는 남김), StrictMode 에서도 한 번만 기록', async () => {
    renderDemo('seed=42&ref=demo-manager-c-03&hl=en', true);
    await screen.findByText(/방문 1건을 기록했습니다 · 코드 demo-manager-c-03/);
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('?seed=42'));
    expect(await managerCounts('Demo Manager C')).toEqual([baseRow('demo-manager-c-03').visits + 1, baseRow('demo-manager-c-03').applications]);
  });
  it('한 방문에는 신청 하나: 두 번째 신청은 오류 없이 직접 유입으로 저장된다', async () => {
    renderDemo('seed=42&ref=demo-manager-b-02&hl=ko');
    await screen.findByText(/방문 1건을 기록했습니다/);
    fillForm();
    await screen.findByText(/신청서를 저장했습니다/);
    fillForm();
    await waitFor(() => expect(screen.getAllByText(/신청서를 저장했습니다/)).toHaveLength(1));
    await screen.findByText(/접수 번호 app-\d{4}\)$/);
    expect(await managerCounts('Demo Manager B')).toEqual([baseRow('demo-manager-b-02').visits + 1, baseRow('demo-manager-b-02').applications + 1]);
    const table = screen.getByRole('table', { name: '담당자별 유입·전환' });
    expect(within(table).getByText('직접 유입(코드 없음)')).toBeTruthy();
  });
  it('탭: Home·End 로 이동, aria-controls 는 선택된 탭에만, 패널마다 화면 읽기용 제목', async () => {
    renderDemo();
    const landingTab = await screen.findByRole('tab', { name: '랜딩 미리보기' });
    landingTab.focus();
    fireEvent.keyDown(landingTab, { key: 'End' });
    const statsTab = screen.getByRole('tab', { name: '유입 통계' });
    expect(document.activeElement).toBe(statsTab);
    expect(statsTab.getAttribute('aria-controls')).toBeTruthy();
    expect(landingTab.getAttribute('aria-controls')).toBeNull();
    const panel = screen.getByRole('tabpanel');
    expect(panel.getAttribute('tabindex')).toBe('0');
    expect(within(panel).getByRole('heading', { level: 2, name: '유입 통계' })).toBeTruthy();
    fireEvent.keyDown(statsTab, { key: 'Home' });
    expect(document.activeElement).toBe(landingTab);
  });
});

describe('툴바 데이터 추가(UI 검토 반영)', () => {
  it('담당자가 없으면 일반 실패 대신 "먼저 담당자를 등록하세요" 정보 알림', async () => {
    renderDemo('seed=42&scenario=empty');
    await screen.findByTestId('pl-landing');
    fireEvent.click(screen.getByRole('button', { name: '데이터 추가' }));
    const toast = (await screen.findByText('먼저 담당자를 등록하세요.')).closest('[data-testid="toast"]');
    expect(toast?.className).toContain('toast-info');
    expect(screen.queryByText('데이터를 추가하지 못했습니다. 다시 시도하세요.')).toBeNull();
  });
});
