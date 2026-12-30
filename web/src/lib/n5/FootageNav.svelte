<script lang="ts">
  import { Icon, NavbarGroup, NavbarItem } from '@immich/ui';
  import {
    mdiCogOutline,
    mdiDeleteOutline,
    mdiFilmstripBoxMultiple,
    mdiFolderOutline,
    mdiImageMultipleOutline,
    mdiPlus,
  } from '@mdi/js';
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import { newCollection } from './collection/collection-actions';
  import { collections, loadCollections } from './collection/collections.svelte';
  import { footageSpaces, loadFootageSpaces } from './footage-spaces.svelte';
  import { n5t } from './i18n.ts';

  // n5: the footage section only appears once you belong to a footage space
  onMount(async () => {
    const spaces = await loadFootageSpaces();
    if (spaces.length > 0 && !collections.list) {
      await loadCollections().catch(() => {});
    }
  });

  const rowClass =
    'flex w-full place-items-center gap-2 rounded-e-full py-2 pe-4 ps-14 text-sm hover:bg-subtle hover:text-primary dark:text-immich-dark-fg';
  const isCurrent = (id: string) => page.url.pathname.startsWith(`/footage/collections/${id}`);
</script>

{#if footageSpaces.spaces?.length}
  <NavbarGroup title={$n5t('n5_footage')} size="tiny" />
  <NavbarItem
    title={$n5t('n5_all_footage')}
    href="/footage"
    icon={mdiFilmstripBoxMultiple}
    isActive={() => page.url.pathname === '/footage' || page.url.pathname.startsWith('/footage/photos')}
  />
  <NavbarItem
    title={$n5t('n5_folders')}
    href="/footage/folders"
    icon={mdiFolderOutline}
    isActive={() => page.url.pathname.startsWith('/footage/folders')}
  />
  <NavbarItem
    title={$n5t('n5_collections')}
    href="/footage/collections"
    icon={mdiImageMultipleOutline}
    isActive={() => page.url.pathname === '/footage/collections'}
  />
  {#each collections.list ?? [] as collection (collection.id)}
    <a
      href="/footage/collections/{collection.id}"
      class="{rowClass} {isCurrent(collection.id) ? 'bg-primary/10 text-primary' : ''}"
      title={collection.name}
    >
      <span class="grow truncate">{collection.name}</span>
      <span class="text-xs text-gray-500 dark:text-gray-400">{collection.footageCount + collection.photoCount}</span>
    </a>
  {/each}
  <button type="button" class="{rowClass} text-gray-500 dark:text-gray-400" onclick={newCollection}>
    <Icon icon={mdiPlus} size="1.1em" class="shrink-0" aria-hidden />
    <span class="grow truncate text-start">{$n5t('n5_new_collection')}</span>
  </button>
  <NavbarItem
    title={$n5t('n5_recycle')}
    href="/footage/recycle"
    icon={mdiDeleteOutline}
    isActive={() => page.url.pathname.startsWith('/footage/recycle')}
  />
  <NavbarItem title={$n5t('n5_footage_settings')} href="/footage/settings" icon={mdiCogOutline} />
{/if}
