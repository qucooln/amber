import { updateAlbumInfoMutation } from '#lib/queries/album.query.ts';
import { executeMutation } from '#lib/queries/client.ts';
import { createAlbumAndRedirect } from '#lib/utils/album-utils.ts';
import type { AlbumResponseDto } from '@immich/sdk';
import { modalManager, toastManager } from '@immich/ui';
import { t } from 'svelte-i18n';
import { get } from 'svelte/store';
import FolderNameModal from './FolderNameModal.svelte';
import {
  SEPARATOR,
  albumNameSegments,
  folderOf,
  joinAlbumName,
  moveAlbumName,
  renameFolderInName,
} from './album-path.ts';
import { renameFolderInOrder } from './album-tree.ts';
import { n5t } from './i18n.ts';
import { albumOrder, openAlbumFolders, saveAlbumOrder } from './sidebar-albums.svelte';

// n5: folders are prefixes of album names, so every folder operation renames albums

export const renameAlbum = (album: AlbumResponseDto, albumName: string) =>
  executeMutation(
    () => updateAlbumInfoMutation({ error: { toast: 'errors.unable_to_save_album' } }),
    [{ id: album.id, updateAlbumDto: { albumName } }],
  );

// show the folder (and its parents) in the sidebar
const reveal = (folderPath: string) => {
  const folders = albumNameSegments(folderPath).map((_, i, all) => all.slice(0, i + 1).join(SEPARATOR));
  openAlbumFolders.update((open) => [...open, ...folders.filter((path) => path && !open.includes(path))]);
};

export const moveAlbumToFolder = async (album: AlbumResponseDto, folderPath: string) => {
  const albumName = moveAlbumName(album.albumName, folderPath);
  if (albumName === album.albumName) {
    return album;
  }
  const response = await renameAlbum(album, albumName);
  if (response && folderOf(albumName)) {
    reveal(folderOf(albumName));
  }
  return response;
};

export const renameFolder = async (albums: AlbumResponseDto[], folderPath: string, newName: string) => {
  const parent = albumNameSegments(folderPath).slice(0, -1).join(SEPARATOR);
  const target = joinAlbumName(parent, newName.trim());
  let count = 0;
  for (const album of albums) {
    const albumName = renameFolderInName(album.albumName, folderPath, target);
    if (albumName && (await renameAlbum(album, albumName))) {
      count++;
    }
  }
  if (albumOrder.value) {
    await saveAlbumOrder(renameFolderInOrder(albumOrder.value, folderPath, target));
  }
  openAlbumFolders.update((open) =>
    open.map((path) =>
      path === folderPath || path.startsWith(`${folderPath}${SEPARATOR}`)
        ? target + path.slice(folderPath.length)
        : path,
    ),
  );
  return count;
};

export const createAlbumInFolder = async (folderPath: string, name: string) => {
  reveal(folderPath);
  await createAlbumAndRedirect(joinAlbumName(folderPath, name.trim()));
};

// n5 («new folder»): a folder is a prefix of album names, so it starts with its first album: its name,
// then the first album's (the folder's name by default)
const askName = (props: {
  title: string;
  label: string;
  submitText: string;
  value?: string;
}): Promise<string | undefined> => modalManager.show(FolderNameModal, props);
export const newFolder = async (parent: string) => {
  const $n5t = get(n5t);
  const folder = await askName({
    title: $n5t(parent ? 'n5_new_subfolder' : 'n5_kind_folder_new'),
    label: get(t)('name'),
    submitText: get(t)('create'),
  });
  if (!folder?.trim()) {
    return;
  }
  const path = joinAlbumName(parent, folder.trim());
  const album = await askName({
    title: $n5t('n5_new_folder_first_album', { folder: folder.trim() }),
    label: get(t)('album_name'),
    submitText: get(t)('create'),
    value: folder.trim(),
  });
  if (album?.trim()) {
    await createAlbumInFolder(path, album);
  }
};

// n5 (every move can be undone): «moved to …» with «undo», which puts each album back in its folder
export const toastMovedWithUndo = (moved: { album: AlbumResponseDto; from: string }[], folderPath: string) => {
  if (moved.length === 0) {
    return;
  }
  const $n5t = get(n5t);
  toastManager.primary(
    {
      description: $n5t('n5_moved_to', { folder: folderPath || $n5t('n5_top_level') }),
      button: {
        label: get(t)('undo'),
        color: 'secondary',
        onclick: () => void Promise.all(moved.map(({ album, from }) => moveAlbumToFolder(album, from))),
      },
    },
    { timeout: 5000 },
  );
};

// several albums (cards dragged or a menu's «move to folder»), with one «undo»
export const moveAlbumsToFolder = async (albums: AlbumResponseDto[], folderPath: string) => {
  const moved: { album: AlbumResponseDto; from: string }[] = [];
  for (const album of albums) {
    const from = folderOf(album.albumName);
    if (from === folderPath) {
      continue;
    }
    const response = await moveAlbumToFolder(album, folderPath);
    if (response) {
      moved.push({ album: response, from });
    }
  }
  toastMovedWithUndo(moved, folderPath);
  return moved.length;
};
