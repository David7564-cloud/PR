import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';

/** 주소 값 하나의 읽기·쓰기 규칙. parse 는 잘못된 값이면 기본값을 돌려준다. format 이 null 이면 주소에서 그 키를 지운다. */
export interface QueryCodec<T> {
  parse: (raw: string | null) => T;
  format: (value: T) => string | null;
}
export type QuerySchema<S> = { [K in keyof S]: QueryCodec<S[K]> };

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** 정해진 값 중 하나. 기본값은 주소에 쓰지 않는다. */
export function enumCodec<T extends string>(values: readonly T[], fallback: T): QueryCodec<T> {
  return {
    parse: (raw) => (raw !== null && (values as readonly string[]).includes(raw) ? (raw as T) : fallback),
    format: (v) => (v === fallback ? null : v),
  };
}

/** 쉼표로 이은 id 목록. 형식(영문·숫자·_·-, 40자 이하)이 맞는 값만 중복 없이 최대 max 개. */
export function listCodec(max = 50): QueryCodec<string[]> {
  return {
    parse: (raw) => {
      const out: string[] = [];
      for (const part of (raw ?? '').split(',')) {
        const v = part.trim();
        if (ID_RE.test(v) && !out.includes(v)) out.push(v);
        if (out.length >= max) break;
      }
      return out;
    },
    format: (v) => (v.length === 0 ? null : v.join(',')),
  };
}

/** 실제로 있는 YYYY-MM-DD. 아니면 빈 문자열. */
export const dateCodec: QueryCodec<string> = {
  parse: (raw) => (raw !== null && isIsoDate(raw) ? raw : ''),
  format: (v) => (v === '' ? null : v),
};

/**
 * 주소 `?` 뒤의 값과 상태를 맞춘다. schema 는 모듈 상수로 넘긴다(렌더마다 새 객체면 메모가 깨진다).
 * 쓰기는 바뀐 키만 고치고 다른 키(seed·scenario 등)는 그대로 두며, 기록을 쌓지 않도록 replace 로 쓴다.
 */
export function useQueryState<S extends object>(schema: QuerySchema<S>): [S, (patch: Partial<S>) => void] {
  const [params, setParams] = useSearchParams();
  const search = params.toString();
  const value = useMemo(() => {
    const p = new URLSearchParams(search);
    const out = {} as S;
    for (const k of Object.keys(schema) as (keyof S)[]) out[k] = schema[k].parse(p.get(String(k)));
    return out;
  }, [search, schema]);
  const update = useCallback(
    (patch: Partial<S>) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          for (const k of Object.keys(patch) as (keyof S)[]) {
            if (patch[k] === undefined) continue;
            const raw = schema[k].format(patch[k] as S[keyof S]);
            if (raw === null || raw === '') p.delete(String(k));
            else p.set(String(k), raw);
          }
          return p;
        },
        { replace: true },
      );
    },
    [schema, setParams],
  );
  return [value, update];
}
