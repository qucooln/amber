<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import CollectionList from '#lib/n5/collection/CollectionList.svelte';
  import { newCollection } from '#lib/n5/collection/collection-actions.ts';
  import { collections } from '#lib/n5/collection/collections.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { Button } from '@immich/ui';
  import { mdiPlus } from '@mdi/js';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();
</script>

<UserPageLayout title={data.meta.title}>
  {#snippet buttons()}
    <Button size="small" variant="ghost" color="secondary" leadingIcon={mdiPlus} onclick={newCollection}>
      {$n5t('n5_new_collection')}
    </Button>
  {/snippet}
  <CollectionList list={collections.list ?? data.list} />
</UserPageLayout>
