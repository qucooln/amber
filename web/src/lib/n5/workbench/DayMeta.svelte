<script lang="ts">
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';

  // n5: after the date of a day in the timeline: where it was (its most photographed places) and how many there are
  // (on a phone right after them, as the design)
  interface Props {
    assets: { city: string | null }[];
  }

  let { assets }: Props = $props();

  const MAX_PLACES = 2;

  const places = $derived.by(() => {
    // eslint-disable-next-line svelte/prefer-svelte-reactivity -- local tally, not state
    const counts = new Map<string, number>();
    for (const { city } of assets) {
      if (city) {
        counts.set(city, (counts.get(city) ?? 0) + 1);
      }
    }
    // a stable sort keeps the first seen place ahead on a tie
    return [...counts]
      .sort((a, b) => b[1] - a[1])
      .slice(0, MAX_PLACES)
      .map(([city]) => city);
  });
</script>

{#if places.length > 0}
  <span data-n5-day-places class="ms-2 min-w-0 truncate font-normal text-n5-muted">{places.join(' · ')}</span>
{/if}
<!-- on a phone right after the places (as the design: the right edge is the ruler's), on a computer at the end -->
<span
  data-n5-day-count
  class="ms-2 shrink-0 font-mono text-[11.5px] font-normal text-n5-muted tabular-nums before:me-2 before:content-['·'] md:ms-auto md:ps-3 md:before:hidden"
>
  {$n5t('n5_wb_day_items', { count: assets.length.toLocaleString($locale ?? undefined) })}
</span>
