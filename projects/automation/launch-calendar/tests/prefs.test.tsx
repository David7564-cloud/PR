// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { prefKey, readStoredPref, usePref, writeStoredPref } from '../src/prefs';

const asList = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : ['default']);

afterEach(() => localStorage.clear());

describe('브라우저 설정 저장', () => {
  it('데모 이름을 붙인 키로 읽고 쓰며, 깨진 값은 null', () => {
    expect(prefKey('list-columns')).toBe('launch-calendar:list-columns');
    writeStoredPref('tile-fields', ['grade']);
    expect(localStorage.getItem('launch-calendar:tile-fields')).toBe('["grade"]');
    expect(readStoredPref('tile-fields')).toEqual(['grade']);
    localStorage.setItem('launch-calendar:tile-fields', '{broken');
    expect(readStoredPref('tile-fields')).toBeNull();
    expect(readStoredPref('missing')).toBeNull();
  });
  it('usePref: 읽은 값을 고쳐 쓰고, 바꾸면 저장하고 다시 그린다', () => {
    const { result } = renderHook(() => usePref('tile-fields', asList));
    expect(result.current[0]).toEqual(['default']);
    act(() => result.current[1](['owner', 'date']));
    expect(result.current[0]).toEqual(['owner', 'date']);
    expect(readStoredPref('tile-fields')).toEqual(['owner', 'date']);
  });
});
