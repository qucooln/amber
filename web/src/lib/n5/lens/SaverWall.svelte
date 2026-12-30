<script lang="ts">
  import { amberOptions } from '#lib/n5/desk/amber-options.svelte.ts';
  import { placeholder } from '#lib/n5/lens/color.ts';
  import { lerpRect, type Rect } from '#lib/n5/lens/geometry.ts';
  import { motionChoices, photoMotion } from '#lib/n5/lens/saver-photo-motion.ts';
  import { needsSaverPreview, type SaverPhoto } from '#lib/n5/lens/saver-types.ts';
  import { wallLayout, wallSlide, type WallLayout, type WallTile } from '#lib/n5/lens/saver-wall.ts';
  import { untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import { devicePixelRatio } from 'svelte/reactivity/window';
  import SaverVideo from './SaverVideo.svelte';

  let {
    photos,
    current,
    paused,
    playback,
    manual,
    originals,
    onChoose,
    onOpen,
  }: {
    photos: SaverPhoto[];
    current: string;
    paused: boolean;
    playback: boolean;
    manual: boolean;
    originals: boolean;
    onChoose: (id: string) => void;
    onOpen: (id: string) => void;
  } = $props();

  let width = $state(0);
  let height = $state(0);
  let wall = $state.raw<WallLayout>();
  let previous = $state.raw<WallLayout>();
  let moves = $state.raw<WallTile[]>();
  let progress = $state(1);
  let fadeDuration = $state(0);
  const tiles = $derived(moves ?? wall?.visible ?? []);
  const videos = $derived(wall?.visible.filter((item) => item.photo.video) ?? []);
  const leadVideo = $derived(wall?.focus.photo.video ? current : videos[0]?.photo.id);
  const caption = $derived(moves ? previous : wall);
  const solo = $derived(photos.length === 1);
  const reduced = $derived(prefersReducedMotion.current || amberOptions.reduced);

  const seed = Math.random();
  const choices = $derived.by(() => {
    const order = motionChoices(photos, seed);
    return new Map(photos.map((item, index) => [item.id, order[index]]));
  });

  function position(rect: Rect) {
    return `transform:translate3d(${rect.x}px,${rect.y}px,0);width:${rect.w}px;height:${rect.h}px`;
  }

  function visible({ x, y, w, h }: Rect) {
    return x < width && x + w > 0 && y < height && y + h > 0;
  }

  function label(photo: SaverPhoto) {
    return [photo.city, photo.country, photo.date, photo.time].filter(Boolean).join(' · ');
  }

  function needsDetail(photo: SaverPhoto, rect: Rect) {
    return visible(rect) && needsSaverPreview(photo, rect.w, rect.h, devicePixelRatio.current ?? 1);
  }

  function imageStatus(event: Event) {
    if (event.currentTarget instanceof HTMLImageElement) {
      event.currentTarget.style.visibility = event.type === 'error' ? 'hidden' : '';
    }
  }

  $effect.pre(() => {
    const before = untrack(() => wall);
    const next = wallLayout(photos, current, width, height, before);
    wall = next;
    moves = undefined;
    previous = undefined;
    if (
      reduced ||
      !before ||
      !next ||
      before.width !== width ||
      before.height !== height ||
      before.focus.photo.id === current ||
      next.cells.every((cell) => cell.photo.id !== before.focus.photo.id)
    ) {
      return;
    }
    previous = before;
    const slide = wallSlide(before, next);
    if (!slide) {
      const duration = manual ? 500 : 950;
      fadeDuration = duration;
      const timer = setTimeout(() => (previous = undefined), duration);
      return () => clearTimeout(timer);
    }

    moves = slide;
    const duration = manual ? 790 : 1480;
    const start = performance.now();
    progress = 0;
    let frame = requestAnimationFrame(animate);
    function animate(now: number) {
      const t = Math.max(0, (now - start) / duration);
      if (t >= 1) {
        moves = undefined;
        previous = undefined;
        progress = 1;
        return;
      }
      progress = t ** 3 * (10 - 15 * t + 6 * t ** 2);
      frame = requestAnimationFrame(animate);
    }
    return () => {
      cancelAnimationFrame(frame);
    };
  });
</script>

{#snippet picture(tile: WallTile, focus: boolean, live = false, rect: Rect = tile.rect)}
  {const photo = $derived(tile.photo)}
  {const motion = $derived(solo || reduced ? undefined : photoMotion(photo, rect.w, rect.h, choices.get(photo.id)))}
  {const sharp = $derived(focus || needsDetail(photo, tile.rect) || (tile.from && needsDetail(photo, tile.from)))}
  <span
    class="picture"
    data-n5-saver-motion={motion?.axis}
    style={motion?.style}
    style:background-image={photo.thumbhash ? `url("${placeholder(photo.thumbhash)}")` : undefined}
  >
    <img src={photo.src} alt="" draggable="false" decoding="async" onload={imageStatus} onerror={imageStatus} />
    {#if sharp && photo.preview && photo.preview !== photo.src}
      <img
        src={photo.preview}
        fetchpriority={photo.id === current ? 'high' : 'auto'}
        alt=""
        draggable="false"
        decoding="async"
        onload={imageStatus}
        onerror={imageStatus}
      />
    {/if}
    {#if live}
      <SaverVideo
        {photo}
        {paused}
        contain={solo}
        primary={tile.photo.id === leadVideo}
        original={originals || videos.length <= 2}
      />
    {/if}
  </span>
{/snippet}

<div
  class="wall"
  class:paused
  class:solo
  bind:clientWidth={width}
  bind:clientHeight={height}
  style:--radius={wall ? wall.radius + 'px' : undefined}
  style:--solo-image={solo ? `url("${photos[0].src}")` : undefined}
  data-n5-saver-wall
>
  <div class="tiles">
    {#each tiles as tile (tile.copy ? 'copy-' + tile.photo.id : tile.photo.id)}
      {const rect = $derived(tile.from ? lerpRect(tile.from, tile.rect, progress) : tile.rect)}
      <button
        type="button"
        class="tile"
        class:current={!moves && tile.photo.id === current}
        data-id={tile.copy ? undefined : tile.photo.id}
        inert={tile.copy}
        tabindex={!tile.copy && tile.photo.id === current ? 0 : -1}
        aria-current={tile.photo.id === current ? 'true' : undefined}
        aria-label={label(tile.photo)}
        style={position(rect)}
        onclick={() => (tile.photo.id === current ? onOpen(current) : onChoose(tile.photo.id))}
      >
        {@render picture(
          tile,
          tile.photo.id === current || (!!moves && tile.photo.id === previous?.focus.photo.id),
          playback && !tile.copy && !!tile.photo.video && visible(rect),
          rect,
        )}
      </button>
    {/each}
  </div>
  {#if previous && !moves}
    {#key previous}
      <div class="old-wall" inert style:animation-duration={fadeDuration + 'ms'}>
        {#each previous.visible as tile (tile.photo.id)}
          <div class="tile" class:current={tile.photo.id === previous.focus.photo.id} style={position(tile.rect)}>
            {@render picture(tile, tile.photo.id === previous.focus.photo.id)}
          </div>
        {/each}
      </div>
    {/key}
  {/if}
  <div class="shade"></div>
  {#if caption}
    {@render legend(caption.focus.photo, caption.focus.rect, caption.padding)}
  {/if}
</div>

{#snippet legend(photo: SaverPhoto, rect: Rect, padding: number)}
  <div
    class="caption"
    class:faded={!!moves}
    class:compact={rect.y + rect.h > height - 84}
    class:tight={rect.w < 390 || rect.h < 245}
    style={position(rect)}
    style:--pad={padding + 'px'}
  >
    <div class="legend">
      {#if photo.city}<div class="place">{photo.city}</div>{/if}
      <div class="taken">
        {#if photo.country}
          <span class="loc">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 10c0 5-5.54 10.19-7.4 11.8a1 1 0 0 1-1.2 0C9.54 20.19 4 15 4 10a8 8 0 0 1 16 0Z" />
              <circle cx="12" cy="10" r="3" />
            </svg>
            <span>{photo.country}</span>
          </span>
          <span class="dot"></span>
        {/if}
        <time datetime={photo.date}>{photo.date.replaceAll('-', '.')}</time>
        <span class="time">{photo.time}</span>
      </div>
    </div>
  </div>
{/snippet}

<style>
  .wall,
  .tiles,
  .old-wall,
  .shade {
    position: absolute;
    inset: 0;
    isolation: isolate;
    overflow: hidden;
  }
  .wall {
    background: #101111;
    line-height: 1.35;
  }
  .tiles {
    touch-action: manipulation;
  }
  .old-wall {
    animation: fade ease-in-out both;
    pointer-events: none;
  }
  @keyframes fade {
    to {
      opacity: 0;
    }
  }
  .tile {
    display: block;
    position: absolute;
    top: 0;
    left: 0;
    overflow: hidden;
    contain: strict;
    border: 0;
    padding: 0;
    border-radius: var(--radius, 6px);
    background: #090a0a;
    transform-origin: 0 0;
    box-shadow: 0 0 0 0.5px #ffffff0e;
    cursor: pointer;
  }
  .tile:focus-visible {
    outline: 2px solid #f1b862;
    outline-offset: -3px;
  }
  .picture,
  .picture img {
    display: block;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    pointer-events: none;
  }
  .picture {
    background: center / cover no-repeat;
    opacity: 0.79;
    transition: opacity 0.8s ease;
  }
  .current {
    cursor: zoom-in;
  }
  .current .picture,
  .picture:has(:global([data-n5-saver-video])) {
    opacity: 1;
  }
  .picture[data-n5-saver-motion] {
    animation: drift var(--pan-duration) ease-in-out var(--pan-delay) infinite var(--pan-direction);
  }
  .picture[data-n5-saver-motion] img {
    object-position: var(--pan-position);
  }
  @keyframes drift {
    from {
      transform: none;
    }
    to {
      transform: var(--pan-target);
    }
  }
  .paused .picture[data-n5-saver-motion] {
    animation-play-state: paused;
  }
  .tile::after {
    content: '';
    pointer-events: none;
    position: absolute;
    inset: 0;
    opacity: 0;
    transition: opacity 0.75s;
    background: linear-gradient(to top, #030506b5, rgb(3 5 6 / 26%) 19%, transparent 41%);
  }
  .current::after {
    opacity: 1;
  }
  .tile::before {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 1;
    border-radius: inherit;
    border: 1px solid #ffffff09;
    pointer-events: none;
  }
  .shade {
    pointer-events: none;
    background: radial-gradient(ellipse closest-side at center, transparent 62%, #0104091c 106%, #01040962 150%);
  }
  .tiles:has(:global([data-n5-saver-video])) ~ .shade {
    background: none;
  }
  .caption {
    pointer-events: none;
    position: absolute;
    top: 0;
    left: 0;
    display: flex;
    align-items: flex-end;
    padding: var(--pad);
    text-shadow: 0 2px 12px #0008;
    transition:
      opacity 0.6s,
      padding-bottom 0.42s;
  }
  .caption.faded {
    opacity: 0;
    transition-duration: 0.13s;
  }
  .caption.compact {
    padding-bottom: clamp(72px, 11vh, 110px);
  }
  :global(.asleep) .caption.compact {
    padding-bottom: var(--pad);
  }
  .legend {
    text-align: left;
    min-width: 0;
  }
  .place,
  .loc span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .place {
    font-size: clamp(18px, 1.7vw, 32px);
    font-weight: 590;
    letter-spacing: 0.04em;
    color: white;
  }
  .taken {
    display: flex;
    align-items: center;
    gap: 0.58em;
    font-size: clamp(11.5px, 0.92vw, 16px);
    margin-top: 6px;
    letter-spacing: 0.035em;
    color: #ffffffe5;
    font-weight: 450;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .loc {
    display: flex;
    min-width: 0;
    gap: 4px;
    align-items: center;
  }
  .loc svg {
    width: 1.04em;
    height: 1.04em;
    flex: none;
    color: #f1b862;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
  }
  .dot {
    width: 3px;
    height: 3px;
    flex: none;
    background: #ffffff91;
    border-radius: 100%;
  }
  .tight .time {
    display: none;
  }
  .tight .place {
    font-size: 17px;
  }
  .tight .taken {
    font-size: 11px;
  }
  .solo .tile {
    border-radius: 0;
  }
  .solo .tile::before {
    background: var(--solo-image) center / cover;
    inset: -9%;
    filter: blur(36px) brightness(0.4);
    z-index: 0;
  }
  .solo .current .picture {
    background-size: contain;
    animation: none;
  }
  .solo .current img {
    object-fit: contain;
  }
  .solo .current::after {
    background: linear-gradient(transparent 70%, #0506089e);
  }
  @media (hover: hover) {
    .tile:not(.current):hover .picture:not(:has(:global([data-n5-saver-video]))) {
      opacity: 0.99;
      transition: opacity 0.25s;
    }
  }
  @media (max-width: 450px) {
    .tight .place {
      font-size: 16px;
    }
  }
  @media (max-height: 470px) and (orientation: landscape) {
    .caption {
      padding: 11px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .wall .current .picture,
    .old-wall {
      animation: none;
    }
    .wall .tile .picture,
    .tile::after,
    .caption {
      transition: none;
    }
  }
</style>
