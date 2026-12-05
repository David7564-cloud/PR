/**
 * Location-scoped exemptions for the denylist check only.
 *
 * In a listed file, each listed phrase is replaced by its redacted form before the
 * denylist runs. Every other rule (secrets, contacts, URLs, colors, ...) still scans the
 * original text, and the same phrase anywhere else is still reported. The denylist itself
 * is never changed.
 */
export interface Exemption {
  value: string;
  redacted: string;
}

export interface ExemptionScope {
  /** Exact repository-relative paths (forward slashes). */
  files: string[];
  /** Path prefixes ending with `/`, for hashed build output such as `dist/assets/`. */
  prefixes?: string[];
  phrases: Exemption[];
}

export type ExemptionLookup = (file: string) => Exemption[];

export function exemptionLookup(scopes: ExemptionScope[]): ExemptionLookup {
  for (const s of scopes) {
    for (const p of s.prefixes ?? []) {
      if (!p.endsWith('/') || p.includes('..') || p.includes('\\')) throw new Error(`exemption prefix must end with '/': ${p}`);
    }
    if (s.phrases.some((p) => p.value.trim() === '')) throw new Error('empty exemption phrase');
  }
  return (file) =>
    scopes
      .filter((s) => s.files.includes(file) || (s.prefixes ?? []).some((p) => file.startsWith(p)))
      .flatMap((s) => s.phrases);
}

/** Longest phrases first, so a name inside a longer approved phrase does not break the longer match. */
export function applyExemptions(text: string, phrases: Exemption[]): string {
  let out = text;
  for (const p of [...phrases].sort((a, b) => b.value.length - a.value.length)) out = out.split(p.value).join(p.redacted);
  return out;
}
