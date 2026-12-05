import { existsSync, readFileSync } from 'node:fs';
import type { Allowlists } from './rules';

/** 주석(`#`)·빈 줄을 뺀 줄 목록. 파일이 없으면 빈 목록. */
export function readList(file: string): string[] {
  return existsSync(file)
    ? readFileSync(file, 'utf8').split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
    : [];
}

/** url-allowlist.txt 의 줄 목록을 나눈다. `url <전체 URL>` 줄은 정확한 URL 허용, 나머지는 호스트 형식. */
export function parseUrlAllowlist(lines: string[]): Pick<Allowlists, 'urlHosts' | 'exactUrls'> {
  const urlHosts: string[] = [];
  const exactUrls: string[] = [];
  for (const line of lines) {
    const m = /^url\s+(\S+)$/.exec(line);
    if (m) exactUrls.push(m[1]);
    else urlHosts.push(line);
  }
  return { urlHosts, exactUrls };
}

export function readUrlAllowlist(file: string): Pick<Allowlists, 'urlHosts' | 'exactUrls'> {
  return parseUrlAllowlist(readList(file));
}
