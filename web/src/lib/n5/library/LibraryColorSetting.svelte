<script lang="ts">
  import EmptyPlaceholder from '#lib/components/shared-components/EmptyPlaceholder.svelte';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { toastManager } from '@immich/ui';
  import { mdiPaletteOutline } from '@mdi/js';
  import { onMount } from 'svelte';
  import ColorProfileRows from '../color/ColorProfileRows.svelte';
  import { getLibraryColor, setLibraryColor, type ProfileSetting } from '../color/footage-color.ts';
  import { n5t } from '../i18n.ts';

  // n5: account settings, app settings: color restore of the log videos in your own photo library (D-Log...)
  // page: on its own page (Amber settings), where an empty library says so instead of showing nothing
  let { page = false }: { page?: boolean } = $props();
  let rows = $state<ProfileSetting[] | undefined>();

  onMount(() => {
    void getLibraryColor()
      .then(({ profiles }) => (rows = profiles.filter(({ restorable }) => restorable)))
      .catch(() => (rows = []));
  });

  const update = async (row: ProfileSetting, change: { enabled: boolean; lut: string | null }) => {
    const next = { profile: row.profile, ...change };
    try {
      const { regenerated } = await setLibraryColor(next);
      rows = rows?.map((item) => (item.profile === row.profile ? { ...item, ...next } : item));
      toastManager.success($n5t('n5_color_regenerating', { count: regenerated }));
    } catch (error) {
      handleError(error, $n5t('n5_color_not_saved'));
    }
  };
</script>

<!-- nothing to set while the library has no log videos -->
{#if rows && rows.length > 0}
  <div data-n5-library-color>
    <p class="text-sm font-medium">{$n5t('n5_library_color_setting')}</p>
    <p class="mb-2 text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_color_restore_hint')}</p>
    <ColorProfileRows {rows} onUpdate={update} />
  </div>
{:else if rows && page}
  <div data-n5-library-color-empty>
    <EmptyPlaceholder text={$n5t('n5_color_none')} icon={mdiPaletteOutline} class="mx-auto mt-10" />
  </div>
{/if}
