import { useEffect } from 'react';

/** apps/portfolio/index.html 의 <title> 과 같은 값. */
export const SITE_NAME = 'David AI Portfolio';

export function pageTitle(page?: string): string {
  // 페이지명이 사이트명과 같으면 사이트명을 두 번 붙이지 않는다. 이 분기를 지우면 빌드 산출물 검사가 다시 걸릴 수 있다.
  if (!page || page === SITE_NAME) return SITE_NAME;
  return `${page} · ${SITE_NAME}`;
}

/** 화면마다 문서 제목을 바꾼다. 언어가 바뀌면 page 문자열이 바뀌어 다시 실행된다. */
export function useDocumentTitle(page?: string): void {
  useEffect(() => {
    document.title = pageTitle(page);
  }, [page]);
}
