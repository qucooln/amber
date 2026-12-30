<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { handleError } from '#lib/utils/handle-error.ts';
  import { AssetMediaSize, updateAsset, type AssetResponseDto } from '@immich/sdk';
  import { Icon } from '@immich/ui';
  import { mdiCheck, mdiClose } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { getFootageAssets } from '../footage/footage-data.ts';
  import { n5t } from '../i18n.ts';
  import {
    cull,
    endCull,
    loadCullFlags,
    saveCullFlag,
    shownAssetIds,
    startCull,
    type CullFlag,
  } from './cull.svelte.ts';

  // n5: «C» culls the batch chosen (or the photos on the screen): one photo
  // large, a film strip under it; P keeps, X rejects, U takes the mark off, 1–5 gives stars (0 none), each moving on to
  // the next; ← → go back and forth; G puts the burst side by side; Esc leaves. The photos in the order they were taken,
  // videos left out
  let { enabled = true }: { enabled?: boolean } = $props();

  let list = $state<AssetResponseDto[]>([]);
  let flags = $state<Record<string, CullFlag>>({});
  let ratings = $state<Record<string, number>>({});
  let index = $state(0);
  let compare = $state(false);
  let stage = $state<HTMLElement>();

  $effect(() => {
    if (!cull.open) {
      list = [];
      return;
    }
    const ids = cull.ids;
    let live = true;
    void Promise.all([getFootageAssets(ids), loadCullFlags(ids).catch(() => ({}))])
      .then(([assets, marks]) => {
        if (!live) {
          return;
        }
        list = assets
          .filter((asset) => asset.type !== 'VIDEO')
          .sort((a, b) => a.localDateTime.localeCompare(b.localDateTime));
        flags = marks;
        ratings = Object.fromEntries(list.map((asset) => [asset.id, asset.exifInfo?.rating ?? 0]));
        index = 0;
        compare = false;
        if (list.length === 0) {
          endCull();
        }
      })
      .catch((error) => {
        handleError(error, $n5t('n5_cull_open_failed'));
        endCull();
      });
    return () => {
      live = false;
    };
  });

  const current = $derived(list[index]);
  const kept = $derived(list.filter(({ id }) => flags[id] === 'pick').length);
  const rejected = $derived(list.filter(({ id }) => flags[id] === 'reject').length);

  const time = (asset: AssetResponseDto) => new Date(asset.localDateTime).getTime();
  // a burst: the photos taken within a few seconds of each other around this one (up to four)
  const burst = $derived.by(() => {
    if (!current) {
      return [];
    }
    let [from, to] = [index, index];
    while (from > 0 && time(list[from]) - time(list[from - 1]) <= 3000 && to - from < 3) {
      from--;
    }
    while (to < list.length - 1 && time(list[to + 1]) - time(list[to]) <= 3000 && to - from < 3) {
      to++;
    }
    if (to === from) {
      from = Math.max(0, index - 1);
      to = Math.min(list.length - 1, from + 3);
    }
    return list.slice(from, to + 1);
  });

  const day = (asset: AssetResponseDto) =>
    new Date(asset.localDateTime).toLocaleDateString($locale ?? undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'UTC',
    });
  const title = $derived(
    list.length > 0
      ? day(list[0]) === day(list.at(-1)!)
        ? day(list[0])
        : `${day(list[0])} – ${day(list.at(-1)!)}`
      : '',
  );

  const next = () => {
    if (index < list.length - 1) {
      index++;
    }
  };

  const mark = (flag: CullFlag | null) => {
    if (!current) {
      return;
    }
    const id = current.id;
    const before = flags[id];
    if (flag) {
      flags[id] = flag;
    } else {
      delete flags[id];
    }
    saveCullFlag([id], flag).catch((error) => {
      if (before) {
        flags[id] = before;
      } else {
        delete flags[id];
      }
      handleError(error, $n5t('n5_cull_failed'));
    });
    next();
  };

  const rate = (stars: number) => {
    if (!current) {
      return;
    }
    const id = current.id;
    const before = ratings[id] ?? 0;
    ratings[id] = stars;
    updateAsset({ id, updateAssetDto: { rating: stars } }).catch((error) => {
      ratings[id] = before;
      handleError(error, $n5t('n5_cull_failed'));
    });
    next();
  };

  // the strip shows as many as fit, the current one in the middle
  let stripWidth = $state(1200);
  const strip = $derived.by(() => {
    const count = Math.max(1, Math.floor((stripWidth - 32) / 96));
    const start = Math.min(Math.max(0, index - Math.floor(count / 2)), Math.max(0, list.length - count));
    return list.slice(start, start + count).map((asset, offset) => ({ asset, at: start + offset }));
  });

  const typing = (target: EventTarget | null) =>
    target instanceof HTMLElement && !!target.closest('input, textarea, select, [contenteditable]');

  const onKey = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || typing(event.target)) {
      return;
    }
    if (!cull.open) {
      if (
        enabled &&
        (event.key === 'c' || event.key === 'C') &&
        !document.body.classList.contains('asset-viewer-open')
      ) {
        const chosen = assetMultiSelectManager.assets.map(({ id }) => id);
        event.preventDefault();
        startCull(chosen.length > 1 ? chosen : shownAssetIds());
      }
      return;
    }
    const key = event.key.toLowerCase();
    const handled = true;
    if (key === 'escape') {
      endCull();
    } else if (key === 'p') {
      mark('pick');
    } else if (key === 'x') {
      mark('reject');
    } else if (key === 'u') {
      mark(null);
    } else if (/^[0-5]$/.test(key)) {
      rate(Number(key));
    } else
      switch (key) {
        case 'arrowright':
        case 'arrowdown': {
          next();

          break;
        }
        case 'arrowleft':
        case 'arrowup': {
          index = Math.max(0, index - 1);

          break;
        }
        case 'g': {
          compare = !compare;

          break;
        }
        default: {
          return;
        }
      }
    if (handled) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  // the next large picture asked for ahead (no wait on moving on)
  $effect(() => {
    const ahead = list[index + 1];
    if (ahead) {
      new Image().src = getAssetMediaUrl({ id: ahead.id, size: AssetMediaSize.Preview, cacheKey: ahead.thumbhash });
    }
  });
</script>

<svelte:window onkeydowncapture={onKey} />

{#if cull.open && current}
  <section
    class="absolute inset-0 z-9 grid grid-rows-[48px_minmax(0,1fr)_104px] bg-n5-bg text-n5-fg"
    aria-label={$n5t('n5_cull')}
    data-n5-cull
  >
    <header class="flex items-center gap-3 border-b border-n5-line px-4 text-[12.5px] text-n5-fg/70">
      <b class="text-[14px] text-n5-fg">{$n5t('n5_cull')} · {title}</b>
      <span class="tabular-nums" data-n5-cull-index>{index + 1} / {list.length}</span>
      <span class="flex-1"></span>
      <span class="flex gap-3 tabular-nums" data-n5-cull-tally>
        <span>
          <i class="me-1.5 inline-block h-[3px] w-2.5 rounded-sm bg-n5-accent align-[3px]"></i>{$n5t('n5_cull_kept', {
            count: kept,
          })}
        </span>
        <span>
          <i class="me-1.5 inline-block h-[3px] w-2.5 rounded-sm bg-red-500 align-[3px]"></i>{$n5t('n5_cull_rejected', {
            count: rejected,
          })}
        </span>
        <span>
          <i class="me-1.5 inline-block h-[3px] w-2.5 rounded-sm bg-n5-fg/30 align-[3px]"></i>{$n5t(
            'n5_cull_unmarked',
            { count: list.length - kept - rejected },
          )}
        </span>
      </span>
      <button
        type="button"
        class="flex h-8 items-center gap-1.5 rounded-lg px-2.5 font-semibold text-n5-fg hover:bg-n5-fg/7"
        onclick={endCull}
        data-n5-cull-exit
      >
        <Icon icon={mdiClose} size="15" aria-hidden />{$n5t('n5_cull_exit')}
        <kbd class="rounded-sm bg-n5-fg/8 px-1 py-0.5 font-mono text-[10px] text-n5-muted">Esc</kbd>
      </button>
    </header>

    <div bind:this={stage} class="relative grid min-h-0 place-items-center overflow-hidden p-3.5">
      {#if compare && burst.length > 1}
        <div
          class="grid size-full gap-2"
          style:grid-template-columns="repeat({burst.length}, minmax(0, 1fr))"
          data-n5-cull-compare
        >
          {#each burst as asset (asset.id)}
            <button
              type="button"
              class={[
                'relative grid min-h-0 place-items-center overflow-hidden rounded-lg bg-n5-surface',
                asset.id === current.id && 'outline-2 outline-n5-fg',
              ]}
              onclick={() => (index = list.indexOf(asset))}
            >
              <img
                src={getAssetMediaUrl({ id: asset.id, size: AssetMediaSize.Preview, cacheKey: asset.thumbhash })}
                alt=""
                class="max-h-full max-w-full object-contain"
              />
              {#if flags[asset.id] !== undefined}
                <span
                  class={[
                    'absolute top-2 left-2 rounded-md px-2 py-0.5 text-[11.5px] font-bold',
                    flags[asset.id] === 'pick' ? 'bg-n5-accent text-[#1a1206]' : 'bg-red-500 text-white',
                  ]}
                >
                  {flags[asset.id] === 'pick' ? $n5t('n5_cull_pick') : $n5t('n5_cull_reject')}
                </span>
              {/if}
            </button>
          {/each}
        </div>
      {:else}
        <img
          src={getAssetMediaUrl({ id: current.id, size: AssetMediaSize.Preview, cacheKey: current.thumbhash })}
          alt={current.originalFileName}
          class="block max-h-full max-w-full object-contain"
          data-n5-cull-photo
        />
        <div class="absolute top-[18px] left-5 flex items-center gap-2" data-n5-cull-flag>
          <span
            class={[
              'inline-flex h-[26px] items-center gap-1.5 rounded-md px-2.5 text-[12px] font-bold',
              flags[current.id] === 'pick'
                ? 'bg-n5-accent text-[#1a1206]'
                : flags[current.id] === 'reject'
                  ? 'bg-red-500 text-white'
                  : 'bg-n5-fg/10 text-n5-fg/70',
            ]}
          >
            {#if flags[current.id] === 'pick'}<Icon icon={mdiCheck} size="14" aria-hidden />{$n5t('n5_cull_pick')}
            {:else if flags[current.id] === 'reject'}<Icon icon={mdiClose} size="14" aria-hidden />{$n5t(
                'n5_cull_reject',
              )}
            {:else}{$n5t('n5_cull_none')}{/if}
          </span>
          <span
            class="inline-flex h-[26px] items-center rounded-md bg-n5-fg/10 px-2.5 text-[12px] font-bold text-n5-fg/70"
          >
            {ratings[current.id] > 0 ? '★'.repeat(ratings[current.id]) : $n5t('n5_cull_no_stars')}
          </span>
        </div>
      {/if}
      <div
        class="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-lg bg-n5-bg/80 px-3 py-1.5 text-[11.5px] whitespace-nowrap text-n5-fg/70 backdrop-blur-sm"
      >
        {#each [['P', 'n5_cull_pick'], ['X', 'n5_cull_reject'], ['U', 'n5_cull_clear'], ['1–5', 'n5_cull_stars'], ['← →', 'n5_cull_move'], ['G', 'n5_cull_compare']] as const as [key, label] (key)}
          <kbd class="rounded-sm bg-n5-fg/10 px-1.5 py-0.5 font-mono text-[10.5px] text-n5-fg">{key}</kbd>
          <span class="me-1.5">{$n5t(label)}</span>
        {/each}
      </div>
    </div>

    <div
      class="flex items-end gap-1 overflow-hidden border-t border-n5-line px-4 py-2.5"
      bind:clientWidth={stripWidth}
      data-n5-cull-strip
    >
      {#each strip as { asset, at } (asset.id)}
        <button type="button" class="relative w-[92px] shrink-0" onclick={() => (index = at)}>
          <img
            src={getAssetMediaUrl({ id: asset.id, size: AssetMediaSize.Thumbnail, cacheKey: asset.thumbhash })}
            alt=""
            class={[
              'block h-[62px] w-[92px] rounded-[3px] object-cover',
              at === index && 'outline-2 outline-offset-1 outline-n5-fg',
              flags[asset.id] === 'reject' && 'opacity-40',
            ]}
          />
          {#if ratings[asset.id] > 0}
            <span class="absolute top-1 right-1 rounded-sm bg-black/50 px-1 text-[9px] text-white">
              {'★'.repeat(ratings[asset.id])}
            </span>
          {/if}
          <span
            class={[
              'mt-1 block h-[3px] rounded-sm',
              flags[asset.id] === 'pick' ? 'bg-n5-accent' : flags[asset.id] === 'reject' ? 'bg-red-500' : 'bg-n5-fg/12',
            ]}
          ></span>
        </button>
      {/each}
    </div>
  </section>
{/if}
