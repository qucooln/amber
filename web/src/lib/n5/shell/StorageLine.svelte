<script lang="ts">
  import { authManager } from '#lib/managers/auth-manager.svelte.ts';
  import { getStorageQuery } from '#lib/queries/server-info.query.ts';
  import { getByteUnitString, getBytesWithUnit } from '#lib/utils/byte-units.ts';
  import { createQuery } from '@tanstack/svelte-query';
  import { locale } from 'svelte-i18n';

  // n5: «1.24 TiB / 7.3 TiB» under the account (the quota when the user has one, else the disk), as StorageSpace does
  const query = createQuery(getStorageQuery);
  const quota = $derived(authManager.user.quotaSizeInBytes !== null);
  const total = $derived((quota ? authManager.user.quotaSizeInBytes : query.data?.diskSizeRaw) || 0);
  const used = $derived((quota ? authManager.user.quotaUsageInBytes : query.data?.diskUseRaw) || 0);

  const usage = $derived(getByteUnitString(used, $locale ?? undefined, 2));
  const capacity = $derived(getByteUnitString(total, $locale ?? undefined, 1));
  // Share the unit only when both values use it, e.g. 1.87/7.3 TiB.
  const compactUsage = $derived.by(() => {
    const [amount, unit] = getBytesWithUnit(used, 2);
    return unit === getBytesWithUnit(total)[1] ? amount.toLocaleString($locale ?? undefined) : usage;
  });

  // bar: a thin usage bar under the numbers (the library's account row)
  let { bar = false }: { bar?: boolean } = $props();
</script>

{#if total > 0}
  <span
    class="block truncate font-mono text-[11px] text-n5-muted tabular-nums @max-[144px]/account:font-sans"
    title="{usage} / {capacity}"
  >
    <span class="@max-[108px]/account:hidden">{usage} / {capacity}</span>
    <span class="hidden @max-[108px]/account:inline">{compactUsage}/{capacity}</span>
  </span>
  {#if bar}
    <span class="mt-1.5 block h-1 w-28 overflow-hidden rounded-full bg-n5-line" data-n5-storage-bar>
      <span class="block h-full rounded-full bg-n5-fg/80" style:width="{Math.min(100, (used / total) * 100)}%"></span>
    </span>
  {/if}
{/if}
