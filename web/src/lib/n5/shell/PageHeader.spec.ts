import { setPath, useNavigation } from '#test/unit/n5/navigation.ts';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';
import PageHeader from './PageHeader.svelte';

useNavigation('/albums');

const UUID = '7c1e2f4a-93b6-4d08-a5e1-6b2f0c9d3e47';

describe('PageHeader', () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  it('gives a tab root a large title and no way back', async () => {
    setPath('/library');
    await render(PageHeader, { meta: '28 albums' });

    expect(document.querySelector('h1')!.textContent).toBe('Library');
    expect(document.querySelector('[data-n5-header-meta]')!.textContent).toBe('28 albums');
    expect(document.querySelector('[data-n5-back]')).toBeNull();
  });

  it('on a computer a page under a tab is a root: no way back to «collections»', async () => {
    setPath('/trash');
    await render(PageHeader, {});

    expect(document.querySelector('[data-n5-back]')).toBeNull();
    expect(document.querySelector('h1')!.textContent).toBe('Trash');
  });

  it('on a computer the breadcrumb starts at the page it belongs to, and takes a title from the page', async () => {
    setPath(`/people/${UUID}`);
    await render(PageHeader, { title: 'Mum' });

    const crumbs = [...document.querySelectorAll<HTMLAnchorElement>('[data-n5-breadcrumb] a')];
    expect(crumbs.map((crumb) => [crumb.textContent!.trim(), crumb.getAttribute('href')])).toEqual([
      ['People', '/people'],
    ]);
    expect(document.querySelector('h1')!.textContent).toBe('Mum');
  });
});
