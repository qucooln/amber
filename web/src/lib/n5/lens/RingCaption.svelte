<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { getCameraName } from '#lib/utils/camera-utils.ts';
  import { AssetMediaSize, type AssetResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiMapMarkerOutline } from '@mdi/js';
  import { amberOptions } from '../desk/amber-options.svelte.ts';
  import type { RingLayout } from './ring-layout.ts';

  interface Props {
    layout: RingLayout;
    id: string;
    hash: string | null;
    x: number;
    y: number;
    asset?: AssetResponseDto;
    reduce: boolean;
    duration?: number;
  }
  let { layout, id, hash, x, y, asset, reduce, duration }: Props = $props();
  const src = $derived(getAssetMediaUrl({ id, size: AssetMediaSize.Thumbnail, cacheKey: hash }));
  const exif = $derived(asset?.exifInfo);
  const place = $derived(exif?.city || exif?.state || exif?.country);
  const camera = $derived(exif?.model || exif?.make ? getCameraName(exif.make, exif.model) : asset?.originalFileName);
  const date = $derived(asset?.localDateTime.slice(0, 10).replaceAll('-', '.'));
  const clock = $derived(asset?.localDateTime.slice(11, 16));
  const radius = $derived(layout.R[0] - layout.spacing / 2);
  const width = $derived(Math.min(235, radius * 1.39));
  const size = $derived(Math.min(36, Math.max(19, layout.photo * 2.35)));
  const c = $derived(layout.C);
  const line = $derived.by(() => {
    const dx = x - c.x,
      dy = y - c.y;
    const side = dx < 0 ? -1 : 1,
      pole = dy < 0 ? -1 : 1;
    const out = layout.R.at(-1)! + layout.spacing / 2;
    const tip = Math.min(c.x - 15, out + 252);
    const maxY = c.y - (pole < 0 ? 31 : 82);
    const minRadius = out + 34;
    const free = tip - Math.sqrt(Math.max(0, minRadius ** 2 - Math.max(0, maxY - 22) ** 2));
    const length = Math.min(139, Math.floor(free));
    if (length < 66 || maxY < 25) return;
    const knee = tip - length;
    const minY = knee < minRadius ? Math.sqrt(minRadius ** 2 - knee ** 2) + 22 : 0;
    const ey =
      c.y +
      pole *
        Math.min(maxY, Math.max(minY, (out + 32) * (0.2 + (0.73 * Math.abs(dy)) / Math.max(1, Math.hypot(dx, dy)))));
    const kx = c.x + side * knee,
      ex = c.x + side * tip;
    const f = Math.min(
      0.86,
      (size * 0.64 + 2) / Math.max(0.01, Math.abs(kx - x)),
      (size * 0.5 + 2) / Math.max(0.01, Math.abs(ey - y)),
    );
    const ox = x + (kx - x) * f,
      oy = y + (ey - y) * f;
    return { side, ex, ey, kx, ox, oy, length, path: 'M' + ox + ' ' + oy + 'L' + kx + ' ' + ey + 'H' + ex };
  });
</script>

<div
  class="focus"
  class:reduce
  class:playing={!!duration}
  style:--duration={duration ? duration + 'ms' : undefined}
  aria-live={duration ? 'off' : 'polite'}
  data-n5-ring-preview={id}
>
  <div
    class="center"
    style:left={c.x + 'px'}
    style:top={c.y + 'px'}
    style:width={width + 'px'}
    style:height={Math.min(radius * 1.51, 218) + 'px'}
  >
    {#key id}<img {src} alt="" />{/key}
    {#if radius >= 80}<b>{date ?? ''}</b>{/if}
    {#if radius >= 105}<span>{place || camera || ''}</span>{/if}
  </div>
  <div
    class="raised"
    style:left={x + 'px'}
    style:top={y + 'px'}
    style:height={size + 'px'}
    style:width={size * 1.28 + 'px'}
  >
    {#key id}<img {src} alt="" />{/key}
  </div>
  {#if line && asset && amberOptions.labels}
    {#key line.side}
      <svg class="leader" width="100%" height="100%" aria-hidden="true">
        <path class="edge" d={line.path} pathLength="1" />
        <path d={line.path} pathLength="1" />
        <circle cx={line.ox} cy={line.oy} r="3.2" stroke="var(--n5-bg)" stroke-width="1.5" />
        <circle cx={line.ex} cy={line.ey} r="2" />
      </svg>
      <div
        class="caption"
        data-n5-ring-caption
        class:left={line.side < 0}
        style:left={Math.min(line.ex, line.kx) + 'px'}
        style:top={line.ey + 'px'}
        style:width={line.length + 'px'}
      >
        <div>
          {#if place}<Icon
              icon={mdiMapMarkerOutline}
              size="14"
              class="shrink-0 text-n5-accent-text"
              aria-hidden
            />{/if}<b>{place || date}</b>
        </div>
        <span>{place ? (line.length < 105 ? date?.slice(5) : date) : clock}{'\u{2002}'}{place ? clock : camera}</span>
      </div>
    {/key}
  {/if}
</div>

<style>
  .focus,
  .leader {
    position: absolute;
    inset: 0;
    pointer-events: none;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
    color: var(--n5-fg);
  }
  .center,
  .raised {
    position: absolute;
    translate: -50% -50%;
  }
  .center {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    text-align: center;
    font-size: 12px;
    color: var(--n5-muted);
  }
  .center img {
    width: 100%;
    height: 72%;
    object-fit: cover;
    border-radius: 9px;
    box-shadow: 0 1px 5px #0002;
  }
  .center b {
    font-size: clamp(12px, 1.1vw, 17px);
    color: var(--n5-fg);
  }
  .raised img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    border: 1px solid var(--n5-bg);
    outline: 1.5px solid var(--n5-accent);
    box-shadow: 0 2px 8px #0005;
    animation: lift 0.16s ease-out;
  }
  .leader path {
    fill: none;
    stroke: var(--n5-accent);
    stroke-width: 1.25;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1 1;
    animation: trace 0.32s cubic-bezier(0.15, 0.68, 0.26, 1);
  }
  .leader path.edge {
    stroke: var(--n5-bg);
    stroke-width: 3.5;
    opacity: 0.9;
  }
  .leader circle {
    fill: var(--n5-accent);
  }
  .caption {
    position: absolute;
    transform: translateY(-50%);
    display: grid;
    gap: 10px;
    justify-items: end;
    animation: appear 0.22s 0.09s ease-out both;
  }
  .caption.left {
    justify-items: start;
  }
  .caption > div {
    display: flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-width: 0;
    font-size: 14px;
    line-height: 18px;
  }
  .caption > span {
    font-size: 11px;
    line-height: 16px;
    color: var(--n5-muted);
  }
  .focus span,
  .caption b {
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .playing:not(.reduce) {
    animation: preview var(--duration) ease-in-out both;
  }
  .playing .leader path {
    animation-duration: 0.75s;
  }
  @keyframes preview {
    0%,
    100% {
      opacity: 0;
    }
    9%,
    89% {
      opacity: 1;
    }
  }
  .focus.reduce * {
    animation: none;
  }
  @keyframes appear {
    from {
      opacity: 0;
      translate: -5px 0;
    }
  }
  @keyframes lift {
    from {
      scale: 0.74;
    }
  }
  @keyframes trace {
    from {
      stroke-dashoffset: 1;
    }
    to {
      stroke-dashoffset: 0;
    }
  }
</style>
