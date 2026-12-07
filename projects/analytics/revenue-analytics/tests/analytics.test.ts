import { describe, expect, it } from 'vitest';
import { toCsv } from '@shared/demo-kit/csv';
import {
  contentDaily, DAILY_CSV_COLUMNS, dailyTable, dailyTotals, daysInMonth,
  partnerRanking, partnerTop, paymentSummary, prevMonth, ranking, RANKING_CSV_COLUMNS, recentPaymentDays,
} from '../analytics';
import { CATALOG, row } from './helpers';

const ROWS = [
  row('2026-05-01', 'ttl-001', 'ch-dom', 100),
  row('2026-05-02', 'ttl-001', 'ch-dom', 50),
  row('2026-06-01', 'ttl-001', 'ch-dom', 200),
  row('2026-06-01', 'ttl-002', 'ch-intl', 100),
  row('2026-06-02', 'ttl-001', 'ch-dom', 150, 3),
  row('2026-06-02', 'ttl-002', 'ch-intl', 50, 2),
];

describe('daysInMonth·prevMonth', () => {
  it('달력 계산', () => {
    expect(daysInMonth('2026-02')).toBe(28);
    expect(prevMonth('2026-01')).toBe('2025-12');
  });
});

describe('dailyTotals', () => {
  it('행이 없는 날은 0', () => {
    expect(dailyTotals(ROWS, '2026-05-31', '2026-06-02')).toEqual([
      { label: '05-31', value: 0 },
      { label: '06-01', value: 300 },
      { label: '06-02', value: 200 },
    ]);
  });
});

describe('ranking', () => {
  it('금액순 순위·점유율·수량, 직전 기간이 없으면 change null', () => {
    expect(ranking(ROWS, CATALOG.contents, '2026-06-01', '2026-06-02')).toEqual([
        { rank: 1, prevRank: null, contentId: 'ttl-001', name: 'Project Tide 01', partner: 'Studio Iris-01', partnerId: 'ptn-001', type: 'Game', amount: 350, units: 4, buyers: 4, share: 0.7, change: null },
        { rank: 2, prevRank: null, contentId: 'ttl-002', name: 'Project Ember 02', partner: 'Studio Rook-02', partnerId: 'ptn-002', type: 'Music', amount: 150, units: 3, buyers: 3, share: 0.3, change: null },
    ]);
  });
  it('직전 같은 길이 기간 대비와 CSV', () => {
    const r = ranking(ROWS, CATALOG.contents, '2026-06-02', '2026-06-02');
    expect(r.map((x) => [x.contentId, x.amount, x.change])).toEqual([
      ['ttl-001', 150, -0.25],
      ['ttl-002', 50, -0.5],
    ]);
    expect(r.map((x) => [x.contentId, x.prevRank])).toEqual([
      ['ttl-001', 1],
      ['ttl-002', 2],
    ]);
    expect(toCsv(r, RANKING_CSV_COLUMNS).split('\r\n').slice(0, 2)).toEqual([
      'rank,prev_rank,content_id,content_name,partner,type,amount_virtual,units,buyers,share_pct,change_pct',
      '1,1,ttl-001,Project Tide 01,Studio Iris-01,Game,150,3,3,75,-25',
    ]);
  });
});

describe('partnerRanking·partnerTop·contentDaily', () => {
  it('파트너 랭킹: 금액·구매자·콘텐츠 수·점유율, 국가·담당자 이름', () => {
    expect(partnerRanking(ROWS, CATALOG, '2026-06-01', '2026-06-02')).toEqual([
      { rank: 1, partnerId: 'ptn-001', name: 'Studio Iris-01', country: 'KR', manager: 'Demo Manager A', amount: 350, buyers: 4, contents: 1, share: 0.7, change: null },
      { rank: 2, partnerId: 'ptn-002', name: 'Studio Rook-02', country: 'JP', manager: 'Demo Manager B', amount: 150, buyers: 3, contents: 1, share: 0.3, change: null },
    ]);
    expect(partnerRanking(ROWS, CATALOG, '2026-06-02', '2026-06-02')[0].change).toBe(-0.25);
  });
  it('파트너 상위 콘텐츠는 그 파트너 안 점유율', () => {
    expect(partnerTop(ROWS, CATALOG, 'ptn-002', '2026-06-01', '2026-06-02').map((r) => [r.contentId, r.share])).toEqual([['ttl-002', 1]]);
  });
  it('콘텐츠 하나의 일별 금액', () => {
    expect(contentDaily(ROWS, 'ttl-002', '2026-05-31', '2026-06-02').map((p) => p.value)).toEqual([0, 100, 50]);
  });
});

describe('dailyTable·결제수단', () => {
  const DAYS = [
    row('2026-06-01', 'ttl-001', 'ch-dom', 100, 2, 'pm-card', 1, 20),
    row('2026-06-01', 'ttl-002', 'ch-intl', 50, 1, 'pm-wallet'),
    row('2026-06-03', 'ttl-001', 'ch-dom', 30),
  ];
  it('날마다 한 줄(빈 날 0), 순액 = 금액 − 취소, 콘텐츠 수', () => {
    const t = dailyTable(DAYS, '2026-06-01', '2026-06-03');
    expect(t).toEqual([
      { date: '2026-06-01', amount: 150, cancel: 20, net: 130, units: 3, buyers: 2, contents: 2 },
      { date: '2026-06-02', amount: 0, cancel: 0, net: 0, units: 0, buyers: 0, contents: 0 },
      { date: '2026-06-03', amount: 30, cancel: 0, net: 30, units: 1, buyers: 1, contents: 1 },
    ]);
    expect(toCsv(t, DAILY_CSV_COLUMNS).split('\r\n').slice(0, 2)).toEqual([
      'date,amount_virtual,cancel_virtual,net_virtual,units,buyers,contents',
      '2026-06-01,150,20,130,3,2,2',
    ]);
  });
  it('결제수단 요약: 카탈로그의 모든 결제수단, 금액순, 점유율·건당 금액', () => {
    const s = paymentSummary(DAYS, CATALOG.payments, '2026-06-01', '2026-06-03');
    expect(s.total).toBe(180);
    expect(s.rows).toEqual([
      { paymentId: 'pm-card', amount: 130, cancel: 20, units: 3, buyers: 2, share: 130 / 180, avgTicket: 130 / 3 },
      { paymentId: 'pm-wallet', amount: 50, cancel: 0, units: 1, buyers: 1, share: 50 / 180, avgTicket: 50 },
    ]);
    expect(paymentSummary([], CATALOG.payments, '2026-06-01', '2026-06-03').rows.map((r) => [r.paymentId, r.share, r.avgTicket])).toEqual([
      ['pm-card', 0, null],
      ['pm-wallet', 0, null],
    ]);
  });
  it('최근 3일 결제수단별 금액', () => {
    expect(recentPaymentDays(DAYS, CATALOG.payments, '2026-06-03')).toEqual({
      dates: ['2026-06-01', '2026-06-02', '2026-06-03'],
      rows: [
        { paymentId: 'pm-card', values: [100, 0, 30] },
        { paymentId: 'pm-wallet', values: [50, 0, 0] },
      ],
    });
  });
});

describe('엔진 규칙 고정(변이 시험에서 발견)', () => {
  it('직전 순위: 직전 기간 금액이 0 인 콘텐츠는 순위가 없다', () => {
    const rows = [row('2026-06-01', 'ttl-001', 'ch-dom', 0), row('2026-06-01', 'ttl-002', 'ch-dom', 50), row('2026-06-02', 'ttl-001', 'ch-dom', 10), row('2026-06-02', 'ttl-002', 'ch-dom', 20)];
    const r = ranking(rows, CATALOG.contents, '2026-06-02', '2026-06-02');
    expect(r.map((x) => [x.contentId, x.prevRank])).toEqual([['ttl-002', 1], ['ttl-001', null]]);
  });
  it('직전 순위: 금액이 같으면 id 순', () => {
    const rows = [row('2026-06-01', 'ttl-002', 'ch-dom', 50), row('2026-06-01', 'ttl-001', 'ch-dom', 50), row('2026-06-02', 'ttl-001', 'ch-dom', 1), row('2026-06-02', 'ttl-002', 'ch-dom', 1)];
    expect(ranking(rows, CATALOG.contents, '2026-06-02', '2026-06-02').map((x) => x.prevRank)).toEqual([1, 2]);
  });
  it('금액 0 행만 있는 날·파트너는 콘텐츠 수 0', () => {
    expect(dailyTable([row('2026-06-01', 'ttl-001', 'ch-dom', 0)], '2026-06-01', '2026-06-01')[0].contents).toBe(0);
    expect(partnerRanking([row('2026-06-01', 'ttl-001', 'ch-dom', 0)], CATALOG, '2026-06-01', '2026-06-01')[0].contents).toBe(0);
  });
  it('직전 기간 길이는 현재 기간과 같다: 하루를 고르면 직전은 하루 전뿐', () => {
    const rows = [row('2026-05-31', 'ttl-001', 'ch-dom', 100), row('2026-06-02', 'ttl-001', 'ch-dom', 50)];
    expect(ranking(rows, CATALOG.contents, '2026-06-02', '2026-06-02')[0].change).toBeNull();
    expect(partnerRanking(rows, CATALOG, '2026-06-02', '2026-06-02')[0].change).toBeNull();
  });
  it('결제수단 요약은 기간 밖 행을 세지 않는다', () => {
    expect(paymentSummary([row('2026-05-31', 'ttl-001', 'ch-dom', 99)], CATALOG.payments, '2026-06-01', '2026-06-03').total).toBe(0);
  });
});
