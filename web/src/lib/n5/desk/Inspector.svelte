<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import { getAssetBulkActions } from '#lib/services/asset.service.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { downloadArchive } from '#lib/utils/asset-utils.ts';
  import { getByteUnitString } from '#lib/utils/byte-units.ts';
  import { AssetMediaSize, getAssetInfo, type AssetResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiChevronDoubleLeft, mdiChevronDoubleRight, mdiPin, mdiPinOutline } from '@mdi/js';
  import { locale, t } from 'svelte-i18n';
  import { persisted } from 'svelte-persisted-store';
  import { n5t, type N5Message } from '../i18n.ts';
  import type { LensLevel } from '../lens/geometry.ts';
  import { lensOverview } from '../lens/overview.svelte.ts';
  import { createLibrarySet } from '../library/library-set.svelte.ts';
  import { desktopKey } from '../shell/desktop-key.ts';
  import { KIND_LABEL, type AssetKind } from '../viewer/info/asset-info.ts';
  import InspectorPalette from './InspectorPalette.svelte';
  import InspectorPhoto from './InspectorPhoto.svelte';
  import InspectorTypes from './InspectorTypes.svelte';
  import { amberOptions } from './amber-options.svelte.ts';
  import { startCull } from './cull.svelte.ts';
  import { inspectorOpen as openStore } from './inspector-state.ts';
  import { photoTones } from './inspector-stats.ts';
  import {
    currentFilter,
    hasCamera,
    hasWord,
    kindWord,
    toggleCamera,
    toggleWord,
    type Kind,
  } from './lens-filter.svelte.ts';

  // n5: the inspector on the right of the photos page. A photo pointed at (or the
  // one selected): it, large, and what it is (taken with, when, the file); else «this screen» summed up (how many, how
  // big, from when to when, the cameras, places and kinds most of it is: a click on one looks through it, as the lens
  // bar). Its left edge drags it wider (kept on this computer); it folds away to a strip, and back.
  interface Props {
    timelineManager: TimelineManager | undefined;
    level: LensLevel;
    topYear?: { year: number; count: number };
    // filtered: the photos page's set (only its photos are summed up)
    set?: string;
    selected: number;
  }
  let { timelineManager, level, topYear, set, selected }: Props = $props();

  type Summary = {
    count: number;
    bytes: number;
    from: string | null;
    to: string | null;
    cameras: { label: string; key: string; count: number }[];
    places: { label: string; count: number }[];
    types: { type: Kind; count: number }[];
  };

  const MIN = 260;
  const MAX = 480;
  const DEFAULT = 336;
  const widthStore = persisted('n5-inspector-width', DEFAULT, {});
  const clamp = (value: number) => Math.min(MAX, Math.max(MIN, Math.round(value)));

  let aside = $state<HTMLElement>();
  let body = $state<HTMLElement>();
  let resizing = false;
  const resizeKey = (event: KeyboardEvent) => {
    if (['ArrowLeft', 'ArrowRight', 'Home'].includes(event.key)) {
      event.preventDefault();
      widthStore.set(event.key === 'Home' ? DEFAULT : clamp($widthStore + (event.key === 'ArrowLeft' ? 12 : -12)));
    }
  };
  const startResize = (event: PointerEvent) => {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    resizing = true;
  };
  const resize = (event: PointerEvent) => {
    if (resizing && aside) {
      widthStore.set(clamp(aside.getBoundingClientRect().right - event.clientX));
    }
  };
  const stopResize = () => (resizing = false);

  const pad = (value: number) => String(value).padStart(2, '0');
  const lastDay = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

  // the span of days on the screen ('' for everything; undefined: not known yet)
  const span = $derived.by(() => {
    if (level === 'rings') {
      return '';
    }
    if (level === 'year') {
      return topYear ? `from=${topYear.year}-01-01&to=${topYear.year}-12-31` : undefined;
    }
    const shown = (timelineManager?.months ?? []).filter((month) => month.isInViewport);
    if (shown.length === 0) {
      return undefined;
    }
    const newest = shown[0].yearMonth;
    const oldest = shown.at(-1)!.yearMonth;
    return `from=${oldest.year}-${pad(oldest.month)}-01&to=${newest.year}-${pad(newest.month)}-${pad(lastDay(newest.year, newest.month))}`;
  });

  // n5: a batch chosen (⌘ / ⇧): it is summed up instead of the screen (its photos as a set
  // of their own, library-set)
  const batchIds = $derived(selected > 1 ? assetMultiSelectManager.assets.map(({ id }) => id) : []);
  let batchSet = $state<string>();
  $effect(() => {
    const ids = batchIds;
    batchSet = undefined;
    if (ids.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void createLibrarySet({ ids }, controller.signal)
        .then(({ key }) => (batchSet = key))
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  let summary = $state<Summary>();
  $effect(() => {
    const query =
      batchIds.length > 1
        ? batchSet && `set=${batchSet}`
        : span === undefined
          ? undefined
          : [span, set ? `set=${set}` : ''].filter(Boolean).join('&');
    if (query === undefined || !$openStore) {
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/n5/library/summary${query ? `?${query}` : ''}`, { signal: controller.signal })
        .then((response) => (response.ok ? (response.json() as Promise<Summary>) : undefined))
        .then((value) => {
          if (!controller.signal.aborted) {
            summary = value;
          }
        })
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  // Use already loaded previews, including representatives in the two overview levels.
  const tones = $derived.by(() => {
    if (batchIds.length > 1) {
      return photoTones(assetMultiSelectManager.assets);
    }
    if (level === 'rings' || level === 'year') {
      const years = lensOverview.value?.years ?? [];
      return photoTones(
        years.filter((item) => level === 'rings' || item.year === topYear?.year).flatMap(({ reps }) => reps),
      );
    }
    return photoTones(
      (timelineManager?.months ?? [])
        .filter((month) => month.isInViewport)
        .flatMap(({ timelineDays }) =>
          timelineDays.flatMap(({ viewerAssets }) => viewerAssets.map(({ asset }) => asset)),
        ),
    );
  });

  // A ring has already fetched details for its caption. Reuse that response here.
  type Point = { id: string; asset?: AssetResponseDto };
  let pointed = $state.raw<Point>();
  let pinned = $state(false);
  $effect(() => {
    const rings = level === 'rings';
    const hover = amberOptions.hover;
    void set;
    pointed = undefined;
    pinned = false;
    if (!$openStore || selected || (!hover && !rings)) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let away: ReturnType<typeof setTimeout> | undefined;
    let ringLeaving = false;
    const waitToLeave = () => {
      clearTimeout(away);
      away = setTimeout(() => {
        if (!pinned && !aside?.matches(':hover, :focus-within')) {
          pointed = undefined;
        }
      }, 900);
    };
    const focusRing = (event: Event) => {
      const { id, asset } = (event as CustomEvent<Partial<Point>>).detail ?? {};
      clearTimeout(away);
      ringLeaving = !id;
      if (id) {
        pointed = { id, asset };
      } else if (pointed) {
        waitToLeave();
      }
    };
    const over = (event: MouseEvent) => {
      if (pinned || !(event.target instanceof Element)) {
        return;
      }
      clearTimeout(timer);
      if (event.target.closest('[data-n5-inspector]')) {
        clearTimeout(away);
        return;
      }
      if (rings && !ringLeaving) {
        return;
      }
      const cell = event.target.closest<HTMLElement>('#asset-grid [data-asset-id], [data-n5-year-grid] [data-lens-id]');
      const id = cell?.dataset.assetId ?? cell?.dataset.lensId;
      if (!rings && id) {
        clearTimeout(away);
        timer = setTimeout(() => {
          if (!pinned && pointed?.id !== id) {
            pointed = { id };
          }
        }, 180);
      } else if (pointed) {
        waitToLeave();
      }
    };
    const key = (event: KeyboardEvent) => {
      if (
        !pointed ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        (event.target instanceof Element && event.target.closest('input, textarea, select, [contenteditable]')) ||
        !desktopKey(event)
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'l' || (pinned && event.key === 'Escape')) {
        event.preventDefault();
        pinned = !pinned;
        if (!pinned && !aside?.matches(':hover')) {
          pointed = undefined;
        }
      }
    };
    document.addEventListener('mouseover', over);
    if (rings) {
      addEventListener('n5-ring-focus', focusRing);
    } else {
      addEventListener('keyup', key);
    }
    return () => {
      document.removeEventListener('mouseover', over);
      removeEventListener('keyup', key);
      removeEventListener('n5-ring-focus', focusRing);
      clearTimeout(timer);
      clearTimeout(away);
    };
  });

  const shownId = $derived(
    selected === 1 ? assetMultiSelectManager.assets[0]?.id : selected > 1 ? undefined : pointed?.id,
  );
  let photo = $state.raw<AssetResponseDto>();
  let photoKind = $state<AssetKind>();
  $effect(() => {
    const id = shownId;
    if (!id || !$openStore) {
      photo = undefined;
      return;
    }
    if (pointed?.asset?.id === id) {
      photo = pointed.asset;
      return;
    }
    const controller = new AbortController();
    getAssetInfo({ id }, { signal: controller.signal })
      .then((asset) => {
        if (!controller.signal.aborted) {
          photo = asset;
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          photo = undefined;
        }
      });
    return () => controller.abort();
  });
  $effect(() => {
    void photo?.id;
    body?.scrollTo(0, 0);
  });

  const LEVEL: Record<LensLevel, N5Message> = {
    rings: 'n5_lens_rings',
    year: 'n5_lens_year',
    month: 'n5_lens_month',
    all: 'n5_lens_day',
  };

  const filter = $derived(currentFilter());
  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  const day = (iso: string) =>
    new Date(iso).toLocaleDateString($locale ?? undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
</script>

{#snippet bars(rows: { label: string; count: number; on: boolean; onclick: () => void; key: string }[], total: number)}
  {#each rows as row (row.key)}
    <button
      type="button"
      class="row"
      class:on={row.on}
      onclick={row.onclick}
      title={row.label}
      data-n5-ins-row={row.key}
    >
      <span class="name">{row.label}</span>
      <span class="track">
        <i style:width="{Math.max(3, (row.count / Math.max(1, total)) * 100)}%"></i>
      </span>
      <span class="count">{number(row.count)}</span>
    </button>
  {/each}
{/snippet}

{#if $openStore}
  <aside
    bind:this={aside}
    class="n5-ins"
    style:width="{clamp($widthStore)}px"
    aria-label={$n5t('n5_ins_label')}
    data-n5-inspector
  >
    <div
      class="resize"
      role="slider"
      aria-orientation="horizontal"
      aria-label={$n5t('n5_ins_resize')}
      tabindex="0"
      aria-valuemin={MIN}
      aria-valuemax={MAX}
      aria-valuenow={clamp($widthStore)}
      onkeydown={resizeKey}
      onpointerdown={startResize}
      onpointermove={resize}
      onpointerup={stopResize}
      onpointercancel={stopResize}
      ondblclick={() => widthStore.set(DEFAULT)}
    ></div>
    <div class="head">
      <h5>
        {#if photo}
          {$n5t(
            KIND_LABEL[photoKind ?? (photo.type === 'VIDEO' ? 'video' : photo.livePhotoVideoId ? 'live' : 'photo')],
          )}
        {:else if selected > 0}
          {$n5t('n5_wb_selected', { count: number(selected) })}
        {:else}
          {$n5t('n5_ins_screen')}
        {/if}
      </h5>
      {#if photo && level !== 'rings' && !selected && amberOptions.hover}
        <button
          type="button"
          class="fold"
          aria-pressed={pinned}
          aria-label={$n5t('n5_guide_pin')}
          title={pinned ? $n5t('n5_ring_pinned') : $n5t('n5_guide_pin') + ' · L'}
          onclick={() => (pinned = !pinned)}
          data-n5-ins-pin
        >
          <Icon icon={pinned ? mdiPin : mdiPinOutline} size="15" aria-hidden />
        </button>
      {/if}
      <span class="focal">{$n5t('n5_status_focal')} {$n5t(LEVEL[level])}</span>
      <button
        type="button"
        class="fold"
        onclick={() => openStore.set(false)}
        aria-label={$n5t('n5_ins_fold')}
        title={$n5t('n5_ins_fold')}
        data-n5-ins-fold
      >
        <Icon icon={mdiChevronDoubleRight} size="16" aria-hidden />
      </button>
    </div>

    <div class="body" bind:this={body}>
      {#if photo}
        <InspectorPhoto asset={photo} bind:kind={photoKind} />
      {:else}
        {#if batchIds.length > 1}
          {const BulkActions = $derived(getAssetBulkActions($t))}
          <div class="batch" data-n5-ins-batch>
            <div class="thumbs">
              {#each batchIds.slice(0, 8) as id, index (id)}
                <span class="thumb">
                  <img src={getAssetMediaUrl({ id, size: AssetMediaSize.Thumbnail })} alt="" loading="lazy" />
                  {#if index === 7 && batchIds.length > 8}<b>+{number(batchIds.length - 8)}</b>{/if}
                </span>
              {/each}
            </div>
            <div class="acts">
              <button
                type="button"
                onclick={(event) => BulkActions.AddToAlbum.onAction({ event, action: BulkActions.AddToAlbum })}
                data-n5-ins-add-album
              >
                {$n5t('n5_ins_add_album')}
              </button>
              <button type="button" onclick={() => startCull(batchIds)} data-n5-ins-cull>{$n5t('n5_cull')}</button>
              <button
                type="button"
                onclick={() => void downloadArchive('immich', { assetIds: batchIds })}
                data-n5-ins-download
              >
                {$n5t('n5_ins_download')}
              </button>
            </div>
          </div>
        {/if}
        {#if summary && (batchIds.length < 2 || batchSet)}
          <div class="sec first">
            <div class="big" data-n5-ins-count>
              {$n5t('n5_wb_day_items', { count: number(summary.count) })}
              <span>{getByteUnitString(summary.bytes, $locale ?? undefined)}</span>
            </div>
            {#if summary.from && summary.to}
              <div class="range" data-n5-ins-range>{day(summary.from)} – {day(summary.to)}</div>
            {/if}
          </div>
          {#if summary.types.length > 0}
            <InspectorTypes
              types={summary.types}
              active={(kind) => hasWord(filter, kindWord(kind, $locale, filter))}
              onselect={(kind) => toggleWord(kindWord(kind, $locale, filter))}
            />
          {/if}
          <InspectorPalette {tones} />
          {#if summary.cameras.length > 0}
            <div class="sec" data-n5-ins-cameras>
              <h5>{$n5t('n5_ins_cameras')}</h5>
              {@render bars(
                summary.cameras.map((camera) => ({
                  label: camera.label,
                  count: camera.count,
                  key: `camera:${camera.key}`,
                  on: hasCamera(filter, camera.label),
                  onclick: () => toggleCamera(camera.label),
                })),
                summary.count,
              )}
            </div>
          {/if}
          {#if summary.places.length > 0}
            <div class="sec" data-n5-ins-places>
              <h5>{$n5t('n5_ins_places')}</h5>
              {@render bars(
                summary.places.map((place) => ({
                  label: place.label,
                  count: place.count,
                  key: `place:${place.label}`,
                  on: hasWord(filter, place.label),
                  onclick: () => toggleWord(place.label),
                })),
                summary.count,
              )}
            </div>
          {/if}
        {/if}
      {/if}
    </div>
  </aside>
{:else}
  <div class="rail" data-n5-inspector-rail>
    <button
      type="button"
      onclick={() => openStore.set(true)}
      aria-label={$n5t('n5_ins_unfold')}
      title={$n5t('n5_ins_unfold')}
      data-n5-ins-unfold
    >
      <Icon icon={mdiChevronDoubleLeft} size="16" aria-hidden />
    </button>
  </div>
{/if}

<style>
  .n5-ins {
    position: relative;
    display: flex;
    flex: none;
    flex-direction: column;
    height: 100%;
    border-inline-start: 0.5px solid var(--n5-line);
    color: var(--n5-fg);
  }
  .body {
    padding: 0 16px 24px;
    overflow-y: auto;
    scrollbar-width: thin;
    overscroll-behavior: contain;
  }
  .fold[aria-pressed='true'] {
    color: var(--n5-accent-text);
    background: var(--n5-accent-bg);
  }
  .resize {
    position: absolute;
    inset-block: 0;
    left: 0;
    width: 6px;
    cursor: col-resize;
    touch-action: none;
    z-index: 2;
  }
  .resize:hover {
    background: color-mix(in srgb, var(--n5-fg) 12%, transparent);
  }
  .head {
    padding: 12px 16px;
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .head h5 {
    flex: 1;
  }
  .focal {
    font-size: 11px;
    color: var(--n5-faint);
  }
  .fold,
  .rail button {
    display: grid;
    place-items: center;
    width: 24px;
    height: 24px;
    border-radius: 6px;
    color: var(--n5-muted);
  }
  .fold:hover,
  .rail button:hover {
    background: color-mix(in srgb, var(--n5-fg) 8%, transparent);
    color: var(--n5-fg);
  }
  .rail {
    display: flex;
    flex: none;
    justify-content: center;
    width: 32px;
    height: 100%;
    padding-top: 12px;
    border-inline-start: 0.5px solid var(--n5-line);
  }
  .sec {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 0.5px solid var(--n5-line);
  }
  .sec + .sec {
    margin-top: 12px;
  }
  .sec h5 {
    color: var(--n5-fg);
    font-size: 12.5px;
    letter-spacing: normal;
  }
  .sec.first {
    padding-top: 2px;
    border: 0;
  }
  h5 {
    display: flex;
    justify-content: space-between;
    margin: 0;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.06em;
    color: var(--n5-faint);
  }
  .batch {
    padding: 4px 18px 14px;
  }
  .thumbs {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 3px;
    border-radius: 10px;
    overflow: hidden;
  }
  .thumb {
    position: relative;
    aspect-ratio: 1;
    background: var(--n5-surface);
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .thumb b {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    background: rgb(0 0 0 / 0.5);
    color: #fff;
    font-size: 13px;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  .acts button {
    height: 30px;
    padding: 0 11px;
    border-radius: 8px;
    font-size: 12.5px;
    font-weight: 600;
    background: color-mix(in srgb, var(--n5-fg) 7%, transparent);
    color: var(--n5-fg);
  }
  .acts button:hover {
    background: color-mix(in srgb, var(--n5-fg) 11%, transparent);
  }
  .big {
    font-size: 20px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .big span {
    font-size: 12.5px;
    font-weight: 500;
    color: var(--n5-muted);
  }
  .range {
    font-size: 12.5px;
    color: var(--n5-muted);
  }
  .row {
    display: grid;
    grid-template-columns: 1fr 24% minmax(24px, max-content);
    gap: 8px;
    align-items: center;
    width: calc(100% + 8px);
    margin: 0 -4px;
    padding: 1px 4px;
    border-radius: 6px;
    font-size: 12px;
    text-align: left;
  }
  .row:hover {
    background: color-mix(in srgb, var(--n5-fg) 5%, transparent);
  }
  .row.on {
    background: var(--n5-accent-bg);
    color: var(--n5-accent-text);
  }
  .name {
    padding-block: 2px;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .track {
    height: 4px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--n5-fg) 6%, transparent);
  }
  .track i {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--n5-accent);
  }
  .count {
    text-align: right;
    color: var(--n5-muted);
    font-variant-numeric: tabular-nums;
  }
</style>
