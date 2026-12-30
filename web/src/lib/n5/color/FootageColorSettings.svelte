<script lang="ts">
  import { handleError } from '#lib/utils/handle-error.ts';
  import { toastManager } from '@immich/ui';
  import type { FootageSpace } from '../footage-spaces.svelte';
  import { n5t } from '../i18n.ts';
  import ColorProfileRows from './ColorProfileRows.svelte';
  import { getSpaceColor, setSpaceColor, type ProfileSetting } from './footage-color.ts';

  // n5: per space and color mode: restore or not, and with which LUT
  interface Props {
    spaces: FootageSpace[];
  }

  let { spaces }: Props = $props();

  let settings = $state<Record<string, ProfileSetting[]>>({});

  $effect(() => {
    for (const { id } of spaces) {
      void getSpaceColor(id)
        .then(({ profiles }) => (settings[id] = profiles))
        .catch((error) => handleError(error, $n5t('n5_color_not_saved')));
    }
  });

  const update = async (spaceId: string, row: ProfileSetting, change: { enabled: boolean; lut: string | null }) => {
    const next = { profile: row.profile, ...change };
    try {
      const { regenerated } = await setSpaceColor(spaceId, next);
      settings[spaceId] = settings[spaceId].map((item) => (item.profile === row.profile ? { ...item, ...next } : item));
      toastManager.success($n5t('n5_color_regenerating', { count: regenerated }));
    } catch (error) {
      handleError(error, $n5t('n5_color_not_saved'));
    }
  };
</script>

<section class="max-w-2xl">
  <h2 class="text-lg font-medium">{$n5t('n5_color_restore')}</h2>
  <p class="mt-1 mb-4 text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_color_restore_hint')}</p>

  {#each spaces as space (space.id)}
    {#if spaces.length > 1}
      <h3 class="mt-4 mb-2 font-medium">{space.name}</h3>
    {/if}
    <ColorProfileRows rows={settings[space.id] ?? []} onUpdate={(row, change) => update(space.id, row, change)} />
  {/each}
</section>
