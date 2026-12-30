<script lang="ts">
  import { timeToLoadTheMap } from '#lib/constants.ts';
  import { createPreloadedQuery } from '#lib/queries/client.ts';
  import { getPublicConfigQuery } from '#lib/queries/config-public.query.ts';
  import { Route } from '#lib/route.ts';
  import { delay } from '#lib/utils/asset-utils.ts';
  import { goto } from '$app/navigation';

  // n5: the inspector's little map of where a photo was taken (upstream's map, as its detail panel's, small)
  type Props = { id: string; lat: number; lng: number };
  const { id, lat, lng }: Props = $props();

  const query = createPreloadedQuery(getPublicConfigQuery);
</script>

{#if query.data?.map.enabled}
  <div class="h-28 overflow-hidden rounded-lg bg-n5-fg/5" data-n5-ins-map>
    {#await import('#lib/components/shared-components/map/Map.svelte')}
      {#await delay(timeToLoadTheMap) then}<div class="size-full"></div>{/await}
    {:then { default: Map }}
      <Map
        mapMarkers={[{ lat, lon: lng, id, city: null, state: null, country: null }]}
        center={{ lat, lng }}
        showSettings={false}
        zoom={10}
        simplified
        useLocationPin
        showSimpleControls={false}
        onOpenInMapView={() => goto(Route.map({ lat, lng, zoom: 12.5 }))}
      />
    {/await}
  </div>
{/if}
