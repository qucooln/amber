import { handleError } from '#lib/utils/handle-error.ts';
import { modalManager, toastManager } from '@immich/ui';
import { get } from 'svelte/store';
import { n5t, type N5Message } from '../i18n.ts';
import { deleteItems } from './organize-data.ts';
import { summarize, type OrganizeError } from './organize-tree.ts';

// n5: delete footage after asking; it waits 30 days in the recycle folder (server/src/n5/organize)

const reasonOf = (error: OrganizeError) => get(n5t)(`n5_organize_error_${error.replaceAll('-', '_')}` as N5Message);

// true when anything was deleted
export const deleteFootage = async (
  spaceId: string,
  items: { assetIds?: string[]; folders?: string[] },
  confirm: { title: string; prompt: string },
) => {
  const $n5t = get(n5t);
  const confirmed = await modalManager.showDialog({
    title: confirm.title,
    prompt: confirm.prompt,
    confirmText: $n5t('n5_delete'),
    confirmColor: 'danger',
  });
  if (!confirmed) {
    return false;
  }
  try {
    const { results } = await deleteItems(spaceId, items);
    const { done, failed } = summarize(results);
    if (failed.length === 0) {
      toastManager.success($n5t('n5_deleted', { count: done }));
    } else {
      const reason = `${failed[0].name}：${reasonOf(failed[0].error)}`;
      toastManager.warning(
        done === 0
          ? $n5t('n5_delete_none', { reason })
          : $n5t('n5_delete_partly', { count: done, failed: failed.length, reason }),
      );
    }
    return done > 0;
  } catch (error) {
    handleError(error, $n5t('n5_organize_error_failed'));
    return false;
  }
};
