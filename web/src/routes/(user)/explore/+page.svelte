<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import ExploreHome from '#lib/n5/explore/ExploreHome.svelte';
  import { n5t } from '#lib/n5/i18n.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getAllPeopleQuery } from '#lib/queries/person.query.ts';
  import { getExploreDataQuery } from '#lib/queries/search.query.ts';
  import { IconButton } from '@immich/ui';
  import { mdiMagnify } from '@mdi/js';
  import type { PageData } from './$types';

  // n5 (Amber): the explore tab is ExploreHome (upstream: people, places, memories, recently added)
  let { data }: { data: PageData } = $props();
  const queries = {
    explore: createPreloadedQuery(getExploreDataQuery),
    people: createPreloadedQuery(() => getAllPeopleQuery({ withHidden: false })),
  };
</script>

<UserPageLayout title={data.meta.title}>
  {#snippet buttons()}
    <IconButton
      class="md:hidden"
      href="/search"
      icon={mdiMagnify}
      shape="round"
      variant="ghost"
      color="secondary"
      aria-label={$n5t('n5_nav_search')}
    />
  {/snippet}
  <div class="px-2 md:px-5">
    <ExploreHome explore={queries.explore.data} people={queries.people.data} />
  </div>
</UserPageLayout>
