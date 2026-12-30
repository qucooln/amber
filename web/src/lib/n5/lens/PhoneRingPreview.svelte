<script lang="ts">
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize, getAssetInfo, type AssetResponseDto } from '@immich/sdk';
  import { onMount } from 'svelte';
  import { n5t } from '../i18n.ts';
  import { placeholder } from './color.ts';
  import { ringAt, ringPoint, type RingLayout, type RingPhoto } from './ring-layout.ts';
  import { tauOf } from './year-layout.ts';

  type Sample = Pick<RingPhoto, 'id' | 'thumbhash' | 'ring' | 'tau'>;
  type Props = {
    canvas: HTMLCanvasElement;
    layout: RingLayout;
    photos: RingPhoto[];
    open: (id: string) => void;
    insetBottom: number;
  };

  let { canvas, layout, photos, open, insetBottom }: Props = $props();
  const HOLD = 350;
  const STAY = 4000;
  let selected = $state.raw<Sample>();
  let info = $state.raw<AssetResponseDto>();
  let sharp = $state('');
  let holding = $state(false);
  let press: ReturnType<typeof setTimeout> | undefined;
  let hide: ReturnType<typeof setTimeout> | undefined;
  let finger: { id: number; x: number; y: number; band: RingPhoto[] } | undefined;
  let blockClick = false;

  // The ring canvas contains thousands of small images. Only the marker and
  // the center change as the finger moves. Reuse its exact set of samples.
  const center = $derived(layout.C);
  const size = $derived(Math.min(196, Math.max(44, 2 * layout.R[0] - layout.spacing - 8)));
  const point = $derived(selected && ringPoint(layout, selected.ring, selected.tau));
  const radius = $derived(selected && layout.R[selected.ring]);
  const date = $derived(info?.localDateTime.slice(0, 10).replaceAll('-', '.'));
  const place = $derived(info?.exifInfo?.city || info?.exifInfo?.state || info?.exifInfo?.country);
  const image = $derived(sharp || placeholder(selected?.thumbhash));

  const dismiss = () => {
    clearTimeout(press);
    clearTimeout(hide);
    finger = undefined;
    holding = false;
    selected = undefined;
    info = undefined;
    sharp = '';
  };

  const linger = () => {
    clearTimeout(hide);
    hide = setTimeout(dismiss, STAY);
  };

  // Keep the preview as the opening/closing animation's anchor under the viewer.
  $effect(() => {
    if (selected) {
      if (assetViewerManager.isViewing || holding) {
        clearTimeout(hide);
      } else {
        linger();
      }
    }
  });

  // During a scrub the thumbhash is enough. Only fetch details and a thumbnail
  // for a sample the user pauses on. Never show the previous photo's location.
  $effect(() => {
    const sample = selected;
    if (!sample) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      sharp = getAssetMediaUrl({ id: sample.id, size: AssetMediaSize.Thumbnail, cacheKey: sample.thumbhash });
      if (sample.id !== info?.id) {
        void getAssetInfo({ id: sample.id }, { signal: controller.signal })
          .then((asset) => {
            if (!controller.signal.aborted && selected === sample) {
              info = asset;
            }
          })
          .catch(() => {});
      }
    }, 72);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  // A picture opened from the library might not be one of the ring's samples.
  // Its capture date still places it exactly on this year's arc.
  export const locate = (asset: AssetResponseDto) => {
    const ring = layout.years.indexOf(Number(asset.localDateTime.slice(0, 4)));
    if (ring === -1) {
      return;
    }
    dismiss();
    info = asset;
    selected = { ring, id: asset.id, thumbhash: asset.thumbhash ?? null, tau: tauOf(asset.localDateTime) };
  };

  const scrub = (x: number, y: number) => {
    if (!finger || !holding || Math.hypot(x - center.x, y - center.y) < 20) {
      return;
    }
    const angle = Math.atan2(x - center.x, center.y - y);
    const tau = 0.5 + angle / (2 * layout.span);
    // Keep the year locked as the finger drifts across adjacent rings.
    let sample = finger.band[0];
    for (const candidate of finger.band) {
      if (Math.abs(candidate.tau - tau) < Math.abs(sample.tau - tau)) {
        sample = candidate;
      }
    }
    if (sample !== selected) {
      sharp = '';
      info = undefined;
      selected = sample;
    }
  };

  const start = (event: PointerEvent) => {
    if (event.pointerType !== 'touch') {
      return;
    }
    if (!event.isPrimary) {
      // Leave both fingers with LensZoom, even after a hold has begun.
      blockClick = true;
      dismiss();
      return;
    }
    if (event.target !== canvas) {
      return;
    }
    dismiss();
    blockClick = false;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const ring = ringAt(layout, x, y);
    if (ring === undefined) {
      return;
    }
    const band = photos.filter((photo) => photo.ring === ring);
    if (band.length === 0) {
      return;
    }
    finger = { id: event.pointerId, x, y, band };
    press = setTimeout(() => {
      holding = true;
      blockClick = true;
      scrub(x, y);
    }, HOLD);
  };
  const move = (event: PointerEvent) => {
    if (finger?.id !== event.pointerId) {
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    if (holding) {
      scrub(x, y);
    } else if (Math.hypot(x - finger.x, y - finger.y) > 10) {
      blockClick = true;
      dismiss();
    }
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId === finger?.id) {
      clearTimeout(press);
      finger = undefined;
      holding = false;
    }
  };
  const suppress = (event: MouseEvent) => {
    if (blockClick) {
      event.preventDefault();
      event.stopImmediatePropagation();
      blockClick = false;
    }
  };
  const noMenu = (event: MouseEvent) => event.preventDefault();

  onMount(() => {
    // Touch pointer capture is implicit. Observe a second finger even if it
    // lands outside the canvas. Never consume the wrapper's native touch events.
    const surface = canvas;
    const controller = new AbortController();
    const signal = controller.signal;
    document.addEventListener('pointerdown', start, { signal, capture: true });
    surface.addEventListener('pointermove', move, { signal });
    surface.addEventListener('pointerup', release, { signal });
    surface.addEventListener('pointercancel', dismiss, { signal });
    surface.addEventListener('contextmenu', noMenu, { signal });
    surface.addEventListener('click', suppress, { signal, capture: true });
    document.addEventListener('visibilitychange', dismiss, { signal });
    return () => {
      controller.abort();
      dismiss();
    };
  });
</script>

{#if selected && point && radius}
  <svg class="highlight" width="100%" height="100%" aria-hidden="true">
    {#each [-1, 1] as edge (edge)}
      {const r = $derived(radius + (edge * layout.thickness) / 2)}
      <circle
        cx={center.x}
        cy={center.y}
        {r}
        stroke="var(--n5-accent)"
        fill="none"
        stroke-dasharray="{2 * layout.span * r} {2 * Math.PI * r}"
        transform="rotate({-90 - (layout.span * 180) / Math.PI} {center.x} {center.y})"
      />
    {/each}
    <circle cx={point.x} cy={point.y} r="8" fill="var(--n5-accent)" fill-opacity=".32" />
    <circle cx={point.x} cy={point.y} r="4.5" fill="var(--n5-accent)" stroke="var(--n5-bg)" stroke-width="1.5" />
  </svg>
  <button
    type="button"
    class="center"
    data-thumbnail-focus-container
    data-asset={selected.id}
    data-n5-ring-preview={selected.id}
    data-n5-ring-year-focus={layout.years[selected.ring]}
    aria-label={[$n5t('n5_phone_ring_open'), date, place].filter(Boolean).join(' · ')}
    style:width={size + 'px'}
    style:left={center.x + 'px'}
    style:top={center.y + 'px'}
    style:font-size={Math.max(10, Math.min(14, size * 0.096)) + 'px'}
    onclick={() => selected && open(selected.id)}
  >
    {#if image}
      {#key selected.id}<img src={image} draggable="false" alt="" />{/key}
    {/if}
    <span>
      <b>{date ?? layout.years[selected.ring]}</b>
      {#if place}<small>{place}</small>{/if}
    </span>
  </button>
{/if}

{#if canvas.clientHeight - insetBottom - center.y - layout.R.at(-1)! > 64}
  <span class="hint" style:top={center.y + layout.R.at(-1)! + 42 + 'px'}>
    {$n5t(selected ? 'n5_phone_ring_open' : 'n5_phone_ring_hold')}
  </span>
{/if}

<style>
  .highlight,
  .hint {
    position: absolute;
    inset-inline: 0;
    pointer-events: none;
  }
  .hint {
    text-align: center;
    font-size: 12px;
    color: var(--n5-muted);
  }
  .center {
    position: absolute;
    translate: -50% -50%;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 50%;
    background: var(--n5-surface-2);
    color: white;
    font-variant-numeric: tabular-nums;
    touch-action: manipulation;
    -webkit-touch-callout: none;
  }
  .center img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .center span {
    position: absolute;
    inset: 0;
    padding-bottom: 11%;
    display: flex;
    flex-direction: column;
    justify-content: end;
    align-items: center;
    line-height: 1.25;
    background: linear-gradient(transparent 34%, rgb(0 0 0 / 0.76));
    text-shadow: 0 1px 3px rgb(0 0 0 / 0.6);
  }
  .center b {
    font-weight: 600;
  }
  .center small {
    font-size: inherit;
    max-width: 72%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (prefers-reduced-motion: no-preference) {
    .center {
      animation: appear 175ms ease-out;
    }
    @keyframes appear {
      from {
        scale: 0.88;
        opacity: 0;
      }
    }
  }
</style>
