// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation, useNavigationType } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { dateCodec, enumCodec, listCodec, useQueryState, type QuerySchema } from '@shared/demo-kit/useQueryState';

interface S { tab: 'a' | 'b'; ids: string[]; from: string }
const SCHEMA: QuerySchema<S> = { tab: enumCodec(['a', 'b'] as const, 'a'), ids: listCodec(), from: dateCodec };
let setter: (patch: Partial<S>) => void = () => {};

function Probe() {
  const [value, set] = useQueryState(SCHEMA);
  setter = set;
  const loc = useLocation();
  return (
    <>
      <output data-testid="value">{JSON.stringify(value)}</output>
      <output data-testid="search">{loc.search}</output>
    </>
  );
}
const view = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Probe />
    </MemoryRouter>,
  );

describe('useQueryState', () => {
  it('잘못된 값은 기본값으로 되돌리고, 목록은 형식이 맞는 값만 중복 없이 남긴다', () => {
    view('/x?seed=7&tab=zzz&ids=p-1,,p-1,bad%20id,p-2&from=2026-02-30');
    expect(screen.getByTestId('value').textContent).toBe('{"tab":"a","ids":["p-1","p-2"],"from":""}');
  });
  it('바꾼 키만 주소에 쓰고 다른 키는 그대로 둔다. 기본값과 빈 목록은 키를 지운다', () => {
    view('/x?seed=7');
    act(() => setter({ tab: 'b', ids: ['p-3'], from: '2026-06-01' }));
    expect(screen.getByTestId('search').textContent).toBe('?seed=7&tab=b&ids=p-3&from=2026-06-01');
    act(() => setter({ tab: 'a', ids: [] }));
    expect(screen.getByTestId('search').textContent).toBe('?seed=7&from=2026-06-01');
  });
  it('여러 id 는 쉼표로 잇고 주소에서는 %2C 로 보인다', () => {
    view('/x');
    act(() => setter({ ids: ['p-1', 'p-2'] }));
    expect(screen.getByTestId('search').textContent).toBe('?ids=p-1%2Cp-2');
    expect(screen.getByTestId('value').textContent).toContain('"ids":["p-1","p-2"]');
  });
  it('코덱 단위 규칙', () => {
    expect(listCodec(2).parse('a,b,c')).toEqual(['a', 'b']);
    expect(listCodec().parse(null)).toEqual([]);
    expect(enumCodec(['a', 'b'] as const, 'a').format('a')).toBeNull();
    expect(dateCodec.parse('2026-06-31')).toBe('');
    expect(dateCodec.parse('2026-06-30')).toBe('2026-06-30');
  });
});

describe('useQueryState 기록과 undefined', () => {
  function NavProbe() {
    const [, set] = useQueryState(SCHEMA);
    setter = set;
    return <output data-testid="nav">{useNavigationType()}</output>;
  }
  it('값을 바꿔도 뒤로 가기 기록을 쌓지 않고 replace 로 쓴다', () => {
    render(
      <MemoryRouter initialEntries={['/x']}>
        <NavProbe />
      </MemoryRouter>,
    );
    act(() => setter({ tab: 'b' }));
    expect(screen.getByTestId('nav').textContent).toBe('REPLACE');
  });
  it('patch 값이 undefined 인 키는 건너뛰고 주소를 그대로 둔다', () => {
    view('/x?tab=b&from=2026-06-01');
    act(() => setter({ tab: undefined, ids: ['p-1'] }));
    expect(screen.getByTestId('search').textContent).toBe('?tab=b&from=2026-06-01&ids=p-1');
  });
});
