<script lang="ts">
  import { Route } from '#lib/route.ts';
  import { getMapMarkers } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiMapOutline } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';
  import { gatherPlaces, worldDots, type WorldPlace } from './world-dots.ts';

  // n5: the map as a card, a dotted world with a bubble where the photos
  // were taken (the map markers gathered a few degrees apart); opens the map
  let places = $state<WorldPlace[]>([]);

  onMount(() => {
    void getMapMarkers({})
      .then((markers) => (places = gatherPlaces(markers)))
      .catch(() => {});
  });

  const world = $derived(worldDots(places, 360, 230));
</script>

<a
  href={Route.map()}
  class="relative row-span-2 block min-h-[180px] overflow-hidden rounded-[14px] bg-n5-fg/4.5 text-n5-fg hover:bg-n5-fg/7"
  data-n5-col-map
>
  <svg
    viewBox={world.viewBox}
    width="100%"
    height="100%"
    preserveAspectRatio="xMidYMid slice"
    aria-hidden="true"
    class="absolute inset-0"
  >
    <g fill="currentColor" fill-opacity=".22">
      {#each world.dots as dot, index (index)}
        <circle cx={dot.x.toFixed(1)} cy={dot.y.toFixed(1)} r={world.dotRadius.toFixed(2)} />
      {/each}
    </g>
    {#each world.marks as mark, index (index)}
      <circle
        cx={mark.x.toFixed(2)}
        cy={mark.y.toFixed(2)}
        r={mark.r.toFixed(2)}
        fill="var(--n5-accent)"
        fill-opacity="0.9"
        stroke="var(--n5-bg)"
        stroke-width={world.stroke.toFixed(2)}
      />
    {/each}
  </svg>
  <b class="absolute bottom-2.5 left-3 flex items-center gap-1.5 text-[13px]">
    <Icon icon={mdiMapOutline} size="16" aria-hidden />{$n5t('n5_nav_map')}
  </b>
</a>
