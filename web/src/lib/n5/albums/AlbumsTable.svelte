<script lang="ts">
  import AlbumCover from '#lib/components/album-page/AlbumCover.svelte';
  import { Route } from '#lib/route.ts';
  import { getAssetStatistics, type AlbumResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiAccountMultipleOutline, mdiFolderOutline, mdiHeart } from '@mdi/js';
  import { onMount } from 'svelte';
  import { locale, t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { folderHref, leafOf } from '../album-path.ts';
  import type { AlbumTreeFolder, AlbumTreeNode } from '../album-tree.ts';
  import { n5t } from '../i18n.ts';

  // n5: the albums page as a table: name, how many, when, shared
  // with, last changed; favorites first (on the page itself), then the folders, then the albums
  interface Props {
    favorites: boolean;
    folders: AlbumTreeFolder[];
    albums: AlbumResponseDto[];
  }

  let { favorites, folders, albums }: Props = $props();

  let favoriteCount = $state<number>();
  onMount(() => {
    if (favorites) {
      void getAssetStatistics({ isFavorite: true })
        .then(({ total }) => (favoriteCount = total))
        .catch(() => {});
    }
  });

  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const month = (date: string) => {
    const value = new Date(date);
    return `${value.getFullYear()}.${String(value.getMonth() + 1).padStart(2, '0')}`;
  };
  const span = (start?: string, end?: string) => {
    if (!start || !end) {
      return '';
    }
    const [from, to] = [month(start), month(end)];
    return from === to ? from : `${from} – ${to}`;
  };
  const albumsIn = (nodes: AlbumTreeNode[]): AlbumResponseDto[] =>
    nodes.flatMap((node) => (node.kind === 'album' ? [node.album] : albumsIn(node.children)));
  const folderSpan = (folder: AlbumTreeFolder) => {
    const inside = albumsIn(folder.children);
    const starts = inside
      .map((album) => album.startDate)
      .filter((date): date is string => !!date)
      .sort();
    const ends = inside
      .map((album) => album.endDate)
      .filter((date): date is string => !!date)
      .sort();
    return span(starts[0], ends.at(-1));
  };
  const day = (date: string) =>
    new Date(date).toLocaleDateString($locale ?? undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  const sharedWith = (album: AlbumResponseDto) =>
    album.albumUsers
      .slice(1)
      .map(({ user }) => user.name)
      .join('、');

  const open = (href: string) => () => void goto(href);
</script>

<table class="w-full border-collapse text-[13px] text-n5-fg" data-n5-albums-table>
  <thead>
    <tr class="text-left text-[11.5px] font-semibold text-n5-muted [&>th]:h-8 [&>th]:px-2 [&>th]:font-semibold">
      <th>{$n5t('n5_table_name')}</th>
      <th>{$n5t('n5_table_count')}</th>
      <th>{$n5t('n5_table_when')}</th>
      <th>{$n5t('n5_table_shared')}</th>
      <th>{$n5t('n5_table_updated')}</th>
    </tr>
  </thead>
  <tbody class="[&_td]:h-12 [&_td]:px-2 [&_td]:whitespace-nowrap [&>tr]:border-t [&>tr]:border-n5-line">
    {#if favorites}
      <tr class="cursor-default hover:bg-n5-fg/4" onclick={open(Route.favorites())} data-n5-album-row="favorites">
        <td>
          <a href={Route.favorites()} class="flex items-center gap-2.5 font-semibold">
            <span class="grid size-8 place-items-center rounded-md bg-n5-surface text-n5-muted">
              <Icon icon={mdiHeart} size="16" aria-hidden />
            </span>{$n5t('n5_nav_favorites')}
          </a>
        </td>
        <td class="text-n5-fg/70 tabular-nums">
          {favoriteCount === undefined ? '' : $n5t('n5_items', { count: number(favoriteCount) })}
        </td>
        <td></td>
        <td class="text-n5-muted">—</td>
        <td class="text-n5-fg/70">{$n5t('n5_albums_pinned')}</td>
      </tr>
    {/if}
    {#each folders as folder (folder.path)}
      <tr
        class="cursor-default hover:bg-n5-fg/4"
        onclick={open(folderHref(folder.path))}
        data-n5-album-row={folder.path}
      >
        <td>
          <a href={folderHref(folder.path)} class="flex items-center gap-2.5 font-semibold">
            <span class="grid size-8 place-items-center rounded-md bg-n5-surface text-n5-muted">
              <Icon icon={mdiFolderOutline} size="16" aria-hidden />
            </span>{folder.name}
          </a>
        </td>
        <td class="text-n5-fg/70 tabular-nums">{$n5t('n5_albums_count', { count: folder.albumCount })}</td>
        <td class="text-n5-fg/70 tabular-nums">{folderSpan(folder)}</td>
        <td class="text-n5-muted">—</td>
        <td class="text-n5-muted">—</td>
      </tr>
    {/each}
    {#each albums as album (album.id)}
      <tr class="cursor-default hover:bg-n5-fg/4" onclick={open(Route.viewAlbum(album))} data-n5-album-row={album.id}>
        <td>
          <a href={Route.viewAlbum(album)} class="flex items-center gap-2.5 font-semibold">
            <span class="relative size-8 shrink-0 overflow-hidden rounded-md bg-n5-surface">
              <AlbumCover {album} class="absolute inset-0 size-full rounded-none object-cover" />
            </span>
            <span class="truncate">{leafOf(album.albumName) || $t('unnamed_album')}</span>
          </a>
        </td>
        <td class="text-n5-fg/70 tabular-nums">{$n5t('n5_items', { count: number(album.assetCount) })}</td>
        <td class="text-n5-fg/70 tabular-nums">{span(album.startDate, album.endDate)}</td>
        <td class="text-n5-fg/70">
          {#if album.shared && sharedWith(album)}
            <span class="flex items-center gap-1">
              <Icon icon={mdiAccountMultipleOutline} size="14" aria-hidden />{sharedWith(album)}
            </span>
          {:else}<span class="text-n5-muted">—</span>{/if}
        </td>
        <td class="text-n5-fg/70 tabular-nums">{day(album.updatedAt)}</td>
      </tr>
    {/each}
  </tbody>
</table>
