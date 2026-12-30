import { handleError } from '#lib/utils/handle-error.ts';
import { modalManager } from '@immich/ui';
import { mdiImageMultipleOutline } from '@mdi/js';
import { get } from 'svelte/store';
import { goto } from '$app/navigation';
import FolderNameModal from '../FolderNameModal.svelte';
import { n5t } from '../i18n.ts';
import { createCollection } from './collections.svelte';

// n5: ask for a name, make the collection and open it
export const newCollection = async () => {
  const $n5t = get(n5t);
  const name = await modalManager.show(FolderNameModal, {
    title: $n5t('n5_new_collection'),
    label: $n5t('n5_collection_name'),
    submitText: $n5t('n5_create'),
    icon: mdiImageMultipleOutline,
  });
  if (!name) {
    return;
  }
  try {
    const { id } = await createCollection(name);
    await goto(`/footage/collections/${id}`);
  } catch (error) {
    handleError(error, $n5t('n5_collection_not_saved'));
  }
};
