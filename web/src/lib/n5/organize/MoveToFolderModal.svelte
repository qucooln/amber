<script lang="ts">
  import { FormModal } from '@immich/ui';
  import { mdiFolderMoveOutline } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import FolderTree from './FolderTree.svelte';
  import type { FolderTree as Tree } from './organize-tree.ts';

  interface Props {
    tree: Tree;
    // the folder the clips are in: the tree opens there, and stays as it is while you choose
    from?: string;
    // folders that cannot be chosen (a folder being moved and what is inside it)
    disabled?: (path: string) => boolean;
    onClose: (target?: string) => void;
  }

  let { tree, from = '', disabled, onClose }: Props = $props();

  let selected = $state<string>();
</script>

<FormModal
  title={$n5t('n5_move_to_folder_title')}
  icon={mdiFolderMoveOutline}
  size="small"
  submitText={$n5t('n5_move_here')}
  disabled={!selected}
  onClose={() => onClose()}
  onSubmit={() => {
    if (selected) {
      onClose(selected);
    }
  }}
>
  <div class="max-h-[50vh] overflow-y-auto">
    <FolderTree {tree} current={selected} openTo={from} {disabled} onSelect={(path) => (selected = path)} />
  </div>
</FormModal>
