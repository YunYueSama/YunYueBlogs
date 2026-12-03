import { expect, test } from '@playwright/test';

test('主题选单支持键盘取消、选中、表单复位和窄屏筛选', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/archive');
  const sort = page.getByRole('button', { name: '筛选' });
  const trigger = page.getByRole('combobox', { name: '排序', exact: true });
  const menu = page.getByRole('listbox', { name: '排序', exact: true });
  await expect(trigger).toHaveAttribute('aria-haspopup', 'listbox');
  await trigger.click();
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(360);
  await trigger.press('End');
  await trigger.press('Escape');
  await expect(menu).toBeHidden();
  await expect(trigger).toHaveText('最新');
  await trigger.press('ArrowDown');
  await trigger.press('End');
  await trigger.press('Enter');
  await expect(trigger).toHaveText('按名称');
  await page.getByRole('search').evaluate((form) => (form as HTMLFormElement).reset());
  await expect(trigger).toHaveText('最新');
  await trigger.click();
  await menu.getByRole('option', { name: '最早', exact: true }).click();
  await sort.click();
  await expect(page).toHaveURL(/[?&]sort=oldest(?:&|$)/);
  await expect(trigger).toHaveText('最早');
});

test('关闭脚本后归档仍可选择主题和排序并提交原值', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, javaScriptEnabled: false });
  try {
    const page = await context.newPage();
    await page.goto('/archive');
    const sort = page.getByRole('combobox', { name: '排序' });
    if (await page.evaluate(() => CSS.supports('appearance: base-select'))) {
      expect(await sort.evaluate((el) => getComputedStyle(el).appearance)).toBe('base-select');
    }
    await sort.selectOption('hot');
    await page.getByRole('button', { name: '筛选' }).click();
    await expect(page).toHaveURL(/[?&]sort=hot(?:&|$)/);
  } finally {
    await context.close();
  }
});
