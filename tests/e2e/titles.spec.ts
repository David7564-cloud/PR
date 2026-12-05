import { expect, test } from '@playwright/test';
import { hashUrl } from './helpers';

const CASES: [string, string | RegExp][] = [
  ['/', 'David AI Portfolio'],
  ['/career', 'Career · David AI Portfolio'],
  ['/projects', 'Projects · David AI Portfolio'],
  ['/impact', 'Business Impact · David AI Portfolio'],
  ['/ai-technology/automation', 'AI Automation · AI & Technology · David AI Portfolio'],
  ['/about', 'About & Contact · David AI Portfolio'],
  ['/projects/agent-office', /^.+ · David AI Portfolio$/],
  ['/demo/agent-office', /^.+ · David AI Portfolio$/],
  ['/demo/no-such-demo', '페이지를 찾을 수 없습니다 · David AI Portfolio'],
  ['/no-such-page', '페이지를 찾을 수 없습니다 · David AI Portfolio'],
];

for (const [path, title] of CASES) {
  test(`title ${path}`, async ({ page }) => {
    await page.goto(hashUrl(path));
    await expect(page).toHaveTitle(title);
  });
}
