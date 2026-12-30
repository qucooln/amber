// n5: the corner where the progress panels sit (uploads, exports to edit projects), one above the other, on every page.
// Put on <body>: inside the sidebar the thumbnails of the page would sit above them and take their clicks.
export const panelStack = () => {
  let stack = document.querySelector<HTMLElement>('[data-n5-panels]');
  if (!stack) {
    stack = document.createElement('div');
    stack.dataset.n5Panels = '';
    stack.className =
      'pointer-events-none fixed inset-x-2 bottom-2 z-30 flex flex-col gap-2 sm:inset-x-auto sm:inset-e-4 sm:bottom-4 sm:w-96';
    document.body.append(stack);
  }
  return stack;
};
