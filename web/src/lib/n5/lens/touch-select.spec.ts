import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
import { rangeOf, touchSelect } from './touch-select.ts';

describe('rangeOf', () => {
  const ids = ['a', 'b', 'c', 'd', 'e'];

  it('runs from one to the other, either way', () => {
    expect(rangeOf(ids, 'b', 'd')).toEqual(['b', 'c', 'd']);
    expect(rangeOf(ids, 'd', 'b')).toEqual(['b', 'c', 'd']);
    expect(rangeOf(ids, 'c', 'c')).toEqual(['c']);
  });

  it('is nothing when one is not there', () => {
    expect(rangeOf(ids, 'a', 'z')).toEqual([]);
  });
});

describe('touchSelect', () => {
  const tiles = (ids: string[]) => {
    const root = document.createElement('div');
    root.style.cssText = 'position:fixed;left:0;top:0;width:300px;height:600px;overflow:auto';
    for (const [index, id] of ids.entries()) {
      const tile = document.createElement('div');
      tile.dataset.asset = id;
      tile.style.cssText = `position:absolute;left:${(index % 3) * 100}px;top:${Math.floor(index / 3) * 100}px;width:96px;height:96px`;
      root.append(tile);
    }
    document.body.append(root);
    return root;
  };
  const fire = (target: Element, type: string, pointerId: number, x: number, y: number, isPrimary = true) =>
    target.dispatchEvent(
      new PointerEvent(type, { bubbles: true, pointerType: 'touch', pointerId, isPrimary, clientX: x, clientY: y }),
    );

  it('allows immediate clicks and only suppresses them for 400 ms after each selection gesture', () => {
    const root = tiles(['a', 'b']);
    const tile = root.firstElementChild!;
    const now = vi.spyOn(performance, 'now').mockReturnValue(50);
    const stop = touchSelect(root, {
      order: () => ['a', 'b'].map((id) => ({ id }) as TimelineAsset),
      isSelected: () => false,
      select: vi.fn(),
      selecting: () => true,
      inset: () => ({ top: 0, bottom: 0 }),
    });
    const click = () => tile.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    try {
      expect(click()).toBe(true);

      fire(tile, 'pointerdown', 1, 30, 50);
      fire(tile, 'pointerdown', 2, 70, 50, false);
      fire(tile, 'pointerup', 1, 30, 50);
      fire(tile, 'pointerup', 2, 70, 50, false);
      now.mockReturnValue(449);
      expect(click()).toBe(false);
      now.mockReturnValue(450);
      expect(click()).toBe(true);

      fire(tile, 'pointerdown', 3, 50, 50);
      fire(root, 'pointermove', 3, 150, 50);
      fire(root, 'pointerup', 3, 150, 50);
      now.mockReturnValue(849);
      expect(click()).toBe(false);
      now.mockReturnValue(850);
      expect(click()).toBe(true);
    } finally {
      now.mockRestore();
      stop();
      root.remove();
    }
  });

  it('selects the photo between two fingers tapped', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const root = tiles(ids);
    const selected = new Set<string>();
    const stop = touchSelect(root, {
      order: () => ids.map((id) => ({ id }) as TimelineAsset),
      isSelected: (id) => selected.has(id),
      select: (asset, on) => (on ? selected.add(asset.id) : selected.delete(asset.id)),
      selecting: () => selected.size > 0,
      inset: () => ({ top: 0, bottom: 0 }),
    });
    const tile = root.querySelector('[data-asset="e"]')!;
    fire(tile, 'pointerdown', 2, 130, 150);
    fire(tile, 'pointerdown', 3, 170, 150, false);
    fire(tile, 'pointerup', 2, 130, 150);
    fire(tile, 'pointerup', 3, 170, 150, false);
    expect([...selected]).toEqual(['e']);

    // then a finger drawn sideways from the first: a run
    fire(root.querySelector('[data-asset="a"]')!, 'pointerdown', 4, 50, 50);
    fire(root, 'pointermove', 4, 70, 52);
    fire(root, 'pointermove', 4, 250, 50);
    fire(root, 'pointerup', 4, 250, 50);
    expect([...selected].toSorted()).toEqual(['a', 'b', 'c', 'e']);
    stop();
    root.remove();
  });
});
