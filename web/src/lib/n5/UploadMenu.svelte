<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { IconButton } from '@immich/ui';
  import { mdiChevronDown, mdiFileUploadOutline, mdiSd, mdiTrayArrowUp } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import { goto } from '$app/navigation';
  import { n5t } from './i18n.ts';

  // n5: the upload button of the top bar is where everything comes in: upstream's upload of files, and importing a
  // memory card (the sidebar stays as upstream has it)
  interface Props {
    onUploadClick: () => void;
  }

  let { onUploadClick }: Props = $props();

  let open = $state(false);

  const choose = (action: () => unknown) => {
    open = false;
    void action();
  };
</script>

<div class="relative" {@attach clickOutside({ onOutclick: () => (open = false), onEscape: () => (open = false) })}>
  <!-- the page's one primary action: white on the dark canvas, dark on the light one -->
  <button
    type="button"
    onclick={() => (open = !open)}
    class="hidden h-[34px] items-center gap-1.5 rounded-(--n5-radius) bg-n5-fg px-3 text-[13px] font-semibold text-n5-bg hover:opacity-90 lg:flex"
    aria-haspopup="menu"
    aria-expanded={open}
  >
    <DeskIcon icon={mdiTrayArrowUp} size="1.15em" />
    {$n5t('n5_col_import_go')}
    <DeskIcon icon={mdiChevronDown} size="1.05em" />
  </button>
  <IconButton
    color="secondary"
    shape="round"
    variant="ghost"
    size="medium"
    onclick={() => (open = !open)}
    title={$t('upload')}
    aria-label={$t('upload')}
    aria-haspopup="menu"
    aria-expanded={open}
    icon={mdiTrayArrowUp}
    class="lg:hidden"
  />
  {#if open}
    <div
      role="menu"
      class="absolute inset-e-0 top-full z-50 mt-1 w-56 overflow-hidden rounded-xl border border-gray-200 bg-light py-1 shadow-xl dark:border-gray-700"
      data-n5-upload-menu
    >
      <button
        type="button"
        role="menuitem"
        class="flex w-full items-center gap-3 px-4 py-2.5 text-start text-sm hover:bg-subtle"
        onclick={() => choose(onUploadClick)}
      >
        <DeskIcon name="upload" icon={mdiFileUploadOutline} size="1.25em" class="text-n5-muted" />
        {$n5t('n5_upload_files')}
      </button>
      <button
        type="button"
        role="menuitem"
        class="flex w-full items-center gap-3 px-4 py-2.5 text-start text-sm hover:bg-subtle"
        onclick={() => choose(() => goto('/import'))}
      >
        <DeskIcon icon={mdiSd} size="1.25em" class="text-n5-muted" />
        {$n5t('n5_import_card')}
      </button>
    </div>
  {/if}
</div>
