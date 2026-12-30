import { factory } from '#test/unit/factories.ts';
import { test } from '#test/unit/fixtures.ts';
import { expect } from 'vitest';
import { page } from 'vitest/browser';
import Page from './+page.svelte';
import { load } from './+page.ts';

// n5 (Amber): the explore tab: people, places with the map, smart search by content
test('shows people, places with the map, and searches by content', async ({ api, render }) => {
  const asset = factory.asset();
  api.on({
    getExploreData: () => ({ json: [{ fieldName: 'exifInfo.city', items: [{ value: 'Helsinki', data: asset }] }] }),
    getAllPeople: () => ({
      json: { people: [factory.person({ name: 'Mom' })], total: 38, hidden: 0, hasNextPage: false },
    }),
  });

  await render(Page, load);

  expect(api.getAllPeople).toHaveBeenCalledWith({ params: { withHidden: false } });
  expect(api.searchMemories).not.toHaveBeenCalled();
  await expect.element(page.getByRole('link', { name: 'Mom' })).toBeVisible();
  expect(document.querySelector('[data-n5-explore-people] h2 + a')!.textContent).toContain('38');
  // (opened from the collections, a place's photos stay under them: nav-model's inLibrary)
  expect(document.querySelector('[data-n5-place="Helsinki"]')!.getAttribute('href')).toBe(
    '/search?query=%7B%22city%22%3A%22Helsinki%22%7D&in=library',
  );
  expect(document.querySelector('[data-n5-map-tile]')!.getAttribute('href')).toBe('/map');
  await expect
    .element(page.getByRole('link', { name: 'sunset' }))
    .toHaveAttribute('href', '/search?query=%7B%22query%22%3A%22sunset%22%7D');
});
