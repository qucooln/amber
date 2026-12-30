import type { Mock } from 'vitest';
import '../../../app.css';
import { marquee } from './marquee.ts';

// three 100×100 "thumbnails" in a row, at x = 0, 120, 240
const grid = () => {
  const node = document.createElement('div');
  node.style.cssText = 'position:fixed;left:0;top:0;width:400px;height:200px';
  for (const [index, id] of ['a', 'b', 'c'].entries()) {
    const thumb = document.createElement('div');
    thumb.dataset.asset = id;
    thumb.style.cssText = `position:absolute;left:${index * 120}px;top:0;width:100px;height:100px`;
    node.append(thumb);
  }
  document.body.append(node);
  return node;
};

const pointer = (type: string, x: number, y: number, init: PointerEventInit = {}) =>
  new PointerEvent(type, { bubbles: true, clientX: x, clientY: y, button: 0, pointerType: 'mouse', ...init });

describe('marquee', () => {
  let node: HTMLElement;
  let onChange: Mock<(ids: string[], additive: boolean) => void>;
  let onEnd: Mock<(ids: string[], additive: boolean) => void>;
  let action: ReturnType<typeof marquee>;

  beforeEach(() => {
    node = grid();
    onChange = vi.fn();
    onEnd = vi.fn();
    action = marquee(node, { onChange, onEnd });
  });

  afterEach(() => {
    action?.destroy?.();
    node.remove();
  });

  it('selects what the box is dragged over, while dragging and when let go', () => {
    node.querySelector('[data-asset="a"]')!.dispatchEvent(pointer('pointerdown', 50, 50));
    dispatchEvent(pointer('pointermove', 180, 60));

    expect(onChange).toHaveBeenLastCalledWith(['a', 'b'], false);
    expect(document.querySelector('[data-n5-marquee-box]')).toBeTruthy();

    dispatchEvent(pointer('pointerup', 180, 60));

    expect(onEnd).toHaveBeenCalledWith(['a', 'b'], false);
    expect(document.querySelector('[data-n5-marquee-box]')).toBeNull();
  });

  it('leaves a ring drag to the canvas instead of selecting hidden timeline assets', () => {
    action?.update?.({ onChange, onEnd, blankOnly: true });
    const ring = document.createElement('div');
    ring.dataset.n5Rings = '';
    const canvas = document.createElement('canvas');
    ring.append(canvas);
    node.append(ring);
    canvas.dispatchEvent(pointer('pointerdown', 50, 50));
    dispatchEvent(pointer('pointermove', 180, 60));
    expect(document.querySelector('[data-n5-marquee-box]')).toBeNull();
    dispatchEvent(pointer('pointerup', 180, 60));
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('draws the box in the theme color', () => {
    node.querySelector('[data-asset="a"]')!.dispatchEvent(pointer('pointerdown', 50, 50));
    dispatchEvent(pointer('pointermove', 180, 60));

    const box = document.querySelector<HTMLElement>('[data-n5-marquee-box]')!;
    expect(getComputedStyle(box).borderTopColor).toBe('rgb(212, 150, 63)');
    expect(getComputedStyle(box).backgroundColor).toBe('rgba(212, 150, 63, 0.15)');

    dispatchEvent(pointer('pointerup', 180, 60));
  });

  it('adds to the selection with Shift, Ctrl or ⌘ held', () => {
    const onStart = vi.fn();
    action.update?.({ onStart, onChange, onEnd });
    node.dispatchEvent(pointer('pointerdown', 230, 50, { shiftKey: true }));
    dispatchEvent(pointer('pointermove', 300, 60));
    dispatchEvent(pointer('pointerup', 300, 60));

    expect(onEnd).toHaveBeenCalledWith(['c'], true);
    expect(onStart).toHaveBeenCalledWith(true);
  });

  it('swallows the click that ends a drag, so nothing opens', () => {
    const clicked = vi.fn();
    const thumb = node.querySelector('[data-asset="b"]')!;
    thumb.addEventListener('click', clicked);

    thumb.dispatchEvent(pointer('pointerdown', 150, 50));
    dispatchEvent(pointer('pointermove', 10, 10));
    dispatchEvent(pointer('pointerup', 10, 10));
    thumb.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(clicked).not.toHaveBeenCalled();
  });

  it('leaves a plain click alone (moved less than a few pixels)', () => {
    const clicked = vi.fn();
    const thumb = node.querySelector('[data-asset="b"]')!;
    thumb.addEventListener('click', clicked);

    thumb.dispatchEvent(pointer('pointerdown', 150, 50));
    dispatchEvent(pointer('pointermove', 152, 51));
    dispatchEvent(pointer('pointerup', 152, 51));
    thumb.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    expect(clicked).toHaveBeenCalled();
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('ignores touch and pen: phones keep long-press selection', () => {
    node.dispatchEvent(pointer('pointerdown', 50, 50, { pointerType: 'touch' }));
    dispatchEvent(pointer('pointermove', 300, 60, { pointerType: 'touch' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('keeps native dragging of images and links from starting', () => {
    node.querySelector('[data-asset="a"]')!.dispatchEvent(pointer('pointerdown', 50, 50));
    const drag = new DragEvent('dragstart', { bubbles: true, cancelable: true });
    node.querySelector('[data-asset="a"]')!.dispatchEvent(drag);

    expect(drag.defaultPrevented).toBe(true);
  });
});
