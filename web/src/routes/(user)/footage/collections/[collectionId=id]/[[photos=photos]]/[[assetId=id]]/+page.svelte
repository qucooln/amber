<script lang="ts">
  import UserPageLayout from '#lib/components/layouts/UserPageLayout.svelte';
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import CollectionPicker from '#lib/n5/collection/CollectionPicker.svelte';
  import CollectionView from '#lib/n5/collection/CollectionView.svelte';
  import { addToCollection } from '#lib/n5/collection/collections.svelte.ts';
  import { footageSpaces } from '#lib/n5/footage-spaces.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { AssetVisibility } from '@immich/sdk';
  import { toastManager } from '@immich/ui';
  import { afterNavigate, invalidate } from '$app/navigation';
  import type { PageData } from './$types';

  interface Props {
    data: PageData;
  }

  let { data }: Props = $props();

  let picking = $state<'footage' | 'library'>();

  // footage is the timeline of a space's internal user; the photo library is your own timeline
  const options = $derived.by(() => {
    const space = footageSpaces.spaces?.[0];
    return picking === 'footage' && space
      ? { userId: space.ownerUserId, visibility: AssetVisibility.Timeline, withStacked: true }
      : { visibility: AssetVisibility.Timeline, withStacked: true };
  });

  const reload = () => invalidate('n5:collection');

  const add = async (assetIds: string[]) => {
    try {
      const { added } = await addToCollection(data.collection.id, assetIds);
      toastManager.success($n5t('n5_added_to', { count: added, name: data.collection.name }));
      picking = undefined;
      await reload();
    } catch (error) {
      handleError(error, $n5t('n5_collection_not_saved'));
    }
  };

  afterNavigate(({ shallow, type }) => {
    if (shallow && type === 'goto') {
      return;
    }
    assetMultiSelectManager.clear();
    picking = undefined;
  });
</script>

{#if picking}
  <CollectionPicker name={data.collection.name} {options} onAdd={add} onClose={() => (picking = undefined)} />
{:else}
  <!-- no layout title: the collection view has its own heading with the counts and buttons -->
  <UserPageLayout hideNavbar={assetMultiSelectManager.selectionActive}>
    <CollectionView collection={data.collection} onReload={reload} onPick={(source) => (picking = source)} />
  </UserPageLayout>
{/if}
