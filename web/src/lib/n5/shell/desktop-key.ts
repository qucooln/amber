// A window shortcut must not change the page under a dialog, a preview or the culling view.
export const desktopKey = (event: KeyboardEvent) =>
  !event.defaultPrevented &&
  !event.isComposing &&
  !document.body.classList.contains('asset-viewer-open') &&
  !document.querySelector('dialog[open], [data-dialog-content], [role="dialog"][aria-modal="true"], [data-n5-cull]');
