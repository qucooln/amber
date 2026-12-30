import SaverRange from '#lib/n5/lens/SaverRange.svelte';
import { emptyScope, type SaverItem } from '#lib/n5/lens/saver-types.ts';
import { locale } from 'svelte-i18n';
import { render } from 'vitest-browser-svelte';
import { page } from 'vitest/browser';

const photo = (index: number): SaverItem => ({
  id: String(index),
  date: index === 0 ? '2025-07-01' : '2026-07-01',
  time: '12:00',
  city: '',
  fav: index === 0,
  albums: [String(index)],
  src: 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=',
});

const button = (name: string) => page.getByRole('button', { name, exact: true });

describe('SaverRange', () => {
  beforeEach(async () => {
    await page.viewport(1280, 800);
  });

  afterEach(async () => {
    await locale.set('dev');
  });

  it('translates the controls and counts while preserving a selection across locale changes', async () => {
    await locale.set('en');
    const onApply = vi.fn();
    await render(SaverRange, {
      scope: emptyScope(),
      items: [photo(0), photo(1)],
      albums: [],
      onApply,
      onClose: vi.fn(),
    });
    await expect.element(page.getByText('2 years · 2 items')).toBeVisible();
    await button('2026-07-01 12:00').click();
    await expect.element(page.getByText('2025 · 1 item')).toBeVisible();

    await locale.set('zh-Hans');
    await expect.element(page.getByRole('dialog', { name: '播放范围' })).toBeVisible();
    await expect.element(page.getByText('已选 1 / 2 项')).toBeVisible();
    await expect.element(button('应用范围')).toBeEnabled();

    await locale.set('zh-Hant');
    await expect.element(page.getByRole('dialog', { name: '播放範圍' })).toBeVisible();
    await expect.element(page.getByText('已選 1 / 2 項')).toBeVisible();
    await expect.element(page.getByLabelText('開始日期')).toBeVisible();
    await button('套用範圍').click();
    expect(onApply).toHaveBeenCalledWith({ ...emptyScope(), ids: ['1'] });
  });

  it('exposes distinct translated album and media navigation, then handles an empty selection', async () => {
    await locale.set('zh-TW');
    const items = Array.from({ length: 121 }, (_, index) => photo(index));
    await render(SaverRange, {
      scope: emptyScope(),
      items,
      albums: items.slice(0, 25).map(({ id }) => ({ id, name: 'Album ' + id })),
      onApply: vi.fn(),
      onClose: vi.fn(),
    });
    const pages = page.getByRole('navigation', { name: '項目分頁' });
    await expect.element(page.getByRole('navigation', { name: '相簿分頁' })).toBeVisible();
    await pages.getByRole('button', { name: '下一頁' }).click();
    await expect.element(pages.getByRole('button', { name: '上一頁' })).toBeEnabled();
    await expect.element(pages.getByRole('spinbutton', { name: '頁碼' })).toHaveValue(2);
    await button('清空').click();
    await expect.element(page.getByText('請至少選取一個項目')).toBeVisible();
    await expect.element(button('套用範圍')).toBeDisabled();
  });

  it('keeps the compact filters and empty state in the selected language', async () => {
    await page.viewport(390, 844);
    await locale.set('zh-Hant');
    await render(SaverRange, {
      scope: emptyScope(),
      items: [photo(0)],
      albums: [],
      onApply: vi.fn(),
      onClose: vi.fn(),
    });
    await button('篩選').click();
    await button('影片').click();
    await button('完成').click();
    await expect.element(page.getByText('沒有符合條件的照片或影片')).toBeVisible();
    await button('重設篩選條件').click();
    await expect.element(button('套用範圍')).toBeEnabled();
  });

  it('lets the user recover from an invalid date range', async () => {
    await locale.set('zh-Hans');
    await render(SaverRange, {
      scope: { ...emptyScope(), from: '2026-01-01', to: '2025-01-01' },
      items: [photo(0)],
      albums: [],
      onApply: vi.fn(),
      onClose: vi.fn(),
    });
    await expect.element(page.getByText('开始日期应早于或等于结束日期')).toBeVisible();
    await expect.element(button('应用范围')).toBeDisabled();
    await button('重置').click();
    await expect.element(button('应用范围')).toBeEnabled();
  });
});
