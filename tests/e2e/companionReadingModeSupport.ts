import type { Page } from '@playwright/test';

/** Phones page by default; these specs scroll and tap the reading text, so they start in continuous mode. */
export async function startInContinuousReading(page: Page) {
  await page.addInitScript(() => {
    const key = 'foliole-companion-reading-mode';
    if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, 'continuous');
  });
}
