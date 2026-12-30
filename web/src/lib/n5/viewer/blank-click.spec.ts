import { isBlankClick } from './blank-click.ts';

const stage = () => {
  document.body.innerHTML = `
    <div id="stage" style="position:fixed;left:0;top:0;width:1000px;height:600px">
      <div data-n5-photo-box style="position:absolute;left:400px;top:0;width:200px;height:600px;pointer-events:none"></div>
      <button id="next" style="position:absolute;left:900px;top:280px;width:40px;height:40px">›</button>
    </div>`;
  return document.querySelector<HTMLElement>('#stage')!;
};
const click = (target: Element, x: number, y: number) =>
  new MouseEvent('click', { bubbles: true, button: 0, clientX: x, clientY: y, relatedTarget: null }) as MouseEvent & {
    target: Element;
  };
const at = (container: HTMLElement, target: Element, x: number, y: number, down?: { x: number; y: number }) => {
  const event = click(target, x, y);
  Object.defineProperty(event, 'target', { value: target });
  return isBlankClick(event, container, down);
};

describe('isBlankClick', () => {
  it('is the dark ground beside the photo', () => {
    const container = stage();
    expect(at(container, container, 100, 300, { x: 100, y: 300 })).toBe(true);
  });

  it('is not the photo itself', () => {
    const container = stage();
    expect(at(container, container, 500, 300, { x: 500, y: 300 })).toBe(false);
  });

  it('is not a button on the ground', () => {
    const container = stage();
    expect(at(container, container.querySelector('#next')!, 910, 290)).toBe(false);
  });

  it('is not the end of a drag', () => {
    const container = stage();
    expect(at(container, container, 100, 300, { x: 300, y: 300 })).toBe(false);
  });
});
