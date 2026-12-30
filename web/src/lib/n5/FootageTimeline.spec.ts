import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import FootageTimeline from '#lib/n5/FootageTimeline.svelte';
import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen, settled } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';
// the real stylesheet, so positioning behaves like on the site
import '../../app.css';

vi.mock('$app/state', () => ({ page: { route: { id: null }, url: new URL('http://localhost/footage') } }));

describe('FootageTimeline', () => {
  it('explains where footage comes from when you are in no footage space', async () => {
    await renderWithTooltips(FootageTimeline, { spaces: [] });

    expect(screen.getByText(/No footage yet/)).toBeInTheDocument();
  });

  it('puts the selected clips in a collection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('[]', { headers: { 'Content-Type': 'application/json' } }))),
    );
    await renderWithTooltips(FootageTimeline, {
      spaces: [{ id: 'space-1', name: '素材', ownerUserId: 'internal-user', folders: [] }],
    });
    assetMultiSelectManager.selectAssets([factory.timelineAsset({ id: 'clip' })]);
    await tick();

    await fireEvent.click(screen.getByRole('button', { name: 'Add to collection…' }));
    await tick();

    expect(screen.getByText('Add to collection')).toBeInTheDocument();
    assetMultiSelectManager.clear();
    vi.unstubAllGlobals();
  });

  it('shows the selection bar at the bottom of the screen (Amber: every selection bar floats there)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('[]', { headers: { 'Content-Type': 'application/json' } }))),
    );
    const { container } = await renderWithTooltips(FootageTimeline, {
      spaces: [{ id: 'space-1', name: '素材', ownerUserId: 'internal-user', folders: [] }],
    });
    // like the page layout: the content is an absolutely positioned area under the header
    container.style.cssText = 'position: absolute; top: 64px; left: 0; right: 0; height: 300px; overflow-y: auto';
    assetMultiSelectManager.selectAssets([factory.timelineAsset({ id: 'clip' })]);
    await tick();

    settled();
    const { top } = screen.getByRole('button', { name: 'Add to collection…' }).getBoundingClientRect();
    expect(top).toBeGreaterThan(innerHeight - 260);
    expect(top).toBeLessThan(innerHeight);
    assetMultiSelectManager.clear();
    vi.unstubAllGlobals();
  });
});
