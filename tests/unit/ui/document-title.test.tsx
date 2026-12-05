// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { pageTitle, SITE_NAME, useDocumentTitle } from '@shared/lib/document-title';

function Probe({ page }: { page?: string }) {
  useDocumentTitle(page);
  return null;
}

describe('document title', () => {
  it('페이지명 · 사이트명, 페이지명이 없으면 사이트명', () => {
    expect(pageTitle('Projects')).toBe(`Projects · ${SITE_NAME}`);
    expect(pageTitle()).toBe(SITE_NAME);
    expect(pageTitle(SITE_NAME)).toBe(SITE_NAME);
  });
  it('훅이 document.title 을 바꾼다', () => {
    const { rerender } = render(<Probe page="Career" />);
    expect(document.title).toBe(`Career · ${SITE_NAME}`);
    rerender(<Probe page="About" />);
    expect(document.title).toBe(`About · ${SITE_NAME}`);
  });
});
