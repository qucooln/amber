<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { type SharedLinkTab } from '#lib/constants.ts';
  import GroupTab from '#lib/elements/GroupTab.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getAllSharedLinksQuery } from '#lib/queries/shared-link.query.ts';
  import { Route } from '#lib/route.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { SharedLinkType } from '@immich/sdk';
  import { Container } from '@immich/ui';
  import { type Snippet } from 'svelte';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { page, type ReadonlyURLSearchParams } from '$app/state';
  import type { LayoutData } from './$types';
  import SharedLinkCard from './SharedLinkCard.svelte';

  type Props = {
    children?: Snippet;
    data: LayoutData;
  };

  const { children, data }: Props = $props();

  const query = createPreloadedQuery(getAllSharedLinksQuery);
  const sharedLinks = $derived(query.data);

  const filterMap: Record<SharedLinkTab, string> = {
    all: $t('all'),
    album: $t('albums'),
    individual: $t('individual_shares'),
  };

  let filters = Object.keys(filterMap);
  let labels = Object.values(filterMap);

  const getActiveTab = (url: { searchParams: ReadonlyURLSearchParams | URLSearchParams }) => {
    const filter = url.searchParams.get('filter');
    return filter && filters.includes(filter) ? filter : 'all';
  };

  let selectedTab = $derived(getActiveTab(page.url));

  let filteredSharedLinks = $derived(
    sharedLinks.filter(
      ({ type }) =>
        selectedTab === 'all' ||
        (type === SharedLinkType.Album && selectedTab === 'album') ||
        (type === SharedLinkType.Individual && selectedTab === 'individual'),
    ),
  );
</script>

<UserPageLayout title={data.meta.title}>
  {#snippet buttons()}
    <div class="hidden h-10 xl:block">
      <GroupTab
        label={$t('show_shared_links')}
        {filters}
        {labels}
        selected={selectedTab}
        onSelect={(value) => goto(Route.sharedLinks({ filter: value as SharedLinkTab }))}
      />
    </div>
  {/snippet}

  <!-- n5: a computer lists them across the page (the design's links table is as wide), none is said quietly -->
  {#if !mediaQueryManager.maxMd}
    <div class="px-5 pb-6" data-n5-desk-links>
      {#if sharedLinks.length === 0}
        <p class="py-24 text-center text-sm text-n5-muted">{$n5t('n5_links_none')}</p>
      {:else}
        <div class="flex flex-col gap-2">
          {#each filteredSharedLinks as sharedLink (sharedLink.id)}
            <SharedLinkCard {sharedLink} />
          {/each}
        </div>
      {/if}
      {@render children?.()}
    </div>
  {:else}
    <Container center size="medium">
      {#if sharedLinks.length === 0}
        <div
          class="flex place-content-center place-items-center rounded-lg bg-gray-100 p-12 dark:bg-immich-dark-gray dark:text-immich-gray"
        >
          <p>{$t('you_dont_have_any_shared_links')}</p>
        </div>
      {:else}
        <div class="flex flex-col gap-2">
          {#each filteredSharedLinks as sharedLink (sharedLink.id)}
            <SharedLinkCard {sharedLink} />
          {/each}
        </div>
      {/if}

      {@render children?.()}
    </Container>
  {/if}
</UserPageLayout>
