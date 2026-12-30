// n5: the arithmetic of drag-to-select ("marquee"), kept apart from the DOM

export type Point = { x: number; y: number };
export type Box = { left: number; top: number; right: number; bottom: number };

export const rectBetween = (a: Point, b: Point): Box => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
});

export const intersects = (a: Box, b: Box) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

// boxes are kept in content coordinates (the page as if it did not scroll), so thumbnails that scrolled away and
// were taken out of the page still count
export const selectedIn = (seen: Map<string, Box>, box: Box) =>
  [...seen].filter(([, rect]) => intersects(rect, box)).map(([id]) => id);

const EDGE = 48;
const MAX_STEP = 24;

// pixels to scroll per frame while dragging near the top or bottom of the scrolling area
export const autoScrollStep = (pointerY: number, area: { top: number; bottom: number }) => {
  if (pointerY < area.top + EDGE) {
    return -Math.round(MAX_STEP * Math.min(1, (area.top + EDGE - pointerY) / EDGE));
  }
  if (pointerY > area.bottom - EDGE) {
    return Math.round(MAX_STEP * Math.min(1, (pointerY - (area.bottom - EDGE)) / EDGE));
  }
  return 0;
};
