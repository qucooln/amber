<script lang="ts">
  import { Switch } from '@immich/ui';
  import { n5t } from '../i18n.ts';
  import { lutLabel } from './cube.ts';
  import { PROFILE_NAMES, type ProfileSetting } from './footage-color.ts';

  // n5: one row per color mode: how many clips, and whether (and with which LUT) they are restored
  interface Props {
    rows: ProfileSetting[];
    onUpdate: (row: ProfileSetting, change: { enabled: boolean; lut: string | null }) => unknown;
  }

  let { rows, onUpdate }: Props = $props();
</script>

<ul class="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-700 dark:border-gray-700">
  {#each rows as row (row.profile)}
    {const name = $derived(PROFILE_NAMES[row.profile] ?? row.profile)}
    <li class="flex flex-wrap items-center gap-3 px-4 py-3">
      <div class="min-w-40 grow">
        <div class="font-medium">{name}</div>
        <div class="text-sm text-gray-500 dark:text-gray-400">
          {[...row.cameras, $n5t('n5_color_clips', { count: row.count })].join(' · ')}
        </div>
      </div>
      {#if !row.restorable}
        <span class="text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_color_not_needed')}</span>
      {:else if row.luts.length === 0}
        <span class="text-sm text-gray-500 dark:text-gray-400">{$n5t('n5_color_no_lut')}</span>
      {:else}
        <select
          class="rounded-lg border border-gray-300 bg-transparent px-2 py-1 text-sm dark:border-gray-600"
          aria-label={$n5t('n5_color_lut_for', { profile: name })}
          value={row.lut ?? row.luts.at(-1)}
          onchange={(event) => onUpdate(row, { enabled: row.enabled, lut: event.currentTarget.value })}
        >
          {#each row.luts as lut (lut)}
            <option value={lut}>{lutLabel(lut)}</option>
          {/each}
        </select>
        <Switch
          checked={row.enabled}
          aria-label={$n5t('n5_color_restore_profile', { profile: name })}
          onCheckedChange={(enabled: boolean) => onUpdate(row, { enabled, lut: row.lut ?? row.luts.at(-1) ?? null })}
        />
      {/if}
    </li>
  {/each}
</ul>
