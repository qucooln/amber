import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
import { addAssetsToAlbumsMutation } from '#lib/queries/album.query.ts';
import { executeMutation } from '#lib/queries/client.ts';
import { handleError } from '#lib/utils/handle-error.ts';
import { updateAssets } from '@immich/sdk';
import { toastManager } from '@immich/ui';
import { get } from 'svelte/store';
import { n5t } from '../i18n.ts';

// n5: a photo dragged out of a grid (or the selection, when it is one of them)
// onto the sidebar: onto «favorites» it is a favorite, onto an album it is added to it. The places it can go are
// marked while dragging ([data-n5-drop="favorites"], [data-n5-drop-album]); the one under the pointer lights up
const TYPE = 'application/x-n5-assets';
const TARGETS = '[data-n5-drop="favorites"], [data-n5-drop-album]';
const DRAGGING = 'n5-dragging-items';
const OVER = 'n5-drop-over';

let dragging: string[] = [];
let over: HTMLElement | undefined;

const light = (target: HTMLElement | undefined) => {
  if (over !== target) {
    over?.classList.remove(OVER);
    target?.classList.add(OVER);
    over = target;
  }
};

const targetOf = (event: DragEvent) =>
  (event.target instanceof Element ? event.target.closest<HTMLElement>(TARGETS) : null) ?? undefined;

// a small count beside the pointer, as the drag image
const badge = (count: number) => {
  const element = document.createElement('div');
  element.textContent = String(count);
  element.style.cssText =
    'position:fixed;top:-100px;left:-100px;min-width:28px;height:28px;padding:0 8px;border-radius:14px;display:grid;place-items:center;font:600 13px system-ui;background:var(--n5-accent);color:#1a1206';
  document.body.append(element);
  setTimeout(() => element.remove(), 0);
  return element;
};

const drop = async (target: HTMLElement, ids: string[]) => {
  const $n5t = get(n5t);
  if (target.dataset.n5Drop === 'favorites') {
    try {
      await updateAssets({ assetBulkUpdateDto: { ids, isFavorite: true } });
      toastManager.primary($n5t('n5_dropped_favorites', { count: ids.length }));
    } catch (error) {
      handleError(error, $n5t('n5_drop_failed'));
    }
    return;
  }
  const albumId = target.dataset.n5DropAlbum;
  if (albumId) {
    await executeMutation(addAssetsToAlbumsMutation, { albumIds: [albumId], assetIds: ids });
  }
};

export const startPhotoDrag = () => {
  const onStart = (event: DragEvent) => {
    const cell = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-asset]') : null;
    const id = cell?.dataset.asset;
    if (!id || !event.dataTransfer) {
      return;
    }
    const selected = assetMultiSelectManager.assets.map((asset) => asset.id);
    dragging = selected.includes(id) ? selected : [id];
    event.dataTransfer.effectAllowed = 'copy';
    event.dataTransfer.setData(TYPE, JSON.stringify(dragging));
    event.dataTransfer.setDragImage(badge(dragging.length), 14, 14);
    document.body.classList.add(DRAGGING);
  };
  const onOver = (event: DragEvent) => {
    if (dragging.length === 0) {
      return;
    }
    const target = targetOf(event);
    light(target);
    if (target && event.dataTransfer) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  };
  const onDrop = (event: DragEvent) => {
    const target = targetOf(event);
    const ids = dragging;
    end();
    if (target && ids.length > 0) {
      event.preventDefault();
      void drop(target, ids);
    }
  };
  const end = () => {
    dragging = [];
    light(undefined);
    document.body.classList.remove(DRAGGING);
  };
  document.addEventListener('dragstart', onStart);
  document.addEventListener('dragover', onOver);
  document.addEventListener('drop', onDrop);
  document.addEventListener('dragend', end);
  return () => {
    document.removeEventListener('dragstart', onStart);
    document.removeEventListener('dragover', onOver);
    document.removeEventListener('drop', onDrop);
    document.removeEventListener('dragend', end);
  };
};
