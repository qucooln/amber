import type { LensLevel } from './geometry.ts';

// n5: the photos' zoom levels at the bottom of a phone. The tab bar is «photos · collections»;
// the photos tapped again while they show, it shrinks to the photos' aperture and makes room for «rings · year ·
// month · all». A level picked, the photos go there and the levels stay 2.5 s more (to see what was picked and what
// the photos became), then the tab bar comes back; nothing picked, after 5 s; the aperture tapped, at once. Scrolling
// never calls them up: which level the photos are at, their layout tells.
// The photos page (a lens page, shown) hands over how to change level; the tab bar shows the levels.

export const LEVELS: LensLevel[] = ['rings', 'year', 'month', 'all'];
// the aperture's f: 1 all … 4 rings
export const apertureOf = (level: LensLevel) => 4 - LEVELS.indexOf(level);

export const STAY_MS = 2500;
export const IDLE_MS = 5000;

export const lensBar = $state<{
  // set while the new photos page shows (undefined: no levels to offer)
  goTo?: (level: LensLevel) => Promise<void> | void;
  level: LensLevel;
  open: boolean;
  // the aperture's f while the photos change level (LensZoom's, a frame at a time); unset, the level's
  f?: number;
}>({ level: 'all', open: false });

let timer: ReturnType<typeof setTimeout> | undefined;
let picking = 0;

const hideIn = (ms: number) => {
  clearTimeout(timer);
  timer = setTimeout(() => (lensBar.open = false), ms);
};

export const openLevels = () => {
  if (!lensBar.goTo) {
    return;
  }
  lensBar.open = true;
  hideIn(IDLE_MS);
};

export const closeLevels = () => {
  clearTimeout(timer);
  picking++;
  lensBar.open = false;
};

// a finger on the levels: they stay while it is there
export const holdLevels = () => clearTimeout(timer);

export const pickLevel = async (level: LensLevel) => {
  const goTo = lensBar.goTo;
  if (!goTo) {
    return;
  }
  clearTimeout(timer);
  const mine = ++picking;
  if (level !== lensBar.level) {
    // the bar shows the pick at once; the photos follow, the aperture with them (still until they move)
    lensBar.f ??= apertureOf(lensBar.level);
    lensBar.level = level;
    try {
      await goTo(level);
    } finally {
      lensBar.f = undefined;
    }
  }
  if (mine === picking && lensBar.open) {
    hideIn(STAY_MS);
  }
};
