import { describe, expect, it } from 'vitest';
import { API, diffSnapshots, type JobsData, type ReportData, type RunResponse, type SnapshotData } from '../domain';
import { dailyRanking, ourCatalog } from '../generator';
import { worldFor } from '../handlers';
import { matchToCatalog } from '../match';
import { setup } from './api-helpers';

/** 시도별 "시작-끝:결과" (가상 시각 시:분:초). */
const times = (r: RunResponse['runs'][number]) => r.attempts.map((a) => `${a.startedAt.slice(11, 19)}-${a.finishedAt.slice(11, 19)}:${a.ok ? 'ok' : a.error}`);

describe('작업 상태 조회', () => {
  it('정상: 세 작업 모두 정상, 가상 시각은 오늘 08:00, 이력 최신순', async () => {
    const { call } = setup();
    const d = await call<JobsData>(`GET ${API}/jobs`);
    expect(d).toMatchObject({ now: '2026-06-30T08:00:00.000Z', today: '2026-06-30' });
    expect(d.reports[0]).toBe('2026-06-29');
    expect(d.jobs.map((j) => [j.jobId, j.status])).toEqual([
      ['catalog-sync', 'ok'],
      ['rank-collect', 'ok'],
      ['report-build', 'ok'],
    ]);
    expect(d.jobs[1].lastSuccessAt).toBe('2026-06-29T08:00:20.000Z');
    expect(d.history).toHaveLength(40);
    expect(d.history[0]).toMatchObject({ jobId: 'catalog-sync', slot: '2026-06-30', status: 'success' });
  });
  it('오류: 카탈로그 지연 경고와 회차 누락 기록', async () => {
    const { call } = setup('error');
    const d = await call<JobsData>(`GET ${API}/jobs`);
    expect(d.jobs[0]).toMatchObject({ jobId: 'catalog-sync', status: 'stale', consecutiveFailures: 3, lastSuccessAt: '2026-06-26T07:01:10.000Z' });
    expect(d.jobs[1]).toMatchObject({ status: 'ok', lastSuccessAt: '2026-06-29T08:01:10.000Z' });
    expect(d.history.filter((h) => h.status === 'missed').map((h) => `${h.jobId}:${h.slot}`).sort()).toEqual([
      'catalog-sync:2026-06-27',
      'catalog-sync:2026-06-28',
      'catalog-sync:2026-06-29',
      'rank-collect:2026-06-27',
      'report-build:2026-06-25',
      'report-build:2026-06-27',
    ]);
  });
  it('빈 시나리오: 기록 없음', async () => {
    const { call } = setup('empty');
    const d = await call<JobsData>(`GET ${API}/jobs`);
    expect(d.jobs.every((j) => j.status === 'no-data')).toBe(true);
    expect(d.history).toEqual([]);
    expect(d.reports).toEqual([]);
  });
});

describe('작업 실행', () => {
  it('정상: 수집 성공 뒤 리포트까지 이어서 만들고, 스냅샷 최신일이 오늘이 된다', async () => {
    const { call } = setup();
    const { runs } = await call<RunResponse>(`POST ${API}/jobs/rank-collect/run`);
    expect(runs.map((r) => [r.jobId, r.label, r.status])).toEqual([
      ['rank-collect', '2026-06-30', 'success'],
      ['report-build', '2026-06-30', 'success'],
    ]);
    expect(runs.map(times)).toEqual([['08:00:00-08:00:20:ok'], ['08:00:20-08:00:40:ok']]);
    expect(runs[0].id).toMatch(/^rank-collect-\d+-\d+$/);
    expect(await call<SnapshotData>(`GET ${API}/snapshot`)).toMatchObject({ date: '2026-06-30', prevDate: '2026-06-29' });
    const report = await call<ReportData>(`GET ${API}/report`);
    expect(report).toMatchObject({ date: '2026-06-30', builtAt: '2026-06-30T08:00:40.000Z', to: 'market-team@example.com' });
    expect(report.channels).toHaveLength(3);
    const jobs = await call<JobsData>(`GET ${API}/jobs`);
    expect(jobs.now).toBe('2026-06-30T08:00:40.000Z');
    expect(jobs.jobs[1]).toMatchObject({ status: 'ok', lastSuccessAt: '2026-06-30T08:00:20.000Z' });
  });
  it('오류: 오늘 첫 수집은 모든 시도가 실패(30초·60초 백오프), 다시 실행하면 재시도로 성공', async () => {
    const { call } = setup('error');
    const first = (await call<RunResponse>(`POST ${API}/jobs/rank-collect/run`)).runs;
    expect(first.map((r) => r.status)).toEqual(['failed']);
    expect(times(first[0])).toEqual([
      '08:00:00-08:00:20:SOURCE_UNAVAILABLE',
      '08:00:50-08:01:10:SOURCE_UNAVAILABLE',
      '08:02:10-08:02:30:SOURCE_UNAVAILABLE',
    ]);
    expect((await call<JobsData>(`GET ${API}/jobs`)).jobs[1]).toMatchObject({ status: 'failing', consecutiveFailures: 1 });
    await expect(call(`GET ${API}/report?date=2026-06-30`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    const second = (await call<RunResponse>(`POST ${API}/jobs/rank-collect/run`)).runs;
    expect(second.map((r) => r.status)).toEqual(['success', 'success']);
    expect(times(second[0])).toEqual(['08:02:30-08:02:50:SOURCE_TIMEOUT', '08:03:20-08:03:40:ok']);
    expect((await call<JobsData>(`GET ${API}/jobs`)).jobs[1]).toMatchObject({ status: 'ok', consecutiveFailures: 0 });
  });
  it('오류: 카탈로그 동기화를 다시 돌리면 지연 경고가 풀린다', async () => {
    const { call } = setup('error');
    const { runs } = await call<RunResponse>(`POST ${API}/jobs/catalog-sync/run`);
    expect(runs[0].attempts.map((a) => a.ok)).toEqual([false, true]);
    expect((await call<JobsData>(`GET ${API}/jobs`)).jobs[0]).toMatchObject({ status: 'ok', stale: false, consecutiveFailures: 0 });
    expect((await call<SnapshotData>(`GET ${API}/snapshot`)).catalogStale).toBe(false);
  });
  it('빈 시나리오: 수집해도 행은 없고, 실행한 작업만 기록이 생긴다', async () => {
    const { call } = setup('empty');
    const { runs } = await call<RunResponse>(`POST ${API}/jobs/rank-collect/run`);
    expect(runs.map((r) => r.status)).toEqual(['success', 'success']);
    expect(await call<SnapshotData>(`GET ${API}/snapshot`)).toMatchObject({ date: '2026-06-30', rows: [] });
    expect((await call<JobsData>(`GET ${API}/jobs`)).jobs.map((j) => j.status)).toEqual(['no-data', 'ok', 'ok']);
  });
  it('빈 시나리오: 수집 없이 리포트만 실행하면 실패가 헬스에 드러난다(예정 시각 전 실행)', async () => {
    const { call } = setup('empty');
    const { runs } = await call<RunResponse>(`POST ${API}/jobs/report-build/run`);
    expect(runs.map((r) => r.status)).toEqual(['failed']);
    // 수집 안 된 회차는 다시 시도해도 바뀌지 않는 전제 조건 실패: 재시도·백오프 없이 한 번만 시도하고 실패로 남긴다.
    expect(times(runs[0])).toEqual(['08:00:00-08:00:20:NOT_COLLECTED']);
    const report = (await call<JobsData>(`GET ${API}/jobs`)).jobs[2];
    expect(report.status).not.toBe('ok');
    expect(report).toMatchObject({ consecutiveFailures: 1, slots: [{ slot: '2026-06-30', status: 'failed' }] });
  });
  it('없는 작업·없는 리포트, 기본 리포트는 최신', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/jobs/nope/run`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(`GET ${API}/report?date=2026-06-30`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await call<ReportData>(`GET ${API}/report`)).date).toBe('2026-06-29');
  });
});

describe('리포트 관심 목록 고정', () => {
  it('리포트의 관심 콘텐츠는 만들 때의 목록이고, 뒤에 관심 목록을 바꿔도 지난 리포트는 그대로다', async () => {
    const { call } = setup();
    const rows = (await call<SnapshotData>(`GET ${API}/snapshot`)).rows;
    await call(`POST ${API}/watchlist`, { itemId: rows[0].itemId, name: rows[0].name });
    await call(`POST ${API}/jobs/rank-collect/run`);
    const before = await call<ReportData>(`GET ${API}/report?date=2026-06-30`);
    expect(before.watch.map((w) => w.itemId)).toEqual([rows[0].itemId]);
    await call(`DELETE ${API}/watchlist/${rows[0].itemId}`);
    await call(`POST ${API}/watchlist`, { itemId: rows[1].itemId, name: rows[1].name });
    expect(await call<ReportData>(`GET ${API}/report?date=2026-06-30`)).toEqual(before);
    // 미리 채운 지난 리포트는 관심 목록이 비어 있던 때 만들어졌다.
    expect((await call<ReportData>(`GET ${API}/report?date=2026-06-29`)).watch).toEqual([]);
  });
});

describe('리포트 내용', () => {
  it('채널별 변동 수·상위 5개, 미취급 신규 진입만 기회 목록에', async () => {
    const { call } = setup();
    const r = await call<ReportData>(`GET ${API}/report?date=2026-06-29`);
    const w = worldFor(42, 'normal');
    const diff = diffSnapshots(dailyRanking(w, 'mkt-2', '2026-06-28'), dailyRanking(w, 'mkt-2', '2026-06-29'));
    expect(r.builtAt).toBe('2026-06-29T08:30:20.000Z');
    expect(r.channels[0].counts).toEqual({ newEntries: diff.newEntries.length, risers: diff.risers.length, dropouts: diff.dropouts.length });
    expect(r.channels[0].newEntries).toEqual(diff.newEntries.slice(0, 5));
    expect(r.opportunities.length).toBeLessThanOrEqual(5);
    const catalog = ourCatalog(w);
    expect(r.opportunities.every((o) => matchToCatalog(o.name, catalog).judgement === 'not-carried')).toBe(true);
  });
});
