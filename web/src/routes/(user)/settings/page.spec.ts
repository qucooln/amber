import { AMBER_VERSION } from '#lib/n5/brand/amber.ts';
import { amberOptions, setAmberOption } from '#lib/n5/desk/amber-options.svelte.ts';
import { resetUserSettings, userSettings } from '#lib/n5/settings/user-settings.svelte.ts';
import { Route } from '#lib/route.ts';
import { test } from '#test/unit/fixtures.ts';
import { afterEach, expect, vi } from 'vitest';
import { page } from 'vitest/browser';
import '../../../app.css';
import Page from './+page.svelte';
import { load } from './+page.ts';

afterEach(() => resetUserSettings());

const within = (selector: string) => [...document.querySelectorAll<HTMLElement>(`[data-n5-settings] ${selector}`)];
const cards = () =>
  new Map(within('h2').map((title) => [title.id, title.nextElementSibling!.getBoundingClientRect()] as const));

// n5 (Amber): our own settings: appearance first, Immich's own settings under advanced
test('changes the mode for the account and keeps Immich settings one tap away', async ({ render, settle }) => {
  const puts: unknown[] = [];
  const fetchOriginal = fetch;
  const request = vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    if (String(input).endsWith('/api/n5/me/settings') && init?.method === 'PUT') {
      puts.push(JSON.parse(String(init.body)));
      return Promise.resolve(Response.json({}));
    }
    return fetchOriginal(input, init);
  });
  try {
    await render(Page, load);

    await page.getByRole('radio', { name: 'Light' }).click();
    await settle();

    expect(userSettings.value.mode).toBe('light');
    expect(puts).toEqual([{ mode: 'light' }]);
    expect(document.querySelector('[data-n5-settings-row="/settings/theme"]')).not.toBeNull();
    expect(document.querySelector('[data-n5-settings-row="/user-settings"]')).not.toBeNull();
    expect(document.querySelector('[data-n5-sign-out]')!.getAttribute('href')).toBe('/auth/logout');
    expect(document.querySelector('[data-n5-based-on]')!.textContent).toBe('Based on Immich (AGPL-3.0)');
  } finally {
    request.mockRestore();
  }
});

test('shows the Amber release separately from the running Immich server', async ({ data, render, settle }) => {
  data.aboutInfo.sourceRef = 'v3.4.1-n5.62.0';
  await render(Page, load);
  await settle();
  expect(document.querySelector('[data-n5-version]')?.textContent).toBe(`Amber v${AMBER_VERSION}`);
  expect(document.querySelector('[data-n5-version]')?.closest('a')?.href).toBe(
    'https://github.com/qucooln/amber/releases',
  );
  expect(document.querySelector('[data-n5-server-version]')?.closest('a')).toBeNull();
  expect(document.querySelector('[data-n5-server-version]')?.textContent).toBe(`Immich ${data.aboutInfo.version}`);
  expect(document.querySelector('[data-n5-based-on]')?.closest('a')?.href).toBe('https://github.com/qucooln/amber');
});

test('desktop settings search and ring choices use the same local preferences as the photo view', async ({
  render,
  settle,
}) => {
  const previous = { ...amberOptions };
  await page.viewport(1440, 900);
  try {
    userSettings.value = { ...userSettings.value, mode: 'light' };
    await render(Page, load);
    const click = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!.click();
    click('[data-n5-sidebar-hide]');
    await settle();
    expect(document.querySelector<HTMLElement>('[data-n5-sidebar]')!.getBoundingClientRect().width).toBe(0);
    click('[data-n5-sidebar-show]');
    await settle();
    click('[data-n5-appearance-previews] [data-n5-look="paper"]');
    click('[data-n5-option="ruler"] [role="switch"]');
    click('[data-n5-option="speed"] [data-n5-value="2"]');
    click('[data-n5-option="size"] [data-n5-value="0.8"]');
    await settle();
    expect(amberOptions).toMatchObject({ paper: true, speed: 2, size: 0.8, ruler: !previous.ruler });
    expect(JSON.parse(localStorage.getItem('n5-amber-desktop')!)).toMatchObject({ speed: 2, size: 0.8 });
    const search = document.querySelector<HTMLInputElement>('[data-n5-settings-menu] input')!;
    search.value = 'Rotation speed';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(document.querySelector('[data-n5-option="speed"]')).not.toBeNull();
    expect(document.querySelector('[data-n5-option="ruler"]')).toBeNull();
    search.value = '';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
    expect(document.querySelector('[data-n5-settings-row="/user-settings?isOpen=authorized-devices"]')).not.toBeNull();
    click('[data-n5-settings-guide]');
    await settle();
    expect(document.querySelector('[data-n5-guide]')).not.toBeNull();
    const shortcut = new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true });
    document.body.dispatchEvent(shortcut);
    expect(shortcut.defaultPrevented).toBe(false);
    click('[data-n5-guide] button:nth-child(2)');
    await settle();
    expect(document.querySelector('[data-n5-guide] kbd')).not.toBeNull();
  } finally {
    for (const key of Object.keys(previous) as (keyof typeof previous)[]) setAmberOption(key, previous[key]);
    await page.viewport(1280, 720);
  }
});

test('phone settings keep the original account controls without desktop options', async ({ render }) => {
  await page.viewport(390, 840);
  try {
    await render(Page, load);
    expect(document.querySelector('[data-n5-mode]')).not.toBeNull();
    expect(document.querySelector('[data-n5-option]')).toBeNull();
    expect(document.querySelector('[data-n5-appearance-previews]')).toBeNull();
    expect(document.querySelector('[data-n5-settings-row="/user-settings"]')).not.toBeNull();
  } finally {
    await page.viewport(1280, 720);
  }
});

test.for([true, false])(
  'the account permissions shortcut follows administrator status %s',
  async (isAdmin, { data, render, settle }) => {
    data.user.isAdmin = isAdmin;
    const links = () => within(`a[href="${Route.viewerAdmin()}"]`);
    try {
      await page.viewport(1440, 900);
      await render(Page, load);
      await settle();
      expect(links()).toHaveLength(isAdmin ? 1 : 0);
      await page.getByRole('searchbox').fill('permissions');
      await settle();
      expect(links()).toHaveLength(isAdmin ? 1 : 0);
      if (isAdmin) {
        expect(links()[0].closest('section')?.querySelector('h2')?.id).toBe('n5_settings_account');
      }
      await page.viewport(390, 840);
      await settle();
      expect(links()).toHaveLength(isAdmin ? 1 : 0);
    } finally {
      await page.viewport(1280, 720);
    }
  },
);

test.for([
  { width: 2560, height: 1321, columns: 3 },
  { width: 1920, height: 1080, columns: 2 },
  { width: 1440, height: 900, columns: 1 },
])('settings groups fill a $width px window with $columns readable columns', async (size, { render, settle }) => {
  await page.viewport(size.width, size.height);
  try {
    await render(Page, load);
    await settle();
    const rects = [...cards().values()];
    expect(rects).toHaveLength(7);
    expect(new Set(rects.map(({ left }) => Math.round(left))).size).toBe(size.columns);
    expect(Math.min(...rects.map(({ width }) => width))).toBeGreaterThan(440);
    expect(Math.max(...rects.map(({ width }) => width))).toBeLessThan(760);
    if (size.columns > 1) {
      const right = document.querySelector('[data-n5-settings]')!.getBoundingClientRect().right;
      expect(right - Math.max(...rects.map((rect) => rect.right))).toBeLessThan(2);
    }
  } finally {
    await page.viewport(1280, 720);
  }
});

test('a 2560 px window shows every settings group without scrolling', async ({ render, settle }) => {
  await page.viewport(2560, 1321);
  try {
    await render(Page, load);
    await settle();
    const scroller = document.querySelector('[data-n5-settings]')!.closest('.immich-scrollbar')!;
    expect(scroller.scrollHeight).toBe(scroller.clientHeight);
    const { n5_settings_appearance: look, n5_settings_photos: photos } = Object.fromEntries(cards());
    expect(photos.left).toBe(look.left);
    expect(photos.top).toBeGreaterThan(look.bottom);
  } finally {
    await page.viewport(1280, 720);
  }
});

test('desktop settings rows share one icon edge, one height and one switch size', async ({ render, settle }) => {
  await page.viewport(1440, 900);
  try {
    await render(Page, load);
    await settle();
    const rows = within('h2 + div > :not([data-n5-appearance-previews], [data-n5-settings-profile])');
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) {
      expect(row.firstElementChild?.tagName, row.textContent!.trim()).toBe('svg');
    }
    const preview = within('[data-n5-appearance-previews] button > :first-child')[0];
    const leading = [...rows.map((row) => row.firstElementChild!), preview];
    expect(new Set(leading.map((element) => Math.round(element.getBoundingClientRect().left))).size).toBe(1);
    const switches = within('[role="switch"]').map((control) => control.getBoundingClientRect());
    expect(
      new Set(
        switches.map(({ width, height, right }) => [width, height, right].map((value) => Math.round(value)).join(' ')),
      ).size,
    ).toBe(1);
    for (const control of within('label [role="switch"]')) {
      const row = control.closest('label')!.getBoundingClientRect();
      const { top, bottom } = control.getBoundingClientRect();
      expect(Math.abs(row.top + row.bottom - top - bottom)).toBeLessThan(2);
    }
    const oneLine = within('h2 + div > label, [data-n5-settings-row="/settings/theme"]');
    expect(new Set(oneLine.map((row) => Math.round(row.getBoundingClientRect().height))).size).toBe(1);
  } finally {
    await page.viewport(1280, 720);
  }
});

test('the account summary opens the account group on a computer and the page on a phone', async ({
  data,
  render,
  settle,
}) => {
  const summary = () => within('a[href="/user-settings?isOpen=account"]');
  try {
    await page.viewport(1440, 900);
    await render(Page, load);
    await settle();
    expect(summary()).toHaveLength(1);
    expect(summary()[0].textContent).toContain(data.user.email);
    expect(document.querySelector('#n5_settings_account')!.nextElementSibling!.firstElementChild).toBe(summary()[0]);

    await page.viewport(390, 840);
    await settle();
    await expect.poll(() => within('a[href^="/"]')[0]?.getAttribute('href')).toBe('/user-settings?isOpen=account');
    expect(summary()).toHaveLength(1);
    expect(within('a[href^="/"]')[0]).toBe(summary()[0]);
  } finally {
    await page.viewport(1280, 720);
  }
});

test('choosing a group in the settings menu points out its card', async ({ render, settle }) => {
  await page.viewport(2560, 1321);
  try {
    await render(Page, load);
    await settle();
    const about = document.querySelector('#n5_settings_about')!.nextElementSibling!;
    expect(about.getAnimations()).toHaveLength(0);
    document.querySelector<HTMLAnchorElement>('[data-n5-settings-menu] a[href="#n5_settings_about"]')!.click();
    await settle();
    expect(document.querySelector('[data-n5-settings-menu] [aria-current]')!.getAttribute('href')).toBe(
      '#n5_settings_about',
    );
    expect(about.getAnimations()).toHaveLength(1);
  } finally {
    await page.viewport(1280, 720);
  }
});
