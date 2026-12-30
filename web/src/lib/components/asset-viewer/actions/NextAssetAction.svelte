<script lang="ts">
  import { languageManager } from '#lib/managers/language-manager.svelte.ts';
  import PhotoIcon from '#lib/n5/theme/PhotoIcon.svelte';
  import { shortcuts } from '@immich/ui';
  import { mdiChevronLeft, mdiChevronRight } from '@mdi/js';
  import { t } from 'svelte-i18n';
  import NavigationArea from '../NavigationArea.svelte';

  interface Props {
    onNextAsset: () => void;
  }

  let { onNextAsset }: Props = $props();
</script>

<svelte:window {@attach shortcuts([{ shortcut: { key: 'd' }, onShortcut: onNextAsset }])} />

<NavigationArea onClick={onNextAsset} label={$t('view_next_asset')}>
  <PhotoIcon icon={languageManager.rtl ? mdiChevronLeft : mdiChevronRight} size={23} />
</NavigationArea>
