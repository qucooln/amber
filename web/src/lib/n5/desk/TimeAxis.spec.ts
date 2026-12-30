import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
import { toTimelineAsset } from '#lib/utils/timeline-util.ts';
import { factory } from '#test/unit/factories.ts';
import { useNavigation } from '#test/unit/n5/navigation.ts';
import { tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import '../../../app.css';
import TimeAxis from './TimeAxis.svelte';

const goto = useNavigation('/photos?month=2025-12&month=2026-01&album=a&mark=pick&q=sea&camera=XT&at=old');

const escape = (target: HTMLElement = document.body) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
const clear = () => document.querySelector<HTMLButtonElement>('[data-n5-time-clear]')!;
const renderAxis = async (populated = true) => {
  const months = populated ? [{ yearMonth: { year: 2026, month: 1 }, assetsCount: 15, isInViewport: true }] : [];
  await render(TimeAxis, { level: 'all', timelineManager: { months } as TimelineManager });
};

describe('TimeAxis range', () => {
  afterEach(() => {
    assetMultiSelectManager.clear();
    assetViewerManager.showAssetViewer(false);
  });

  it('shows an explicit clear button even when an initial filtered URL has no matching months', async () => {
    await renderAxis(false);
    expect(document.querySelector('[data-n5-time-select]')).toBeNull();
    expect(clear().textContent).toContain('Clear range');
    clear().click();
    expect(goto).toHaveBeenCalledExactlyOnceWith('/photos?album=a&mark=pick&q=sea&camera=XT', {
      replace: true,
      reset: false,
    });
  });

  it('keeps clear visible in a narrow column and cancels only a pending brush on the first Escape', async () => {
    await renderAxis();
    const axis = document.querySelector<HTMLElement>('[data-n5-time]')!;
    axis.style.width = '225px';
    const bars = document.querySelector<HTMLElement>('[data-n5-time-bars]')!;
    await expect.poll(() => bars.querySelectorAll('.b').length).toBe(1);
    expect(clear().getBoundingClientRect().right).toBeLessThanOrEqual(axis.getBoundingClientRect().right);
    expect(clear().scrollWidth).toBe(clear().clientWidth);
    bars.setPointerCapture = vi.fn();
    const x = bars.getBoundingClientRect().left;
    bars.dispatchEvent(new PointerEvent('pointerdown', { clientX: x + 110, pointerId: 3, bubbles: true }));
    bars.dispatchEvent(new PointerEvent('pointermove', { clientX: x + 150, pointerId: 3, bubbles: true }));
    await tick();
    escape();
    bars.dispatchEvent(new PointerEvent('pointerup', { clientX: x + 150, pointerId: 3, bubbles: true }));
    expect(goto).not.toHaveBeenCalled();
    escape();
    expect(goto).toHaveBeenCalledTimes(1);
  });

  it('yields Escape to inputs, dialogs, visible menus, the viewer and selected photos', async () => {
    await renderAxis();
    const input = document.createElement('input');
    const dialog = document.createElement('dialog');
    const menu = document.createElement('div');
    menu.setAttribute('role', 'menu');
    document.body.append(input, dialog);
    try {
      escape(input);
      dialog.showModal();
      escape();
      dialog.close();
      assetViewerManager.showAssetViewer(true);
      escape();
      assetViewerManager.showAssetViewer(false);
      assetMultiSelectManager.selectAsset(toTimelineAsset(factory.asset()));
      escape();
      assetMultiSelectManager.clear();
      document.body.append(menu);
      escape();
      expect(goto).not.toHaveBeenCalled();
      menu.hidden = true;
      escape();
      expect(goto).toHaveBeenCalledTimes(1);
    } finally {
      input.remove();
      dialog.remove();
      menu.remove();
    }
  });
});
