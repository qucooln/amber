/* eslint-disable tscompat/tscompat -- touch events: a dialog is a sheet on phones only, which have them; desktop
   Safari, which the rule checks against, has none and never gets here */
// n5 (motion B): a dialog on a phone is a sheet from the bottom (workbench.css). Dragged down it follows the finger;
// let go far enough (or flicked) it goes down and closes (its own close button), else it springs back. Only a sheet
// with a close button, from where its content is not scrolled
import { mdiClose } from '@mdi/js';
import { DURATION, EASE } from '../theme/motion.ts';

const LOCK = 10;
const FIELDS = 'input, textarea, select, [contenteditable], [role="slider"]';

const closeButtonOf = (card: Element) =>
  [...card.querySelectorAll('button')].find((button) => button.querySelector(`path[d="${CSS.escape(mdiClose)}"]`));

// something between the touch and the sheet scrolled away from its top: the drag scrolls it back first
const scrolledAway = (from: Element, card: Element) => {
  for (let node: Element | null = from; node && node !== card; node = node.parentElement) {
    if (node.scrollTop > 0) {
      return true;
    }
  }
  return false;
};

export const sheetDrag = () => {
  let start: { x: number; y: number; id: number } | null = null;
  let card: HTMLElement | null = null;
  let close: HTMLButtonElement | undefined;
  let engaged = false;
  let last = { y: 0, time: 0 };
  let velocity = 0;

  const onStart = (event: TouchEvent) => {
    start = null;
    engaged = false;
    const target = event.target as Element | null;
    const sheet = target?.closest<HTMLElement>('[data-dialog-content] > div > div');
    if (!target || !sheet || innerWidth >= 640 || event.touches.length !== 1 || target.closest(FIELDS)) {
      return;
    }
    close = closeButtonOf(sheet);
    if (!close || scrolledAway(target, sheet)) {
      return;
    }
    card = sheet;
    const touch = event.touches[0];
    start = { x: touch.clientX, y: touch.clientY, id: touch.identifier };
    last = { y: touch.clientY, time: event.timeStamp };
    velocity = 0;
  };

  const onMove = (event: TouchEvent) => {
    const touch = start && [...event.touches].find(({ identifier }) => identifier === start!.id);
    if (!start || !card || !touch) {
      return;
    }
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (!engaged) {
      if (Math.abs(dx) < LOCK && Math.abs(dy) < LOCK) {
        return;
      }
      if (dy <= Math.abs(dx)) {
        start = null;
        return;
      }
      engaged = true;
    }
    event.preventDefault();
    const elapsed = event.timeStamp - last.time;
    if (elapsed > 0) {
      velocity = (touch.clientY - last.y) / elapsed;
    }
    last = { y: touch.clientY, time: event.timeStamp };
    card.style.transition = 'none';
    card.style.transform = `translateY(${Math.max(0, dy)}px)`;
  };
  // (a touch move listener that may stop scrolling makes every scroll wait for the page's script: there only while a
  // sheet is open. Dialogs go straight into the body)
  let holding = false;
  const hold = () => {
    const wanted = innerWidth < 640 && !!document.querySelector('[data-dialog-content]');
    if (wanted !== holding) {
      holding = wanted;
      if (wanted) {
        addEventListener('touchmove', onMove, { capture: true, passive: false });
      } else {
        removeEventListener('touchmove', onMove, { capture: true });
      }
    }
  };
  const dialogs = new MutationObserver(() => {
    hold();
    requestAnimationFrame(hold);
  });

  const onEnd = (event: TouchEvent) => {
    if (!start || !card || !engaged) {
      start = null;
      return;
    }
    const sheet = card;
    const button = close;
    const touch = [...event.changedTouches].find(({ identifier }) => identifier === start!.id);
    const dy = event.type === 'touchend' && touch ? touch.clientY - start.y : 0;
    start = null;
    engaged = false;
    if (event.timeStamp - last.time > 100) {
      velocity = 0;
    }
    sheet.style.transition = `transform ${DURATION.springBack}ms ${EASE.ios}`;
    if (button && (dy > sheet.getBoundingClientRect().height * 0.25 || (velocity > 0.5 && dy > 40))) {
      sheet.style.transform = 'translateY(100%)';
      setTimeout(() => button.click(), DURATION.springBack);
    } else {
      sheet.style.transform = '';
    }
  };

  const options = { capture: true };
  addEventListener('touchstart', onStart, { capture: true, passive: true });
  addEventListener('touchend', onEnd, options);
  addEventListener('touchcancel', onEnd, options);
  dialogs.observe(document.body, { childList: true });
  hold();
  return () => {
    dialogs.disconnect();
    removeEventListener('touchstart', onStart, options);
    removeEventListener('touchmove', onMove, options);
    removeEventListener('touchend', onEnd, options);
    removeEventListener('touchcancel', onEnd, options);
  };
};
