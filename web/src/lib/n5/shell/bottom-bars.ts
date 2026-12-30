// n5: what is docked at the bottom of the screen and drawn over the page — the phone's tab bar, the selection panel,
// the viewer's actions on a phone. A menu or popover ends above the highest of them, so it never covers them
import { shownElements } from './kept-tabs.svelte.ts';

const BARS =
  '[data-n5-tabbar], [data-n5-selection-bar] nav, [data-n5-viewer-bar] [data-testid="asset-viewer-navbar-actions"]';

export const roomBottom = () => {
  let bottom = window.innerHeight;
  for (const bar of shownElements(BARS)) {
    const rect = bar.getBoundingClientRect();
    // docked at the bottom only (on a computer the viewer's actions sit in its top bar)
    if (rect.height > 0 && rect.top > window.innerHeight / 2) {
      bottom = Math.min(bottom, rect.top);
    }
  }
  return bottom;
};
