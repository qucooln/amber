<script lang="ts">
  import { handleError } from '#lib/utils/handle-error.ts';
  import { Field, FormModal, Input, toastManager } from '@immich/ui';
  import { mdiImageMultipleOutline } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';
  import {
    addToCollection,
    collections,
    createCollection,
    loadCollections,
    type Collection,
  } from './collections.svelte';

  // n5: put the selected footage or photos in one of your collections, or in a new one
  type Props = {
    assetIds: string[];
    onClose: (result?: { collection: Collection; added: number }) => void;
  };

  const { assetIds, onClose }: Props = $props();

  let selected = $state(collections.list?.[0]?.id ?? '');
  let newName = $state('');

  onMount(async () => {
    if (!collections.list) {
      const list = await loadCollections().catch(() => []);
      selected ||= list[0]?.id ?? '';
    }
  });

  const onSubmit = async () => {
    try {
      const name = newName.trim();
      const collection = name ? await createCollection(name) : collections.list?.find(({ id }) => id === selected);
      if (!collection) {
        return;
      }
      const { added } = await addToCollection(collection.id, assetIds);
      toastManager.success($n5t('n5_added_to', { count: added, name: collection.name }));
      onClose({ collection, added });
    } catch (error) {
      handleError(error, $n5t('n5_collection_not_saved'));
    }
  };
</script>

<FormModal
  title={$n5t('n5_add_to_collection_title')}
  icon={mdiImageMultipleOutline}
  size="small"
  submitText={$n5t('n5_collection_add')}
  onClose={() => onClose()}
  {onSubmit}
>
  {#if collections.list?.length}
    <div role="radiogroup" aria-label={$n5t('n5_collections')} class="mb-4 flex max-h-72 flex-col overflow-y-auto">
      {#each collections.list as collection (collection.id)}
        <label class="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-subtle">
          <input
            type="radio"
            name="n5-collection"
            value={collection.id}
            bind:group={selected}
            disabled={!!newName.trim()}
          />
          <span class="truncate text-sm">{collection.name}</span>
        </label>
      {/each}
    </div>
  {/if}
  <Field label={collections.list?.length ? $n5t('n5_or_new_collection') : $n5t('n5_new_collection')}>
    <Input bind:value={newName} />
  </Field>
</FormModal>
