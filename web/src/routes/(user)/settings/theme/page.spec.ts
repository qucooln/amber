import { resetUserSettings, userSettings } from '#lib/n5/settings/user-settings.svelte.ts';
import { test } from '#test/unit/fixtures.ts';
import { afterEach, expect } from 'vitest';
import { page } from 'vitest/browser';
import Page from './+page.svelte';
import { load } from './+page.ts';

afterEach(() => resetUserSettings());

// n5 (Amber): the theme color follows the account and repaints the app at once
test('picks a preset and repaints the app with it', async ({ render, settle }) => {
  await render(Page, load);

  await expect.element(page.getByRole('radio', { name: 'Dark amber' })).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('radio', { name: 'Teal' }).click();
  await settle();

  expect(userSettings.value.accent).toEqual([46, 196, 182]);
  expect(document.documentElement.style.getPropertyValue('--n5-accent-g')).toBe('196');
  await expect.element(page.getByRole('radio', { name: 'Teal' })).toHaveAttribute('aria-checked', 'true');
  expect(document.querySelector('[data-n5-contrast]')!.textContent).toContain('#2EC4B6');
});
