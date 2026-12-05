import { expect, test } from '@playwright/test';
import { hashUrl, trackErrors } from './helpers';

const TABS = ['automation', 'agent-workflow', 'skills', 'architecture', 'quality', 'governance'];

for (const tab of TABS) {
  test(`AI & Technology ${tab}: 가로 넘침 없음, 콘솔 오류 0`, async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto(hashUrl(`/ai-technology/${tab}`));
    await expect(page.locator('#ai-panel-h')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}

test('AI 보조 고지는 Technical Skills 와 Agent Workflow 두 곳에만 있다', async ({ page }) => {
  const notice = /AI 코딩 에이전트와 함께 작성했습니다/;
  for (const tab of TABS) {
    await page.goto(hashUrl(`/ai-technology/${tab}`));
    await expect(page.locator('#ai-panel-h')).toBeVisible();
    const expected = tab === 'skills' || tab === 'agent-workflow' ? 1 : 0;
    await expect(page.getByText(notice)).toHaveCount(expected);
  }
});

test('Architecture 보기 전환은 주소에 남고 뒤로 가기로 돌아온다', async ({ page }) => {
  await page.goto(hashUrl('/ai-technology/architecture'));
  await page.getByRole('button', { name: 'Technical View' }).click();
  await expect(page).toHaveURL(/view=technical/);
  await expect(page.getByRole('list', { name: 'Technical View' }).getByRole('listitem')).toHaveCount(7);
  await page.goBack();
  await expect(page.getByRole('button', { name: 'Business View' })).toHaveAttribute('aria-pressed', 'true');
});

test('Technical Skills 는 레벨별로 묶인다', async ({ page }) => {
  await page.goto(hashUrl('/ai-technology/skills'));
  await expect(page.getByRole('region', { name: 'Practical' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Hands-on' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(12);
});

test('역량 매트릭스에 프로젝트 없는 역량(API 연동 설계) 행이 없다', async ({ page }) => {
  await page.goto(hashUrl('/ai-technology/automation'));
  await expect(page.getByRole('rowheader', { name: 'API 연동 설계' })).toHaveCount(0);
});
