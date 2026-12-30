import { resetPage } from '#test/unit/mocks/app-state.svelte.ts';
import { MockRouter } from '#test/unit/mocks/router.ts';
import { render } from 'vitest-browser-svelte';
import '../../../app.css';
import DeskSearch from './DeskSearch.svelte';

let router: MockRouter;
beforeEach(async () => {
  router = new MockRouter();
  router.setup();
  await router.goto('/photos?q=%E9%9D%99%E6%80%81');
});
afterEach(() => {
  router.teardown();
  resetPage();
});

vi.mock(import('../library/library-set.svelte.ts'), async (importOriginal) => ({
  ...(await importOriginal()),
  loadVocabulary: () => Promise.resolve({ places: [], people: [] }),
}));

const field = () => document.querySelector<HTMLInputElement>('[data-n5-desk-search] input')!;
const chips = () => [...document.querySelectorAll('[data-n5-desk-chip]')].map((chip) => chip.textContent?.trim());

describe('DeskSearch', () => {
  it('focuses with Ctrl + K, except while a dialog is open', async () => {
    await render(DeskSearch, {});
    const key = () =>
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
    const dialog = document.createElement('dialog');
    document.body.append(dialog);
    dialog.showModal();
    key();
    expect(document.activeElement).not.toBe(field());
    dialog.close();
    dialog.remove();
    key();
    expect(document.activeElement).toBe(field());
  });

  it('shows what the photos are searched by once, as capsules, with the line left empty', async () => {
    await render(DeskSearch, {});

    expect(chips()).toHaveLength(1);
    expect(chips()[0]).toContain('静态');
    expect(field().value).toBe('');
  });

  it('keeps what is being typed in the line, not again as a capsule, and turns it into one on Enter', async () => {
    await render(DeskSearch, {});
    const input = field();
    input.focus();
    input.value = '视频';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(chips()).toHaveLength(1);
    expect(input.value).toBe('视频');

    input.form!.requestSubmit();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(chips()).toHaveLength(2);
    expect(input.value).toBe('');
  });
});
