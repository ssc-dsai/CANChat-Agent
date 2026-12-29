import type { Page } from '@playwright/test';
import { expect, openFixtureTab, test } from './fixtures';

const selectParagraph = (page: Page, n: number) =>
  page.evaluate((i) => {
    window.getSelection()!.selectAllChildren(document.querySelectorAll('article p')[i]);
  }, n);

test('page selection follows the page into and out of context', async ({ context, staticServer, sidebar, mockLlm }) => {
  const article = await openFixtureTab(context, staticServer, 'article.html');
  await article.bringToFront();
  const chip = sidebar.getByTestId('selection-chip');
  await expect(chip).toHaveCount(0);

  // The agent-loop requests for one message, as raw text.
  const ask = async (text: string, answers: number): Promise<string> => {
    const start = mockLlm.requests.length;
    await sidebar.getByTestId('chat-input').fill(text);
    await sidebar.getByTestId('send').dispatchEvent('click');
    await expect(sidebar.locator('.msg-assistant', { hasText: 'SUMMARY_OK' })).toHaveCount(answers);
    await expect(sidebar.getByTestId('send')).toBeVisible();
    return JSON.stringify(
      mockLlm.requests.slice(start).filter((r) => String(r.messages[0]?.content).includes('You are a browser agent')),
    );
  };

  await selectParagraph(article, 1);
  await expect(chip).toContainText('Arctic sea ice retreated');
  const first = await ask('explain this', 1);
  expect(first).toContain('Arctic sea ice retreated');
  expect(first).toContain('(1) The selected text');

  // A new selection replaces the old one, in the panel and in the history.
  await selectParagraph(article, 2);
  await expect(chip).toContainText('Three cargo vessels');
  const second = await ask('and this', 2);
  expect(second).toContain('Three cargo vessels');
  expect(second).not.toContain('Arctic sea ice retreated');

  // Deselecting takes it out.
  await article.evaluate(() => window.getSelection()!.removeAllRanges());
  await expect(chip).toHaveCount(0);
  const third = await ask('thanks', 3);
  expect(third).not.toContain('Three cargo vessels');
  expect(third).not.toContain('(1) The selected text');

  // Leaving the page clears it; ✕ leaves it out while it is still selected.
  await selectParagraph(article, 1);
  await expect(chip).toBeVisible();
  await article.reload();
  await expect(chip).toHaveCount(0);
  await selectParagraph(article, 3);
  await expect(chip).toContainText('Indigenous communities');
  await sidebar.screenshot({ path: test.info().outputPath('chip.png') });
  await chip.getByRole('button').dispatchEvent('click');
  await expect(chip).toHaveCount(0);
});

test('single-line fields are not picked up, textareas are', async ({ context, staticServer, sidebar }) => {
  const article = await openFixtureTab(context, staticServer, 'article.html');
  await article.bringToFront();
  await article.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<input type="password" id="pw" value="hunter2secret"><textarea id="ta">draft reply</textarea>',
    );
  });
  const chip = sidebar.getByTestId('selection-chip');
  await article.locator('#ta').selectText();
  await expect(chip).toContainText('draft reply');
  await article.locator('#pw').selectText();
  await expect(chip).toHaveCount(0);
});
