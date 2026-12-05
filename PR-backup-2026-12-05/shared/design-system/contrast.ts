export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) throw new Error(`잘못된 hex: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function parseThemeBlocks(css: string): Record<'dark' | 'light', Record<string, string>> {
  const out: Record<'dark' | 'light', Record<string, string>> = { dark: {}, light: {} };
  for (const m of css.matchAll(/\[data-theme='(dark|light)'\]\s*\{([^}]*)\}/g)) {
    const theme = m[1] as 'dark' | 'light';
    for (const v of m[2].matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\s*;/g)) out[theme][v[1]] = v[2].toLowerCase();
  }
  return out;
}
