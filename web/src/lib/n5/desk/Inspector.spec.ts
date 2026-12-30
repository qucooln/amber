import { factory } from '#test/unit/factories.ts';
import { getAssetInfo } from '@immich/sdk';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import Inspector from './Inspector.svelte';
import { amberOptions } from './amber-options.svelte.ts';
import { inspectorOpen } from './inspector-state.ts';

vi.mock('@immich/sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@immich/sdk')>()),
  getAssetInfo: vi.fn(),
}));

describe('Inspector previews', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    inspectorOpen.set(true);
    amberOptions.hover = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(Response.json({}))),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('uses the asset already loaded for a ring caption and releases the preview when closed', async () => {
    const asset = factory.asset({ originalFileName: 'annual.jpg', exifInfo: {} });
    await render(Inspector, { timelineManager: undefined, level: 'rings', selected: 0 });
    dispatchEvent(new CustomEvent('n5-ring-focus', { detail: { id: asset.id, asset } }));
    await tick();
    expect(document.querySelector('[data-n5-ins-photo]')?.textContent).toContain(asset.originalFileName);
    expect(getAssetInfo).not.toHaveBeenCalled();
    inspectorOpen.set(false);
    await tick();
    expect(document.querySelector('[data-n5-inspector]')).toBeNull();
    inspectorOpen.set(true);
    await tick();
    expect(document.querySelector('[data-n5-ins-photo]')).toBeNull();
  });
});
