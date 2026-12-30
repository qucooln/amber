<script lang="ts">
  import UserAvatar from '#lib/components/shared-components/UserAvatar.svelte';
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import AlbumTile from '#lib/n5/albums/AlbumTile.svelte';
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { Route } from '#lib/route.ts';
  import type { AlbumResponseDto, PartnerResponseDto } from '@immich/sdk';
  import { locale } from 'svelte-i18n';

  // n5: the sharing page of a computer: the albums you
  // share, those shared with you, then the partners; a section with nothing in it is left out
  interface Props {
    albums: AlbumResponseDto[];
    partners: PartnerResponseDto[];
  }

  let { albums, partners }: Props = $props();

  // the owner is always the first album user (as upstream's isAlbumOwner)
  const isMine = (album: AlbumResponseDto) => album.albumUsers[0]?.user.id === authManager.user.id;
  const mine = $derived(albums.filter((album) => isMine(album)));
  const theirs = $derived(albums.filter((album) => !isMine(album)));
</script>

{#snippet head(title: N5Message, count: number)}
  <div class="mb-3 flex min-h-7 items-center gap-2">
    <h2 class="text-[14.5px] font-bold">{$n5t(title)}</h2>
    <span class="text-xs text-n5-muted tabular-nums">{count.toLocaleString($locale ?? undefined)}</span>
  </div>
{/snippet}

<div class="px-5 pb-6" data-n5-desk-sharing>
  {#each [{ title: 'n5_sharing_mine', list: mine }, { title: 'n5_sharing_theirs', list: theirs }] as const as group (group.title)}
    {#if group.list.length > 0}
      <section class="mt-2 mb-6">
        {@render head(group.title, group.list.length)}
        <div class="grid grid-cols-[repeat(auto-fill,minmax(168px,1fr))] gap-x-4 gap-y-5">
          {#each group.list as album (album.id)}
            <AlbumTile {album} fullName />
          {/each}
        </div>
      </section>
    {/if}
  {/each}
  {#if partners.length > 0}
    <section class="mt-2 mb-6">
      {@render head('n5_sharing_partners', partners.length)}
      <div class="flex flex-col overflow-hidden rounded-[14px] bg-n5-fg/4">
        {#each partners as partner (partner.id)}
          <a href={Route.viewPartner(partner)} class="flex items-center gap-3 px-4 py-3 hover:bg-n5-fg/4">
            <UserAvatar user={partner} size="md" />
            <span class="min-w-0">
              <b class="block truncate text-[13.5px] font-semibold">{partner.name}</b>
              <small class="block truncate text-xs text-n5-muted">{partner.email}</small>
            </span>
          </a>
        {/each}
      </div>
    </section>
  {/if}
  {#if albums.length === 0 && partners.length === 0}
    <p class="py-24 text-center text-sm text-n5-muted" data-n5-sharing-empty>{$n5t('n5_sharing_none')}</p>
  {/if}
</div>
