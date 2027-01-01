<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';
  import { albumsByYear, hitRing, paintRings, ringBounds, ringScene, visibleAlbums } from '#lib/n5/lens/saver-rings.ts';
  import { ringSample, type SaverPhoto } from '#lib/n5/lens/saver-types.ts';
  import { untrack } from 'svelte';
  import { devicePixelRatio } from 'svelte/reactivity/window';

  let {
    photos,
    onOpen,
    onYear,
  }: { photos: SaverPhoto[]; onOpen: (p: SaverPhoto) => void; onYear: (year: number) => void } = $props();
  let width = $state(0);
  let height = $state(0);
  let hover = $state.raw<SaverPhoto>();
  let selected = $state.raw<SaverPhoto>();
  const focus = $derived(hover ?? selected ?? photos[0]);
  const years = $derived(albumsByYear(ringSample(photos)));
  const bounds = $derived(ringBounds(width * 1.45, height * 1.2));
  const outer = $derived(Math.max(1, Math.floor(Math.min(width, height) / 2) - 4));
  const scene = $derived(
    ringScene(
      { ...bounds, disk: outer + 2, outer },
      visibleAlbums(years, bounds.capacity, selected?.year ?? photos[0].year),
    ),
  );
  function attach(canvas: HTMLCanvasElement) {
    const painter = paintRings(
      canvas,
      scene,
      devicePixelRatio.current ?? 1,
      untrack(() => focus.year),
    );
    if (!painter) return;
    $effect(() => painter.playback(focus.year, undefined, true));
    return painter.destroy;
  }
  function target(event: MouseEvent) {
    if (!(event.currentTarget instanceof HTMLElement)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    return hitRing(scene, event.clientX - rect.left - outer, event.clientY - rect.top - outer)?.photo;
  }
</script>

<div class="layout">
  <div class="stage" bind:clientWidth={width} bind:clientHeight={height}>
    {#if outer > 60}
      <div class="disk" style:width={outer * 2 + 'px'} style:height={outer * 2 + 'px'}>
        <button
          type="button"
          class="tracks"
          aria-label={$n5t('n5_lens_rings')}
          onpointermove={(e) => {
            if (e.pointerType !== 'touch') hover = target(e);
          }}
          onpointerleave={() => (hover = undefined)}
          onclick={(e) => {
            const photo = target(e);
            if (photo) onOpen(photo);
            else onYear(focus.year);
          }}
        >
          <canvas {@attach attach}></canvas>
        </button>
        <button type="button" class="center" style:inset={outer - scene.center + 'px'} onclick={() => onOpen(focus)}>
          <img src={focus.src} alt={focus.date} />
          <span>{focus.city} {focus.date}</span>
        </button>
      </div>
    {/if}
  </div>
  <div class="years">
    {#each years as year (year.year)}
      <button
        type="button"
        aria-pressed={focus.year === year.year}
        onpointerenter={(e) => {
          if (e.pointerType !== 'touch') selected = year.photos[0];
        }}
        onclick={() => onYear(year.year)}
      >
        {year.year}
      </button>
    {/each}
  </div>
</div>

<style>
  .layout {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 240px;
  }
  .stage,
  .years {
    display: flex;
    justify-content: center;
    align-items: center;
  }
  .stage {
    flex: 1;
    min-height: 0;
  }
  .disk {
    position: relative;
  }
  .tracks,
  .center {
    position: absolute;
    inset: 0;
    border-radius: 50%;
    cursor: pointer;
    overflow: hidden;
  }
  canvas,
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .center span {
    position: absolute;
    bottom: 0;
    left: 0;
    width: 100%;
    color: white;
    background: linear-gradient(transparent, #111b);
    padding: 16% 5% 11%;
    font-size: clamp(13px, 1.6vw, 20px);
    font-weight: 600;
    text-shadow: 0 1px 5px #2227;
  }
  .years {
    flex-wrap: wrap;
    gap: 3px;
    margin: 10px auto;
    max-height: 90px;
    overflow: auto;
  }
  .years button {
    font-variant-numeric: tabular-nums;
    padding: 6px 11px;
    border-radius: 8px;
    cursor: pointer;
  }
  .years button[aria-pressed='true'] {
    color: var(--accent);
    background: var(--tint);
  }
</style>
