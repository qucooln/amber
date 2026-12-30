<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { Icon } from '@immich/ui';
  import { mdiFolderOutline } from '@mdi/js';
  import { folderHref } from '../album-path.ts';
  import type { AlbumTreeFolder, AlbumTreeNode } from '../album-tree.ts';
  import { n5t } from '../i18n.ts';

  // n5: a folder in the albums tab: the covers of its first four albums as a mosaic; opens its own page
  let { folder }: { folder: AlbumTreeFolder } = $props();

  const albumsIn = (nodes: AlbumTreeNode[]): string[] =>
    nodes.flatMap((node) =>
      node.kind === 'album' ? (node.album.albumThumbnailAssetId ?? []) : albumsIn(node.children),
    );
  const covers = $derived(albumsIn(folder.children).slice(0, 4));
</script>

<a href={folderHref(folder.path)} class="group block min-w-0" data-n5-folder-tile={folder.path}>
  <span
    class="grid aspect-square grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-[14px] bg-n5-surface transition group-hover:brightness-90"
  >
    {#each Array.from({ length: 4 }, (_, index) => covers[index]) as cover, index (index)}
      <!-- every cell fills its quarter whatever the photo's ratio (absolutely placed, as in AlbumTile) -->
      <span class="relative min-h-0 overflow-hidden bg-n5-surface-2">
        {#if cover}
          <img
            src={getAssetMediaUrl({ id: cover })}
            alt=""
            class="absolute inset-0 size-full object-cover"
            loading="lazy"
          />
        {:else}
          <span class="absolute inset-0 grid place-items-center text-n5-faint">
            <Icon icon={mdiFolderOutline} size="18" aria-hidden />
          </span>
        {/if}
      </span>
    {/each}
  </span>
  <span class="mt-1.5 block truncate text-[14.5px] font-[650] text-n5-fg" title={folder.path}>{folder.name}</span>
  <span class="block truncate text-[12px] text-n5-muted tabular-nums">
    {$n5t('n5_albums_count', { count: folder.albumCount })}
  </span>
</a>
