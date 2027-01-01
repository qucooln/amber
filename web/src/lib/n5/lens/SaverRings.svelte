<script lang="ts">
  import { amberOptions } from '#lib/n5/desk/amber-options.svelte.ts';
  import { amberLocale, n5t } from '#lib/n5/i18n.ts';
  import { placeholder } from '#lib/n5/lens/color.ts';
  import type { RingTile } from '#lib/n5/lens/ring-cache.ts';
  import { motionChoices, photoMotion } from '#lib/n5/lens/saver-photo-motion.ts';
  import {
    albumsByYear,
    arrangeWall,
    hitRing,
    paintRings,
    ringBounds,
    ringLeader,
    ringScene,
    visibleAlbums,
    wallBoxes,
  } from '#lib/n5/lens/saver-rings.ts';
  import { needsSaverPreview, type SaverPhoto } from '#lib/n5/lens/saver-types.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import { onDestroy, untrack } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { prefersReducedMotion } from 'svelte/motion';
  import { devicePixelRatio } from 'svelte/reactivity/window';
  import { fade } from 'svelte/transition';
  import SaverVideo from './SaverVideo.svelte';

  type Props = {
    photos: SaverPhoto[];
    current: string;
    paused: boolean;
    playback: boolean;
    manual: boolean;
    originals: boolean;
    onChoose: (id: string) => void;
    onOpen: (id: string) => void;
    onHover: (value: boolean) => void;
  };
  let { photos, current, paused, playback, manual, originals, onChoose, onOpen, onHover }: Props = $props();

  let width = $state(0);
  let height = $state(0);
  const reduced = $derived(prefersReducedMotion.current || amberOptions.reduced);
  const selected = $derived(photos.find((photo) => photo.id === current) ?? photos[0]);
  const albums = $derived(albumsByYear(photos));
  const bounds = $derived(ringBounds(width, height));
  const visible = $derived(
    albums.length > bounds.capacity ? visibleAlbums(albums, bounds.capacity, selected.year) : albums,
  );
  const phases = new Map<number, number>();
  const scene = $derived(width && height && visible.length > 0 ? ringScene(bounds, visible, phases) : undefined);
  const monthFormat = $derived(new Intl.DateTimeFormat(amberLocale($locale), { month: 'short' }));
  const months = $derived(Array.from({ length: 12 }, (_, month) => monthFormat.format(new Date(2000, month, 1))));
  const label = (photo: SaverPhoto) => [photo.city, photo.country, photo.date, photo.time].filter(Boolean).join(' ');

  let previous: SaverPhoto | undefined;
  let previousList: SaverPhoto[] | undefined;
  let wall = $state.raw<SaverPhoto[]>([]);
  const boxes = $derived(wallBoxes(wall, bounds));
  let seed = $state(0);
  const choices = $derived(motionChoices(wall, seed));
  let sameYear = $state(false);
  let hover = $state<'ring' | number>();
  let leader = $state.raw<ReturnType<typeof ringLeader>>();
  let marker = $state<HTMLImageElement>();
  let glance = $state.raw<SaverPhoto>();
  let detailedGlance = $state.raw<SaverPhoto>();
  let glanceDelay: ReturnType<typeof setTimeout>;
  let fadeDelay: ReturnType<typeof setTimeout>;
  const active = $derived(leader?.photo ?? selected);
  const center = $derived(glance ?? selected);
  const centerVideo = $derived(
    playback && center?.video && (!glance || detailedGlance === center) ? center : undefined,
  );
  const sideVideos = $derived(wall.filter((item) => item.video && item.id !== centerVideo?.id));

  $effect(() => {
    const photo = glance;
    if (!photo) return;
    const timer = setTimeout(() => (detailedGlance = photo), 155);
    return () => {
      clearTimeout(timer);
      detailedGlance = undefined;
    };
  });

  $effect.pre(() => {
    const photo = selected,
      list = photos;
    if (!photo) return;
    const continues = previous?.year === photo.year;
    const before = untrack(() => wall);
    if (!continues || list !== previousList || !before.includes(photo)) seed = Math.random();
    sameYear = continues;
    wall = arrangeWall(list, photo, list === previousList ? previous : undefined, before);
    previous = photo;
    previousList = list;
  });

  $effect(() => {
    const layout = scene,
      photo = selected;
    untrack(() => {
      release();
      clearTimeout(fadeDelay);
      leader = layout && photo ? ringLeader(layout, photo) : undefined;
      fadeDelay = setTimeout(() => (leader = undefined), 4200);
    });
  });

  export function release() {
    if (hover === undefined) return;
    clearTimeout(glanceDelay);
    glance = undefined;
    leader = undefined;
    hover = undefined;
    onHover(false);
  }

  onDestroy(() => {
    clearTimeout(fadeDelay);
    release();
  });

  function preview(photo: SaverPhoto, source?: number, index?: number) {
    if (!scene) return;
    const target = source ?? 'ring';
    if (hover === target && leader?.photo.id === photo.id && (index === undefined || leader.index === index)) return;
    if (hover === undefined) onHover(true);
    hover = target;
    clearTimeout(fadeDelay);
    clearTimeout(glanceDelay);
    leader = ringLeader(scene, photo, source === undefined ? undefined : boxes[source], index);
    if (target === 'ring' && center.id !== photo.id) glanceDelay = setTimeout(() => (glance = photo), 85);
  }

  const ringTiles = new Map<string, RingTile>();
  function followSelection() {
    if (!marker || !leader) return;
    const { x, y } = leader.offset();
    marker.style.translate = `${x}px ${y}px`;
  }
  function drawRings(canvas: HTMLCanvasElement) {
    if (!scene) return;
    const painter = paintRings(
      canvas,
      scene,
      devicePixelRatio.current ?? 1,
      untrack(() => active.year),
      ringTiles,
      followSelection,
    );
    if (!painter) return;
    $effect(() => {
      painter.playback(active.year, hover === undefined ? undefined : leader?.photo.year, paused || reduced);
    });
    return painter.destroy;
  }

  function hit(event: MouseEvent) {
    if (!scene || !(event.currentTarget instanceof HTMLElement)) return;
    const rect = event.currentTarget.getBoundingClientRect();
    return hitRing(scene, event.clientX - rect.left - rect.width / 2, event.clientY - rect.top - rect.height / 2);
  }

  function point(event: PointerEvent) {
    if (event.pointerType === 'touch') return;
    const target = hit(event);
    if (target) preview(target.photo, undefined, target.index);
    else release();
  }

  function choose(photo?: SaverPhoto) {
    if (!photo) return;
    release();
    onChoose(photo.id);
  }

  type Picture = {
    photo: SaverPhoto;
    large: boolean;
    priority?: 'high' | 'auto';
    delay?: number;
    duration: number;
    motion?: ReturnType<typeof photoMotion>;
  };
  function picture(node: HTMLSpanElement, initial: Picture) {
    let pending: HTMLImageElement | undefined;
    let displayed: SaverPhoto | undefined;
    let source: string;
    const cancel = () => {
      pending?.removeAttribute('src');
      pending = undefined;
    };
    function update({ photo, large, priority = 'auto', delay = 0, duration, motion }: Picture) {
      const url = large && photo.preview ? photo.preview : photo.src;
      const place = (image: HTMLImageElement) => {
        image.style.cssText = motion?.style ?? '';
        if (motion) image.dataset.n5SaverMotion = motion.axis;
        else delete image.dataset.n5SaverMotion;
      };
      const first = node.firstElementChild;
      if (photo.id === displayed?.id && first instanceof HTMLImageElement) place(first);
      if (url === source) {
        if (pending) place(pending);
        return;
      }
      source = url;
      cancel();
      if (displayed && !photos.includes(displayed)) node.replaceChildren();
      const image = new Image();
      image.alt = '';
      image.draggable = false;
      image.decoding = 'async';
      image.fetchPriority = priority;
      image.classList.toggle('portrait', photo.height > photo.width);
      place(image);
      pending = image;
      const failed = () => {
        if (pending !== image) return;
        pending = undefined;
        node.replaceChildren();
      };
      const display = () => {
        if (pending !== image) return;
        pending = undefined;
        const last = node.firstElementChild;
        if (displayed?.id === photo.id && last instanceof HTMLImageElement) {
          last.src = image.src;
          return;
        }
        displayed = photo;
        last?.nextElementSibling?.remove();
        node.prepend(image);
        if (last && !reduced && duration) {
          const outgoing = last.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration,
            delay,
            easing: 'ease-in-out',
            fill: 'both',
          });
          outgoing.onfinish = () => last.remove();
        } else last?.remove();
      };
      image.src = url;
      void image
        .decode()
        .then(display)
        .catch(() => {
          if (pending !== image) return;
          if (url === photo.src) return failed();
          image.src = photo.src;
          void image.decode().then(display).catch(failed);
        });
    }
    update(initial);
    return { update, destroy: cancel };
  }
</script>

<svelte:window onblur={release} />

<div
  class="scene"
  class:paused
  class:reduced
  bind:clientWidth={width}
  bind:clientHeight={height}
  style:--iris={bounds.disk + 'px'}
  data-n5-ring-auto={paused ? undefined : current}
>
  {#if scene && center}
    <div class="wall">
      {#if photos.length === 1}
        <img class="wash" alt="" src={selected.src} />
      {/if}
      {#each boxes as box, i (i)}
        <button
          class="corner"
          class:right={box.right}
          class:hot={hover === i}
          type="button"
          style:left={box.left + 'px'}
          style:top={box.top + 'px'}
          style:width={box.width + 'px'}
          style:height={box.height + 'px'}
          aria-label={label(wall[i])}
          data-id={wall[i].id}
          onclick={() => choose(wall[i])}
          onpointermove={(event) => {
            if (event.pointerType !== 'touch') preview(wall[i], i);
          }}
          onpointerleave={() => {
            if (hover === i) release();
          }}
        >
          <span
            class="photo"
            style:background-image={wall[i].thumbhash ? `url("${placeholder(wall[i].thumbhash)}")` : undefined}
            use:picture={{
              photo: wall[i],
              motion: reduced ? undefined : photoMotion(wall[i], box.width, box.height, choices[i]),
              large:
                wall.length === 1 || needsSaverPreview(wall[i], box.width, box.height, devicePixelRatio.current ?? 1),
              duration: 1100,
              delay: sameYear ? 135 : ((i * 3) % 8) * 72,
            }}
          ></span>
          {#if playback && wall[i].video && wall[i].id !== centerVideo?.id}
            <SaverVideo
              photo={wall[i]}
              {paused}
              primary={!centerVideo && sideVideos[0] === wall[i]}
              original={originals || sideVideos.length + Number(!!centerVideo) <= 2}
            />
          {/if}
          <span class="caption">{wall[i].date.replaceAll('-', '.')}<span>{wall[i].time}</span></span>
        </button>
      {/each}
    </div>
    <div class="vignette"></div>
    <div class="disk">
      <button
        type="button"
        class="rings"
        aria-label={$n5t('n5_lens_rings')}
        onclick={(event) => choose(event.detail === 0 ? active : hit(event)?.photo)}
        onpointermove={point}
        onpointerleave={release}
      >
        <span class="tracks">
          <canvas
            style:inset={scene.disk - scene.outer + 'px'}
            style:width={scene.outer * 2 + 'px'}
            style:height={scene.outer * 2 + 'px'}
            {@attach drawRings}
          ></canvas>
        </span>
        <svg
          viewBox={`0 0 ${scene.disk * 2} ${scene.disk * 2}`}
          aria-hidden="true"
          text-anchor="middle"
          dominant-baseline="central"
        >
          <polygon points={scene.yearGap} fill="var(--paper)" />
          {#each scene.ticks as tick (tick)}
            <line
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke="#cccac6"
              stroke-width=".85"
              opacity={tick.major ? 0.62 : 0.32}
            />
          {/each}
          {#each scene.months as mark, i (mark)}
            <text
              x={mark.x}
              y={mark.y}
              font-size={mark.size}
              class:selected={Number(active.date.slice(5, 7)) === i + 1}
            >
              {months[i]}
            </text>
          {/each}
          {#each scene.rows as row (row)}
            <path class:active={row.year === active.year} d={row.path} stroke-width={scene.pitch < 10 ? 0.7 : 1} />
            <text
              x={scene.disk}
              y={scene.disk + row.radius}
              font-size={scene.yearSize}
              class:selected={row.year === active.year}
            >
              {scene.pitch < 9 ? String(row.year).slice(-2) : row.year}
            </text>
          {/each}
        </svg>
      </button>
      <button
        type="button"
        class="hero"
        style:inset={scene.disk - scene.center + 'px'}
        aria-label={label(center)}
        data-id={center.id}
        data-n5-ring-preview={center.id}
        onclick={() => onOpen(center.id)}
      >
        <span
          class="photo"
          style:background-image={center.thumbhash ? `url("${placeholder(center.thumbhash)}")` : undefined}
          use:picture={{
            photo: center,
            large: !glance || detailedGlance === center,
            priority: 'high',
            duration: glance ? 190 : manual ? 700 : 900,
          }}
        ></span>
        {#key center.id}
          {#if centerVideo}
            <SaverVideo photo={centerVideo} {paused} primary />
          {/if}
          <span class="caption" data-n5-ring-caption style:--duration={glance ? '190ms' : '700ms'}>
            {#if center.city}<b>{center.city}</b>{/if}
            <small>
              {#if center.country}
                <span class="country">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d={daylightIcons['map-pin']} />
                  </svg>{center.country}<i></i>
                </span>
              {/if}
              {center.date.replaceAll('-', '.')}
              {#if center.time}<span class="time">{center.time}</span>{/if}
            </small>
          </span>
        {/key}
      </button>
    </div>
    {#if leader}
      <div class="leader" aria-hidden="true" transition:fade={{ duration: reduced ? 0 : 360 }}>
        <img
          bind:this={marker}
          alt=""
          src={leader.photo.src}
          style:width={leader.size + 'px'}
          style:left={leader.x + 'px'}
          style:top={leader.y + 'px'}
        />
      </div>
    {/if}
  {/if}
</div>

<style>
  .scene,
  .wall,
  .vignette,
  .rings,
  .tracks,
  .photo,
  .photo :global(img),
  .wash,
  .rings svg,
  .leader {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
  .scene {
    --paper: #111315;
    --gold: #ffc572;
    --seam: clamp(4px, 0.68vmin, 9px);
    background: var(--paper);
    color: #faf9f6;
    overflow: hidden;
    isolation: isolate;
    line-height: 1.35;
  }
  button {
    position: absolute;
    overflow: hidden;
    display: block;
    border: none;
    padding: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    touch-action: manipulation;
    cursor: pointer;
  }
  button:focus-visible {
    outline: 2px solid var(--gold);
    outline-offset: -3px;
  }
  .wall,
  .corner,
  .hero {
    overflow: hidden;
    isolation: isolate;
  }
  .corner {
    border-radius: calc(var(--seam) * 1.25);
    background: #0d0e0f;
  }
  .photo {
    background: center/cover;
    pointer-events: none;
  }
  .photo :global(img),
  .wash {
    object-fit: cover;
    pointer-events: none;
  }
  .wash {
    filter: blur(45px) brightness(0.55);
    transform: scale(1.16);
  }
  .corner::after,
  .hero::after {
    content: '';
    position: absolute;
    inset: 0;
    pointer-events: none;
  }
  .corner::after {
    background: rgba(3, 5, 8, 0.22);
    box-shadow: inset 0 0 0 1px #ffffff0c;
    transition: opacity 0.38s;
  }
  .corner.hot::after,
  .corner:has(:global([data-n5-saver-video]))::after {
    opacity: 0;
  }
  .caption {
    position: absolute;
    z-index: 1;
    left: 0;
    right: 0;
    pointer-events: none;
  }
  .corner .caption {
    bottom: 0;
    display: flex;
    align-items: center;
    gap: 0.6em;
    padding: 44px 18px 14px;
    background: linear-gradient(transparent, #000a);
    font-weight: 500;
    font-size: clamp(11px, 1.4vh, 16px);
    letter-spacing: 0.04em;
    opacity: 0;
    transform: translateY(4px);
    transition:
      opacity 0.3s,
      transform 0.3s;
  }
  .corner.right .caption {
    justify-content: flex-end;
  }
  .corner.hot .caption {
    opacity: 1;
    transform: none;
  }
  .corner.hot {
    outline: 1.5px solid var(--gold);
    outline-offset: -2px;
  }
  .vignette {
    pointer-events: none;
    background:
      radial-gradient(
        circle closest-side at center,
        #0e0f10 0,
        var(--paper) var(--iris),
        #080a0c50 calc(var(--iris) + 40px),
        transparent calc(var(--iris) + 130px)
      ),
      linear-gradient(90deg, #04060820, transparent 20% 80%, #04060820);
  }
  .wall:has(:global([data-n5-saver-video])) + .vignette {
    background: none;
  }
  .disk {
    position: absolute;
    top: calc(50% - var(--iris));
    left: calc(50% - var(--iris));
    width: calc(2 * var(--iris));
    height: calc(2 * var(--iris));
    border-radius: 50%;
    background: var(--paper);
    box-shadow:
      0 0 0 1px #ffffff10,
      0 12px 56px #0005;
    touch-action: manipulation;
  }
  .rings {
    overflow: visible;
    border-radius: 50%;
  }
  .tracks,
  svg {
    pointer-events: none;
  }
  canvas {
    position: absolute;
  }
  text {
    fill: #b1b4b6;
    font-weight: 450;
    letter-spacing: 0.015em;
    font-variant-numeric: tabular-nums;
    transition: fill 0.3s;
  }
  text.selected {
    fill: var(--gold);
    font-weight: 650;
  }
  .rings path {
    stroke: #f1b862;
    fill: none;
    opacity: 0;
    transition: opacity 0.25s;
  }
  .rings path.active {
    opacity: 0.92;
  }
  .hero {
    border-radius: 50%;
    background: #101214;
    cursor: zoom-in;
    box-shadow: 0 0 0 1px #ffffff14;
    container-type: inline-size;
  }
  .hero .photo :global(img.portrait) {
    object-position: 50% 40%;
  }
  .corner .photo :global(img[data-n5-saver-motion]) {
    max-width: none;
    max-height: none;
    object-position: var(--pan-position);
    animation: drift var(--pan-duration) ease-in-out var(--pan-delay) infinite var(--pan-direction);
  }
  @keyframes drift {
    from {
      transform: none;
    }
    to {
      transform: var(--pan-target);
    }
  }
  .scene.paused .photo :global(img[data-n5-saver-motion]) {
    animation-play-state: paused;
  }
  .hero::after {
    border-radius: 50%;
    background: linear-gradient(transparent 42%, #06080c08 50%, #06080c6b 75%, #06080cba 98%);
    box-shadow: inset 0 0 40px #080b0c28;
  }
  .hero:has(:global([data-n5-saver-video]))::after {
    background: linear-gradient(transparent 60%, #0009 86%, #0008);
    box-shadow: none;
  }
  .hero .caption {
    bottom: 11.4%;
    text-align: center;
    color: #fff;
    text-shadow: 0 1px 9px #0006;
    animation: appear var(--duration) calc(0.22 * var(--duration)) backwards;
  }
  @keyframes appear {
    from {
      opacity: 0;
      transform: translateY(3px);
    }
  }
  .hero b {
    font-size: clamp(16px, 5.7cqw, 40px);
    letter-spacing: 0.035em;
    font-weight: 600;
    display: block;
    max-width: 80%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    margin: auto;
  }
  .hero small,
  .country {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.58em;
    white-space: nowrap;
  }
  .hero small {
    font-variant-numeric: tabular-nums;
    font-size: clamp(10px, 3.05cqw, 19px);
    font-weight: 450;
    color: #fffef4ef;
    margin-top: 1.3cqw;
    letter-spacing: 0.02em;
  }
  .country svg {
    width: 1em;
    height: 1em;
    stroke: currentColor;
    stroke-width: 2;
    fill: none;
    color: var(--gold);
    margin-right: -0.32em;
  }
  .country i {
    height: 3px;
    width: 3px;
    border-radius: 50%;
    background: #fffa;
  }
  .leader {
    pointer-events: none;
    z-index: 3;
  }
  .leader img {
    position: absolute;
    transform: translate(-50%, -50%);
    border: 1.8px solid var(--gold);
    border-radius: 3.5px;
    aspect-ratio: 1.32;
    object-fit: cover;
    box-shadow: 0 3px 10px #000b;
  }
  .reduced :global(*) {
    animation: none !important;
    transition: none !important;
  }
  @container (width < 240px) {
    .hero .time {
      display: none;
    }
    .hero b {
      font-size: clamp(13px, 7.5cqw, 18px);
    }
    .hero small {
      font-size: clamp(8px, 5.3cqw, 12px);
    }
  }
  @container (width < 164px) {
    .hero .country {
      display: none;
    }
  }
  @media (max-aspect-ratio: 89/100) {
    .corner .caption {
      display: none;
    }
    .scene {
      --seam: 4px;
    }
  }
</style>
