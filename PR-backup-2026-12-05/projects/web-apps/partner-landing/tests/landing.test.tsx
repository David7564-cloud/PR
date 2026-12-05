// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@shared/i18n/I18nProvider';
import { MockApiError } from '@shared/mock-api/types';
import { LANDING_CONTENT, type LandingLang } from '../content';
import type { ApplyValues } from '../src/ApplyForm';
import { Landing } from '../src/Landing';

type Submit = (values: ApplyValues) => Promise<string>;

function renderLanding(lang: LandingLang = 'ko', onSubmit: Submit = vi.fn<Submit>(async () => 'app-0001')) {
  const onLangChange = vi.fn();
  render(
    <I18nProvider>
      <Landing lang={lang} onLangChange={onLangChange} onSubmit={onSubmit} />
    </I18nProvider>,
  );
  return { onLangChange, onSubmit };
}

function fillValid(lang: LandingLang = 'ko', email = 'sample.team@example.com') {
  const f = LANDING_CONTENT[lang].form;
  fireEvent.change(screen.getByLabelText(f.company), { target: { value: 'Studio Sample-01' } });
  fireEvent.change(screen.getByLabelText(f.contact), { target: { value: 'Demo Contact 01' } });
  fireEvent.change(screen.getByLabelText(f.email), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(f.contentType), { target: { value: 'Webtoon' } });
  fireEvent.click(screen.getByLabelText(f.consent));
}

describe('랜딩', () => {
  it('고지·혜택 3·사례 2·FAQ 3, 본문 lang 속성', () => {
    renderLanding();
    const article = screen.getByTestId('pl-landing');
    expect(article.getAttribute('lang')).toBe('ko');
    expect(within(article).getByText(LANDING_CONTENT.ko.notice)).toBeTruthy();
    expect(within(article).getAllByRole('listitem')).toHaveLength(5);
    expect(article.querySelectorAll('details')).toHaveLength(3);
    // UI 검토 Minor 4: 탭 패널의 화면 읽기용 h2 아래에 오도록 히어로 제목은 h3, 구역 h4, 카드 h5
    expect(within(article).getByRole('heading', { level: 3 }).textContent).toBe(LANDING_CONTENT.ko.hero.title);
    expect(within(article).queryAllByRole('heading', { level: 2 })).toHaveLength(0);
    expect(within(article).getAllByRole('heading', { level: 4 }).map((h) => h.textContent)).toEqual([
      LANDING_CONTENT.ko.benefitsTitle,
      LANDING_CONTENT.ko.casesTitle,
      LANDING_CONTENT.ko.faqTitle,
      LANDING_CONTENT.ko.form.title,
    ]);
    expect(within(article).getAllByRole('heading', { level: 5 })).toHaveLength(5);
  });
  it('언어 버튼: 현재 언어는 aria-pressed, 다른 언어를 누르면 onLangChange', () => {
    const { onLangChange } = renderLanding();
    const group = screen.getByRole('group', { name: '랜딩 언어' });
    expect(within(group).getByRole('button', { name: '한국어' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: '日本語' }));
    expect(onLangChange).toHaveBeenCalledWith('ja');
  });
  it('일본어 랜딩은 일본어 라벨과 오류 문구', () => {
    renderLanding('ja');
    expect(screen.getByTestId('pl-landing').getAttribute('lang')).toBe('ja');
    fireEvent.click(screen.getByRole('button', { name: LANDING_CONTENT.ja.form.submit }));
    expect(screen.getAllByText(LANDING_CONTENT.ja.form.errors.required)).toHaveLength(4);
    expect(screen.getByText(LANDING_CONTENT.ja.form.errors.consent)).toBeTruthy();
    expect(screen.getByLabelText(LANDING_CONTENT.ja.form.company).getAttribute('aria-invalid')).toBe('true');
  });
  it('example.com 외 주소는 거부하고 저장하지 않는다', () => {
    const { onSubmit } = renderLanding();
    fillValid('ko', `team${'@'}other.test`);
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    expect(screen.getByText('example.com 주소만 입력할 수 있습니다.')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('검증 통과 → onSubmit → 접수 번호, 폼 비움', async () => {
    const { onSubmit } = renderLanding();
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    expect(await screen.findByText('신청서를 저장했습니다. (접수 번호 app-0001)')).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledWith({
      company: 'Studio Sample-01',
      contact: 'Demo Contact 01',
      email: 'sample.team@example.com',
      contentType: 'Webtoon',
      message: '',
      consent: true,
    });
    expect((screen.getByLabelText('회사·팀 이름') as HTMLInputElement).value).toBe('');
  });
  it('저장 실패 → 실패 안내(입력 유지) → 다시 시도하면 성공', async () => {
    const onSubmit = vi.fn<Submit>().mockRejectedValueOnce(new Error('x')).mockResolvedValueOnce('app-0002');
    renderLanding('en', onSubmit);
    fillValid('en');
    fireEvent.click(screen.getByRole('button', { name: 'Save application' }));
    expect(await screen.findByText(LANDING_CONTENT.en.form.failure)).toBeTruthy();
    expect((screen.getByLabelText('Company or team name') as HTMLInputElement).value).toBe('Studio Sample-01');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Application saved. (Reference app-0002)')).toBeTruthy();
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });
});

describe('랜딩(추가: 오류·처리 중·포커스)', () => {
  it('검증 오류는 role=alert 로 알리고 첫 오류 칸으로 포커스한다', async () => {
    renderLanding();
    fireEvent.change(screen.getByLabelText('회사·팀 이름'), { target: { value: 'Studio Sample-01' } });
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    const contact = screen.getByLabelText('담당자 이름');
    await waitFor(() => expect(document.activeElement).toBe(contact));
    const err = document.getElementById(contact.getAttribute('aria-describedby') ?? '');
    expect(err?.getAttribute('role')).toBe('alert');
    expect(err?.textContent).toBe('필수 항목입니다.');
  });
  it('저장 중에는 버튼이 aria-disabled(저장 중…)이고 다시 눌러도 한 번만 보낸다', async () => {
    let resolve: (id: string) => void = () => {};
    const onSubmit = vi.fn<Submit>(() => new Promise<string>((r) => (resolve = r)));
    renderLanding('ko', onSubmit);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    const busy = await screen.findByRole('button', { name: '저장 중…' });
    expect(busy.getAttribute('aria-disabled')).toBe('true');
    expect(busy.hasAttribute('disabled')).toBe(false);
    fireEvent.click(busy);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => resolve('app-0003'));
    expect(await screen.findByText('신청서를 저장했습니다. (접수 번호 app-0003)')).toBeTruthy();
    expect(screen.getByRole('button', { name: '신청서 저장' }).getAttribute('aria-disabled')).toBeNull();
  });
  it('다시 해도 같은 결과인 실패(방문 이미 사용 등)는 다시 시도 버튼 없이 다음 할 일을 안내한다', async () => {
    const onSubmit = vi.fn<Submit>().mockRejectedValue(new MockApiError('VALIDATION', 'visit:used'));
    renderLanding('ja', onSubmit);
    fillValid('ja');
    fireEvent.click(screen.getByRole('button', { name: LANDING_CONTENT.ja.form.submit }));
    expect(await screen.findByText(LANDING_CONTENT.ja.form.failureFinal)).toBeTruthy();
    expect(screen.queryByRole('button', { name: LANDING_CONTENT.ja.form.retry })).toBeNull();
  });
  it('시뮬레이션 실패는 다시 시도를 권한다', async () => {
    const onSubmit = vi.fn<Submit>().mockRejectedValueOnce(new MockApiError('SIMULATED_FAILURE', 'x')).mockResolvedValueOnce('app-0004');
    renderLanding('zh', onSubmit);
    fillValid('zh');
    fireEvent.click(screen.getByRole('button', { name: LANDING_CONTENT.zh.form.submit }));
    fireEvent.click(await screen.findByRole('button', { name: LANDING_CONTENT.zh.form.retry }));
    expect(await screen.findByText('申请已保存。（编号 app-0004）')).toBeTruthy();
  });
  it('서버의 칸 검증 오류는 그 칸에 표시하고 포커스한다', async () => {
    const onSubmit = vi.fn<Submit>().mockRejectedValue(new MockApiError('VALIDATION', 'email:example-only'));
    renderLanding('ko', onSubmit);
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    const email = screen.getByLabelText('이메일');
    await waitFor(() => expect(document.activeElement).toBe(email));
    expect(email.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('example.com 주소만 입력할 수 있습니다.')).toBeTruthy();
    expect(screen.queryByText(LANDING_CONTENT.ko.form.failure)).toBeNull();
  });
  it('저장 위치 고지는 폼 앞에 있고, 신청 버튼은 첫 칸으로 포커스를 옮긴다', () => {
    renderLanding();
    const notice = screen.getByText(LANDING_CONTENT.ko.form.localNotice);
    const form = screen.getByLabelText('회사·팀 이름').closest('form')!;
    expect(notice.compareDocumentPosition(form) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: LANDING_CONTENT.ko.hero.cta }));
    expect(document.activeElement).toBe(screen.getByLabelText('회사·팀 이름'));
  });
  it('저장 결과는 늘 있는 상태 영역 하나로 알린다', async () => {
    renderLanding();
    const region = screen.getByTestId('pl-apply-status');
    expect(region.getAttribute('role')).toBe('status');
    fillValid();
    fireEvent.click(screen.getByRole('button', { name: '신청서 저장' }));
    await screen.findByText('신청서를 저장했습니다. (접수 번호 app-0001)');
    expect(screen.getByTestId('pl-apply-status')).toBe(region);
  });
});
