import { expect, test, type Page } from '@playwright/test';

// SKIP: requires explicit Demo e2e environment | 2026-12-10 | revive: run with FOLIOLE_DEMO_E2E=1 and a Demo site base URL
test.skip(process.env.FOLIOLE_DEMO_E2E !== '1', 'Requires the Demo preview.');

const sampleTitle = 'The Rule of 72: How Compound Growth Works';
const sampleId = 'demo-sample-rule-of-72';

async function openSample(page: Page) {
  await page.goto('/en/demo/');
  await selectSample(page);
}

async function selectSample(page: Page) {
  await page.getByText('Samples', { exact: true }).first().click();
  await page.getByRole('complementary', { name: 'Current folder contents' })
    .getByRole('treeitem', { name: sampleTitle, exact: true }).first().click();
}

async function drawRegion(page: Page) {
  const image = page.locator('.cm-md-image-surface').getByRole('img', { name: /Compound vs/ }).first();
  await expect(image).toBeVisible();
  await image.scrollIntoViewIfNeeded();
  const bounds = (await image.boundingBox())!;
  const x = bounds.x + bounds.width * 0.35;
  const y = bounds.y + bounds.height * 0.3;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + bounds.width * 0.15, y + bounds.height * 0.15, { steps: 8 });
  await page.mouse.up();
}

function readItems(page: Page) {
  return page.evaluate(parentId => {
    const { state } = JSON.parse(localStorage.getItem('foliole-workspace-v1')!);
    const nodes = Object.values(state.nodesById) as { id: string; kind: string; parentNodeId: string; title: string }[];
    return nodes.filter(node => node.kind === 'item' && node.parentNodeId === parentId)
      .map(({ id, title }) => ({ id, title }));
  }, sampleId);
}

test('creates an image cloze that can be opened and survives a reload', async ({ page }) => {
  await openSample(page);
  await drawRegion(page);
  await page.getByRole('button', { name: 'Confirm image cloze' }).click();
  await expect(page.getByText('Item created.', { exact: true })).toBeVisible();
  const items = await readItems(page);
  expect(items).toHaveLength(1);
  await expect(page.locator('.cm-md-image-cloze-region[data-region-state="outlined"]')).toBeVisible();

  await page.reload();
  await selectSample(page);
  await expect(page.locator('.cm-md-image-cloze-region[data-region-state="outlined"]')).toBeVisible();
  expect(await readItems(page)).toEqual(items);
  const flowItems = page.getByRole('list', { name: 'Flow items' });
  await flowItems.getByRole('button', { name: items[0]!.title, exact: true }).last().click();
  await expect(page.locator('.cm-md-image-cloze-region[data-region-state="hidden"]')).toBeVisible();
});

test('reports a failed save when the browser storage rejects an image cloze', async ({ page }) => {
  await openSample(page);
  await drawRegion(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'foliole-workspace-v1' && value.includes('"imageRegions":[{')) {
        throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
      }
      original.call(this, key, value);
    };
  });
  await page.getByRole('button', { name: 'Confirm image cloze' }).click();
  await expect(page.getByText('Item created.', { exact: true })).toHaveCount(0, { timeout: 300 });
  await expect(page.getByText('Could not save annotation. Try again.')).toBeVisible();
  expect(await readItems(page)).toEqual([]);
  await expect(page.locator('.cm-md-image-cloze-region')).toHaveCount(0);
});
