<script lang="ts">
  import AlbumCover from '#lib/components/album-page/AlbumCover.svelte';
  import { Route } from '#lib/route.ts';
  import type { AlbumResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiImageOutline } from '@mdi/js';
  import { locale, t } from 'svelte-i18n';
  import { leafOf } from '../album-path.ts';
  import { n5t } from '../i18n.ts';

  // n5: an album in the albums tab: a square cover, its name (the last part, the folder is the page it sits on), how
  // many items, and whether it is shared
  let { album, fullName = false }: { album: AlbumResponseDto; fullName?: boolean } = $props();

  const name = $derived(fullName ? album.albumName : leafOf(album.albumName));
</script>

<a href={Route.viewAlbum(album)} class="group block min-w-0" data-testid="album-card" data-n5-album-tile={album.id}>
  <!-- a fixed square box, the cover fills it absolutely: Safari sized the image by its own (often portrait) ratio and
       it ran over the name under it -->
  <span class="relative block aspect-square overflow-hidden rounded-[14px] bg-n5-surface" data-n5-cover>
    {#if album.albumThumbnailAssetId}
      <AlbumCover
        {album}
        class="absolute inset-0 size-full rounded-none object-cover transition group-hover:brightness-90"
      />
    {:else}
      <span class="absolute inset-0 grid place-items-center bg-n5-surface-2 text-n5-faint" data-n5-no-cover>
        <Icon icon={mdiImageOutline} size="28" aria-hidden />
      </span>
    {/if}
  </span>
  <span class="mt-1.5 block truncate text-[14.5px] font-[650] text-n5-fg" title={album.albumName}>
    {name || $t('unnamed_album')}
  </span>
  <span class="block truncate text-[12px] text-n5-muted tabular-nums">
    {$n5t('n5_items', { count: album.assetCount.toLocaleString($locale ?? undefined) })}{#if album.shared}
      · <span>{$t('shared')}</span>{/if}
  </span>
</a>
