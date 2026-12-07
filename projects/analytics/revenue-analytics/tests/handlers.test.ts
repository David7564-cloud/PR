import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import {
  API, STATE_KEY, STATE_VERSION,
  type DatasetView, type IngestNextResult, type LoadResult, type RaState, type SampleFile, type StagedView, type UploadsView,
} from '../domain';
import { initialState } from '../generator';
import { ingestNextDay, worldFor } from '../handlers';
import { setup } from './api-helpers';
import { CSV_HEADER, NOW } from './helpers';

const ONE_ROW = `${CSV_HEADER}\r\n2026-06-24,ttl-001,ch-dom,pm-card,100,5,5,0\r\n`;

describe('데이터셋 조회', () => {
  it('첫 조회에서 합성 세계로 상태를 만들고, 기준일은 적재된 마지막 날', async () => {
    const { call, store } = setup();
    const d = await call<DatasetView>(`GET ${API}/dataset`);
    expect(d).toMatchObject({ asOf: '2026-06-23', pendingDays: 7, latestIngest: { id: 'ing-001', source: 'initial' } });
    expect(d.catalog.channels).toHaveLength(2);
    expect(d.rows.length).toBe(initialState(worldFor(42, 'normal'), NOW.toISOString()).rows.length);
    expect((await store.get<RaState>(STATE_KEY))?.seed).toBe(42);
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다(Agent Office 와 같은 규칙).
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = initialState(worldFor(7, 'normal'), NOW.toISOString());
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/dataset`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/ingest-next`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<RaState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/dataset`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    await call(`GET ${API}/dataset`);
    expect((await store.get<RaState>(STATE_KEY))?.seed).toBe(42);
  });
  it('오류 시나리오: 첫 조회만 실패하고 다시 시도하면 성공(품질 문제 기록 포함)', async () => {
    const { call } = setup('error');
    await expect(call(`GET ${API}/dataset`)).rejects.toMatchObject({ code: 'SIMULATED_FAILURE' });
    const d = await call<DatasetView>(`GET ${API}/dataset`);
    expect(d.latestIngest?.counts.malformed).toBeGreaterThan(0);
  });
  it('빈 시나리오: 기준일 없음', async () => {
    const { call } = setup('empty');
    expect(await call<DatasetView>(`GET ${API}/dataset`)).toMatchObject({ asOf: null, rows: [], latestIngest: null, pendingDays: 0 });
  });
  it('저장 버전이 다른 상태(형식이 바뀌기 전에 저장)는 같은 시드·시나리오로 새로 만든다', async () => {
    const { call, store } = setup();
    const old = { ...initialState(worldFor(42, 'normal'), NOW.toISOString()), version: 1, rows: [] };
    await store.set(STATE_KEY, old);
    const d = await call<DatasetView>(`GET ${API}/dataset`);
    expect(d.asOf).toBe('2026-06-23');
    expect((await store.get<RaState>(STATE_KEY))?.version).toBe(STATE_VERSION);
  });
});

describe('CSV 업로드 → 검증 → 적재', () => {
  it('샘플을 올리면 문제 없이 검증되고, 적재하면 기준일이 오늘이 된다', async () => {
    const { call } = setup();
    const sample = await call<SampleFile>(`GET ${API}/sample`);
    const staged = await call<StagedView>(`POST ${API}/uploads`, { fileName: '  sample.csv ', text: sample.csv });
    expect(staged).toMatchObject({ id: 'upl-001', fileName: 'sample.csv', report: { fileError: null, from: '2026-06-24', to: '2026-06-30' } });
    expect(staged.report.counts).toEqual({ malformed: 0, duplicate: 0, existing: 0, 'missing-day': 0 });
    expect((await call<UploadsView>(`GET ${API}/uploads`)).staged?.id).toBe('upl-001');
    const loaded = await call<LoadResult>(`POST ${API}/uploads/upl-001/load`);
    expect(loaded).toMatchObject({ added: staged.report.validRows, asOf: '2026-06-30', ingest: { id: 'ing-002', source: 'upload', fileName: 'sample.csv', at: NOW.toISOString() } });
    expect(await call<DatasetView>(`GET ${API}/dataset`)).toMatchObject({ asOf: '2026-06-30', pendingDays: 0 });
    const uploads = await call<UploadsView>(`GET ${API}/uploads`);
    expect(uploads.staged).toBeNull();
    expect(uploads.history.map((h) => h.id)).toEqual(['ing-002', 'ing-001']);
  });
  it('같은 파일을 다시 올리면 모두 "이미 적재됨"이라 적재할 수 없다', async () => {
    const { call } = setup();
    const { csv } = await call<SampleFile>(`GET ${API}/sample`);
    const first = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'a.csv', text: csv });
    await call(`POST ${API}/uploads/${first.id}/load`);
    const again = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'a.csv', text: csv });
    expect(again.report).toMatchObject({ validRows: 0, counts: { existing: first.report.validRows } });
    await expect(call(`POST ${API}/uploads/${again.id}/load`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('취소·없는 id·잘못된 본문', async () => {
    const { call } = setup();
    const staged = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'one.csv', text: ONE_ROW });
    await expect(call(`POST ${API}/uploads/upl-999/load`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await call(`DELETE ${API}/uploads/${staged.id}`)).toEqual({ id: staged.id });
    expect((await call<UploadsView>(`GET ${API}/uploads`)).staged).toBeNull();
    await expect(call(`DELETE ${API}/uploads/${staged.id}`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(call(`POST ${API}/uploads`, { fileName: 'x.csv' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'text:required' });
    expect((await call<StagedView>(`POST ${API}/uploads`, { text: ONE_ROW })).fileName).toBe('upload.csv');
  });
  it('한 줄 CSV 를 적재하면 그 날이 기준일이 된다', async () => {
    const { call } = setup();
    const staged = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'one.csv', text: ONE_ROW });
    expect(staged.report.validRows).toBe(1);
    expect(await call<LoadResult>(`POST ${API}/uploads/${staged.id}/load`)).toMatchObject({ added: 1, asOf: '2026-06-24' });
  });
  it('오류 시나리오의 샘플은 문제 행이 보고서에 나오고, 통과한 행만 적재된다', async () => {
    const { call } = setup('error');
    const { csv } = await call<SampleFile>(`GET ${API}/sample`);
    const staged = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'e.csv', text: csv });
    expect(staged.report.counts.malformed).toBeGreaterThanOrEqual(3);
    expect(staged.report.counts.duplicate).toBeGreaterThanOrEqual(1);
    expect(staged.report.counts['missing-day']).toBeGreaterThanOrEqual(1);
    expect((await call<LoadResult>(`POST ${API}/uploads/${staged.id}/load`)).added).toBe(staged.report.validRows);
  });
  it('빈 시나리오의 샘플은 머리글만이라 파일 오류', async () => {
    const { call } = setup('empty');
    const { csv } = await call<SampleFile>(`GET ${API}/sample`);
    expect((await call<StagedView>(`POST ${API}/uploads`, { fileName: 'e.csv', text: csv })).report.fileError).toBe('empty');
  });
});

describe('자동 수집(툴바 데이터 추가)', () => {
  it('다음 날 하루치를 적재하고, 오늘까지 다 가져오면 더 없다', async () => {
    const { call } = setup();
    const first = await call<IngestNextResult>(`POST ${API}/ingest-next`);
    expect(first.date).toBe('2026-06-24');
    expect(first.added).toBeGreaterThan(0);
    for (let i = 0; i < 6; i++) await call(`POST ${API}/ingest-next`);
    expect(await call<DatasetView>(`GET ${API}/dataset`)).toMatchObject({ asOf: '2026-06-30', pendingDays: 0, latestIngest: { source: 'auto' } });
    expect(await call<IngestNextResult>(`POST ${API}/ingest-next`)).toEqual({ date: null, added: 0 });
    expect((await call<UploadsView>(`GET ${API}/uploads`)).history.map((h) => h.source)).toEqual(['auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'auto', 'initial']);
  });
  it('검증한 뒤 자동 수집으로 들어온 행은 적재 때 "이미 적재됨"으로 다시 거른다', async () => {
    const { call } = setup();
    const staged = await call<StagedView>(`POST ${API}/uploads`, { fileName: 'one.csv', text: ONE_ROW });
    await call(`POST ${API}/ingest-next`);
    const loaded = await call<LoadResult>(`POST ${API}/uploads/${staged.id}/load`);
    expect(loaded).toMatchObject({ added: 0, ingest: { counts: { existing: 1 } } });
  });
  it('빈 시나리오는 가져올 날짜가 없다', async () => {
    const { call } = setup('empty');
    expect(await call<IngestNextResult>(`POST ${API}/ingest-next`)).toEqual({ date: null, added: 0 });
  });
});

describe('검토 반영: 자동 수집이 한 날짜에 갇히지 않는다', () => {
  const base = worldFor(42, 'normal');
  const at = NOW.toISOString();
  it('그날 행이 모두 형식 오류여도 이력에 남기고 다음에는 다음 날로 넘어간다', () => {
    const world = { ...base, facts: base.facts.map((f) => (f.date === '2026-06-24' ? { ...f, amount: Number.NaN } : f)) };
    const s = initialState(world, at);
    expect(ingestNextDay(s, world, at)).toEqual({ date: '2026-06-24', added: 0 });
    const log = s.ingests[s.ingests.length - 1];
    expect(log).toMatchObject({ source: 'auto', from: '2026-06-24', to: '2026-06-24', added: 0 });
    expect(log.counts.malformed).toBeGreaterThan(0);
    const next = ingestNextDay(s, world, at);
    expect(next.date).toBe('2026-06-25');
    expect(next.added).toBeGreaterThan(0);
  });
  it('그날 행이 하나도 없어도 넘어가고, 오늘을 지나면 더 없다', () => {
    const world = { ...base, facts: base.facts.filter((f) => f.date !== '2026-06-24') };
    const s = initialState(world, at);
    expect(ingestNextDay(s, world, at)).toEqual({ date: '2026-06-24', added: 0 });
    for (let i = 0; i < 6; i++) ingestNextDay(s, world, at);
    expect(ingestNextDay(s, world, at)).toEqual({ date: null, added: 0 });
  });
});
