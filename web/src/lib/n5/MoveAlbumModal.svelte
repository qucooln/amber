<script lang="ts">
  import { getAllAlbums, type AlbumResponseDto } from '@immich/sdk';
  import { Field, FormModal, Icon, Input } from '@immich/ui';
  import { mdiFolderMoveOutline, mdiFolderOutline, mdiImageAlbum } from '@mdi/js';
  import { onMount } from 'svelte';
  import { albumNameSegments, allFolderPaths, folderOf, leafOf, normalizeFolderPath } from './album-path.ts';
  import { moveAlbumToFolder, toastMovedWithUndo } from './folder-actions.ts';
  import { n5t } from './i18n.ts';
  import { sidebarAlbums } from './sidebar-albums.svelte';

  // n5: pick an existing folder, the top level or type a new folder for an album
  type Props = {
    album: AlbumResponseDto;
    onClose: (album?: AlbumResponseDto) => void;
  };

  const { album, onClose }: Props = $props();

  let albums = $state(sidebarAlbums.albums);
  let selected = $state(folderOf(album.albumName));
  let newFolder = $state('');

  onMount(async () => {
    albums ??= await getAllAlbums({});
  });

  const folders = $derived(allFolderPaths((albums ?? []).map(({ albumName }) => albumName)));
  const target = $derived(newFolder.trim() ? normalizeFolderPath(newFolder) : selected);

  const onSubmit = async () => {
    if (target === folderOf(album.albumName)) {
      onClose();
      return;
    }
    const from = folderOf(album.albumName);
    const moved = await moveAlbumToFolder(album, target);
    if (moved) {
      toastMovedWithUndo([{ album: moved, from }], target);
      onClose(moved);
    }
  };
</script>

<FormModal
  title={$n5t('n5_move_to_folder_title')}
  icon={mdiFolderMoveOutline}
  size="small"
  submitText={$n5t('n5_move')}
  onClose={() => onClose()}
  {onSubmit}
>
  <div role="radiogroup" aria-label={$n5t('n5_album_folder')} class="mb-4 flex max-h-72 flex-col overflow-y-auto">
    {#each ['', ...folders] as path (path)}
      <label
        class="flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pe-2 hover:bg-subtle"
        style="padding-inline-start: {0.5 + (path ? albumNameSegments(path).length - 1 : 0)}rem"
        title={path}
      >
        <input type="radio" name="n5-folder" value={path} bind:group={selected} disabled={!!newFolder.trim()} />
        <Icon icon={path ? mdiFolderOutline : mdiImageAlbum} size="1.25em" class="shrink-0" aria-hidden />
        <span class="truncate text-sm">{path ? leafOf(path) : $n5t('n5_top_level')}</span>
      </label>
    {/each}
  </div>
  <Field label={$n5t('n5_new_folder')}>
    <Input bind:value={newFolder} />
  </Field>
</FormModal>
