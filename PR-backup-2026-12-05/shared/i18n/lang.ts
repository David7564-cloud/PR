export const LANGS = ['ko', 'en'] as const;
export type Lang = (typeof LANGS)[number];
