import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import { handleError } from '#lib/utils/handle-error.ts';
import type { AlbumResponseDto } from '@immich/sdk';
import { persisted } from 'svelte-persisted-store';
import { get } from 'svelte/store';
import type { AlbumOrder } from './album-tree.ts';
import { n5t } from './i18n.ts';

// AlbumTree mirrors the active album query for the sidebar, lenses and context menu.
export const sidebarAlbums = $state<{ albums?: AlbumResponseDto[] }>({});

// folders the user opened in the sidebar, kept across reloads
export const openAlbumFolders = persisted<string[]>('n5-album-folders-open', [], {});

// the user's own order, kept on the server (n5 endpoint) so phone and computer show the same tree
export const albumOrder = $state<{ value?: AlbumOrder }>({});

const ORDER_URL = '/api/n5/album-order';

export const loadAlbumOrder = async () => {
  try {
    const response = await fetch(ORDER_URL);
    albumOrder.value = response.ok ? ((await response.json()) as { order: AlbumOrder }).order : {};
  } catch {
    albumOrder.value = {};
  }
};

export const saveAlbumOrder = async (order: AlbumOrder) => {
  albumOrder.value = order;
  try {
    const response = await fetch(ORDER_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order }),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }
  } catch (error) {
    handleError(error, get(n5t)('n5_order_not_saved'));
  }
};

eventManager.on({
  AuthLogout: () => {
    sidebarAlbums.albums = undefined;
    albumOrder.value = undefined;
  },
});
