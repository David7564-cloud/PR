/** 실제 데모 캡처(`screenshots/demo-<id>-<theme>-<lang>.png`). 없는 데모는 undefined. 존재하지 않는 화면은 만들지 않는다. */
const shots = import.meta.glob('../../screenshots/demo-*-{dark-ko,light-en}.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;

export function screenFor(id: string, lang: 'ko' | 'en'): string | undefined {
  return shots[`../../screenshots/demo-${id}-${lang === 'ko' ? 'dark-ko' : 'light-en'}.png`];
}
