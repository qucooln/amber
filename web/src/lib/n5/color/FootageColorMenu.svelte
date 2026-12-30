<script lang="ts">
  import ButtonContextMenu from '#lib/components/shared-components/context-menu/ButtonContextMenu.svelte';
  import MenuOption from '#lib/components/shared-components/context-menu/MenuOption.svelte';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { toastManager } from '@immich/ui';
  import { mdiPaletteOutline } from '@mdi/js';
  import { n5t } from '../i18n.ts';
  import { lutLabel } from './cube.ts';
  import { getSpaceColor, setAssetsColor } from './footage-color.ts';

  // n5: color restore for the selected clips
  interface Props {
    spaceId: string;
    assetIds: () => string[];
    onDone?: () => void;
  }

  let { spaceId, assetIds, onDone }: Props = $props();

  let luts = $state<string[]>([]);

  $effect(() => {
    void getSpaceColor(spaceId)
      .then(
        ({ profiles }) => (luts = [...new Set(profiles.filter((row) => row.restorable).flatMap((row) => row.luts))]),
      )
      .catch(() => (luts = []));
  });

  const apply = async (restore: boolean | null, lut: string | null) => {
    try {
      const { updated } = await setAssetsColor({ assetIds: assetIds(), restore, lut });
      toastManager.success($n5t('n5_color_updated', { count: updated }));
      onDone?.();
    } catch (error) {
      handleError(error, $n5t('n5_color_not_saved'));
    }
  };
</script>

<ButtonContextMenu icon={mdiPaletteOutline} title={$n5t('n5_color_restore')}>
  <MenuOption text={$n5t('n5_color_menu_restore')} onClick={() => apply(true, null)} />
  <MenuOption text={$n5t('n5_color_menu_original')} onClick={() => apply(false, null)} />
  <MenuOption text={$n5t('n5_color_menu_follow')} onClick={() => apply(null, null)} />
  {#each luts as lut (lut)}
    <MenuOption text={$n5t('n5_color_menu_use', { lut: lutLabel(lut) })} onClick={() => apply(true, lut)} />
  {/each}
</ButtonContextMenu>
