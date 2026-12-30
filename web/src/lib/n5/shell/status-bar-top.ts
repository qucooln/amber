/* eslint-disable tscompat/tscompat -- touch events: this runs only on iPhones and iPads (isIos), which have them;
   desktop Safari, which the rule checks against, never gets here */
import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
import { reducedMotion } from '../theme/motion.ts';
import { shownElements } from './kept-tabs.svelte.ts';

// the page's own list back to its top, smoothly (the current tab tapped again, the status bar tapped): the first box
// of the page shown that is scrolled down. Whether there was one
export const scrollPageToTop = () => {
  const scroller = shownElements('[data-n5-page] *').find(
    (element) => element.scrollTop > 0 && element.scrollHeight > element.clientHeight,
  );
  scroller?.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' });
  return !!scroller;
};

const isIos = () =>
  /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// no tap meanwhile: a navigation scrolls the document to its top by itself (SvelteKit), as a finger's drag or its
// momentum may (a list's overflow), and the keyboard
let holdUntil = 0;
export const holdStatusBarTop = (ms: number) => {
  holdUntil = Math.max(holdUntil, performance.now() + ms);
};

// iOS takes a tap on the status bar to the top of the document. Amber's pages scroll inside boxes of their own (the
// document never scrolls), so the tap did nothing. The document is made a pixel taller and kept a pixel down: the tap
// scrolls it up that pixel, and the page's list goes back to its top, as in an iPhone app (the page sits a pixel
// higher, out of sight on the iPhone's screen)
export const statusBarTop = () => {
  if (!isIos()) {
    return () => {};
  }
  const spacer = document.createElement('div');
  spacer.dataset.n5StatusBarTop = '';
  spacer.setAttribute('aria-hidden', 'true');
  spacer.style.cssText = 'height: 1px; pointer-events: none';
  document.body.append(spacer);

  let touching = false;
  let parking: ReturnType<typeof setTimeout> | undefined;
  const typing = () => !!document.activeElement?.closest('input, textarea, select, [contenteditable="true"]');
  // a pixel down again, once the document is at rest (not under a finger, nor while typing: the keyboard moves it)
  const park = () => {
    clearTimeout(parking);
    parking = setTimeout(() => {
      if (!touching && !typing() && scrollY < 1) {
        scrollTo(0, 1);
      }
    }, 300);
  };
  const onScroll = () => {
    if (scrollY >= 1) {
      return;
    }
    const tapped =
      !touching &&
      !typing() &&
      performance.now() > holdUntil &&
      !assetViewerManager.isViewing &&
      !document.querySelector('[data-dialog-content]');
    if (tapped) {
      scrollPageToTop();
      // (one tap, one scroll: iOS's own scroll of the document goes on a little)
      holdStatusBarTop(600);
    }
    park();
  };
  const onTouch = (event: TouchEvent) => {
    touching = event.touches.length > 0;
    if (!touching) {
      // (the document may still move, with the list's momentum)
      holdStatusBarTop(800);
      park();
    }
  };

  const options = { capture: true, passive: true };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('touchstart', onTouch, options);
  addEventListener('touchend', onTouch, options);
  addEventListener('touchcancel', onTouch, options);
  addEventListener('focusout', park);
  park();
  return () => {
    clearTimeout(parking);
    spacer.remove();
    removeEventListener('scroll', onScroll);
    removeEventListener('touchstart', onTouch, options);
    removeEventListener('touchend', onTouch, options);
    removeEventListener('touchcancel', onTouch, options);
    removeEventListener('focusout', park);
  };
};
