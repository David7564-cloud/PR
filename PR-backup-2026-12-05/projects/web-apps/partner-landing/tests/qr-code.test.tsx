// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LandingLang } from '../content';
import type { PlState } from '../domain';
import { STATE_KEY } from '../handlers';
import { qrSvgDocument } from '../src/QrCode';
import { ReferralQr } from '../src/ReferralQr';
import { usePlActions } from '../src/usePlActions';
import { captureDownloads, createTestStore, renderInDemo } from './render';

afterEach(() => vi.restoreAllMocks());

/** 화면은 앱의 실행기(actions)를 받는다. 테스트는 실행기를 함께 두는 하네스로 렌더한다(Market Watch 와 같은 방식). */
function Qr({ onOpenLink = () => {} }: { onOpenLink?: (code: string, lang: LandingLang) => void }) {
  return <ReferralQr actions={usePlActions()} onOpenLink={onOpenLink} />;
}

describe('qrSvgDocument', () => {
  it('독립 SVG 문서: 네임스페이스·제목(이스케이프)·흰 바탕', () => {
    const svg = qrSvgDocument('#/demo/partner-landing?ref=a-01&hl=ko', 'A & B');
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
    expect(svg).toContain('<title>A &amp; B</title>');
    expect(svg).toContain('fill="#ffffff"');
    expect(svg.endsWith('</svg>')).toBe(true);
  });
});

describe('추천 QR 화면', () => {
  it('빈 시나리오: 빈 상태 → 빈 이름 오류 → 등록하면 코드·QR·링크, 언어 바꾸면 링크도 바뀜', async () => {
    const onOpenLink = vi.fn();
    renderInDemo(<Qr onOpenLink={onOpenLink} />, 'seed=42&scenario=empty');
    expect(await screen.findByText('등록된 담당자가 없습니다')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByText('이름을 입력하세요.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('담당자 이름(가상)'), { target: { value: 'Sample Owner' } });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByText('sample-owner-01', { selector: 'code' })).toBeTruthy();
    const qr = await screen.findByRole('img', { name: 'Sample Owner 담당자의 추천 링크 QR 코드' });
    expect(qr.getAttribute('data-version')).toBe('4');
    expect(screen.getByTestId('pl-qr-link').textContent).toBe('#/demo/partner-landing?ref=sample-owner-01&hl=ko');
    fireEvent.change(screen.getByLabelText('QR 랜딩 언어'), { target: { value: 'ja' } });
    expect(screen.getByTestId('pl-qr-link').textContent).toBe('#/demo/partner-landing?ref=sample-owner-01&hl=ja');
    fireEvent.click(screen.getByRole('button', { name: '이 링크로 방문 시뮬레이션' }));
    expect(onOpenLink).toHaveBeenCalledWith('sample-owner-01', 'ja');
  });
  it('정상: 다른 담당자 QR 보기, 중복 이름 오류, 삭제(확인)', async () => {
    renderInDemo(<Qr />);
    fireEvent.click(await screen.findByRole('button', { name: 'QR 보기: Demo Manager B' }));
    expect(screen.getByRole('heading', { name: 'Demo Manager B · 추천 QR' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('담당자 이름(가상)'), { target: { value: 'demo manager a' } });
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByText('같은 이름의 담당자가 있습니다.')).toBeTruthy();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '삭제: Demo Manager B' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'QR 보기: Demo Manager B' })).toBeNull());
    const table = screen.getByRole('table', { name: '담당자별 추천 코드' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
  });
  it('SVG 저장은 svg Blob 하나를 내려받는다', async () => {
    renderInDemo(<Qr />);
    await screen.findByRole('img', { name: /추천 링크 QR 코드/ });
    const blobs = captureDownloads(() => vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}));
    fireEvent.click(screen.getByRole('button', { name: 'SVG 저장' }));
    expect(blobs).toHaveLength(1);
    expect(blobs[0].type).toBe('image/svg+xml');
    expect(blobs[0].size).toBeGreaterThan(500);
  });
});

describe('추천 QR 화면(추가: 접근성·처리 중 가드·오류)', () => {
  it('QR 은 담긴 상대 링크를 접근 설명으로 갖고, 테마와 무관하게 흰 바탕·검은 모듈', async () => {
    renderInDemo(<Qr />);
    const qr = await screen.findByRole('img', { name: 'Demo Manager A 담당자의 추천 링크 QR 코드' });
    const desc = document.getElementById(qr.getAttribute('aria-describedby') ?? '');
    expect(desc?.textContent).toBe('QR 에 담긴 링크: #/demo/partner-landing?ref=demo-manager-a-01&hl=ko');
    expect(qr.querySelector('rect')?.getAttribute('fill')).toBe('#ffffff');
    expect(qr.querySelector('path')?.getAttribute('fill')).toBe('#000000');
  });
  it('이름 오류는 role=alert 하나로 알리고 입력으로 포커스한다', async () => {
    renderInDemo(<Qr />, 'seed=42&scenario=empty');
    await screen.findByText('등록된 담당자가 없습니다');
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('이름을 입력하세요.');
    const input = screen.getByLabelText('담당자 이름(가상)');
    await waitFor(() => expect(document.activeElement).toBe(input));
    expect(input.getAttribute('aria-describedby')).toBe(alert.id);
  });
  it('처리 중에는 등록 버튼이 aria-disabled 이고 다시 눌러도 한 번만 보낸다', async () => {
    const store = createTestStore();
    renderInDemo(<Qr />, 'seed=42&scenario=empty', store);
    await screen.findByText('등록된 담당자가 없습니다');
    fireEvent.change(screen.getByLabelText('담당자 이름(가상)'), { target: { value: 'Sample Owner' } });
    const release = store.hold();
    const button = screen.getByRole('button', { name: '등록' });
    fireEvent.click(button);
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBe('true'));
    expect(button.hasAttribute('disabled')).toBe(false);
    fireEvent.click(button);
    act(() => release());
    expect(await screen.findByText('sample-owner-01', { selector: 'code' })).toBeTruthy();
    await waitFor(() => expect(button.getAttribute('aria-disabled')).toBeNull());
    expect(screen.queryByText('같은 이름의 담당자가 있습니다.')).toBeNull();
    const state = (await store.get<PlState>(STATE_KEY))!;
    expect(state.managers).toHaveLength(1);
  });
  it('삭제 뒤 포커스는 다음 담당자의 삭제 버튼', async () => {
    renderInDemo(<Qr />);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(await screen.findByRole('button', { name: '삭제: Demo Manager B' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: '삭제: Demo Manager C' })));
  });
  it('이미 없는 담당자 삭제는 사유 + 다음 할 일을 알리고 목록을 다시 읽는다', async () => {
    const store = createTestStore();
    renderInDemo(<Qr />, 'seed=42', store);
    await screen.findByRole('button', { name: '삭제: Demo Manager B' });
    const s = (await store.get<PlState>(STATE_KEY))!;
    await store.set(STATE_KEY, { ...s, managers: s.managers.filter((m) => m.code !== 'demo-manager-b-02') });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: '삭제: Demo Manager B' }));
    expect(await screen.findByText('대상을 찾을 수 없음 · 목록을 다시 읽었으니 현재 목록에서 고르세요')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('button', { name: '삭제: Demo Manager B' })).toBeNull());
  });
  it('다시 읽기 실패는 마지막 목록을 둔 채 알림, 다시 시도하면 회복', async () => {
    const store = createTestStore();
    renderInDemo(<Qr />, 'seed=42', store);
    await screen.findByRole('button', { name: '삭제: Demo Manager B' });
    fireEvent.change(screen.getByLabelText('담당자 이름(가상)'), { target: { value: 'Sample Owner' } });
    store.failAfterNextWrite();
    fireEvent.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByTestId('pl-stale')).toBeTruthy();
    expect(screen.getByRole('button', { name: '삭제: Demo Manager B' })).toBeTruthy();
    store.fail = false;
    fireEvent.click(within(screen.getByTestId('pl-stale')).getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(screen.queryByTestId('pl-stale')).toBeNull());
    expect(screen.getByText('sample-owner-05', { selector: 'code' })).toBeTruthy();
  });
  it('첫 조회 실패 → 다시 시도로 회복하면 화면으로 포커스', async () => {
    const store = createTestStore();
    store.fail = true;
    renderInDemo(<Qr />, 'seed=42', store);
    const retry = await screen.findByRole('button', { name: '다시 시도' });
    store.fail = false;
    fireEvent.click(retry);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('pl-qr-screen')));
  });
});

describe('QR 랜딩 언어 기본값(UI 검토 반영)', () => {
  afterEach(() => localStorage.removeItem('dp:lang'));
  it('사이트 언어가 영어면 QR 의 랜딩 언어도 영어로 시작한다', async () => {
    localStorage.setItem('dp:lang', 'en');
    renderInDemo(<Qr />);
    await screen.findByRole('img', { name: 'QR code of the referral link for Demo Manager A' });
    expect(screen.getByTestId('pl-qr-link').textContent).toBe('#/demo/partner-landing?ref=demo-manager-a-01&hl=en');
    expect((screen.getByLabelText('Landing language in the QR') as HTMLSelectElement).value).toBe('en');
  });
  it('사이트 언어가 한국어면 한국어로 시작한다', async () => {
    renderInDemo(<Qr />);
    await screen.findByRole('img', { name: /Demo Manager A 담당자의 추천 링크 QR 코드/ });
    expect(screen.getByTestId('pl-qr-link').textContent).toBe('#/demo/partner-landing?ref=demo-manager-a-01&hl=ko');
  });
});
