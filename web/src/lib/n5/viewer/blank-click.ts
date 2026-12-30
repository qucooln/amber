// n5: on a computer, a click on the dark ground around the photo closes the viewer, as in any photo app.
// What counts as the ground: not the photo (its box, data-n5-photo-box, the size it is shown at) nor a video, not a
// button or a link, and not the end of a drag (a pan, a swipe), which moves more than a few pixels.
const MEDIA = '[data-n5-photo-box], video, [data-n5-panorama]';
const CONTROLS = 'button, a, input, textarea, select, [role="button"], [contenteditable]';
const DRAG = 6;

type Point = { x: number; y: number };

export const isBlankClick = (event: MouseEvent, container: HTMLElement, down?: Point) => {
  if (event.button !== 0 || event.defaultPrevented) {
    return false;
  }
  if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG) {
    return false;
  }
  const target = event.target as Element | null;
  if (!target || !container.contains(target) || target.closest(CONTROLS)) {
    return false;
  }
  return ![...container.querySelectorAll(MEDIA)].some((media) => {
    const { left, right, top, bottom, width } = media.getBoundingClientRect();
    return (
      width > 0 && event.clientX >= left && event.clientX <= right && event.clientY >= top && event.clientY <= bottom
    );
  });
};
