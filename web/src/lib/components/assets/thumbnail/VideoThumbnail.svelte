<script lang="ts">
  import { cleanClass } from '#lib';
  import LiveBadge from '#lib/n5/viewer/LiveBadge.svelte';
  import { Icon, LoadingSpinner } from '@immich/ui';
  import { mdiAlertCircleOutline, mdiPauseCircleOutline, mdiPlayCircleOutline } from '@mdi/js';
  import { Duration } from 'luxon';
  import type { ClassValue } from 'svelte/elements';

  interface Props {
    url: string;
    durationInSeconds?: number;
    enablePlayback?: boolean;
    playbackOnIconHover?: boolean;
    live?: boolean;
    compact?: boolean;
    curve?: boolean;
    class?: ClassValue;
  }

  let {
    url,
    durationInSeconds = 0,
    enablePlayback = $bindable(false),
    playbackOnIconHover = false,
    live = false,
    compact = false,
    curve = false,
    class: className,
  }: Props = $props();

  let remainingSeconds = $state(durationInSeconds);
  let loading = $state(true);
  let error = $state(false);
  let player: HTMLVideoElement | undefined = $state();

  $effect(() => {
    if (!enablePlayback) {
      remainingSeconds = durationInSeconds;
      return;
    }
    if (!player) {
      return;
    }
    const video = player;
    return () => {
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  });
  const onMouseEnter = () => {
    if (playbackOnIconHover) {
      enablePlayback = true;
    }
  };

  const onMouseLeave = () => {
    if (playbackOnIconHover) {
      enablePlayback = false;
    }
  };
</script>

{#if enablePlayback}
  <video
    bind:this={player}
    class={cleanClass('h-full w-full object-cover', className)}
    class:rounded-xl={curve}
    muted
    autoplay
    loop
    src={url}
    onplay={() => {
      loading = false;
      error = false;
    }}
    onerror={() => {
      if (!player?.src) {
        // Do not show error when the URL is empty.
        return;
      }
      error = true;
      loading = false;
    }}
    ontimeupdate={({ currentTarget }) => {
      const remaining = currentTarget.duration - currentTarget.currentTime;
      remainingSeconds = Math.min(Math.ceil(Number.isNaN(remaining) ? Infinity : remaining), durationInSeconds);
    }}
  ></video>
{/if}

<div
  class="@container absolute inset-x-0 top-0 flex place-items-center justify-end gap-1 text-xs font-medium text-white text-shadow-[1px_1px_6px_rgb(0_0_0)]"
>
  {#if !live}
    <span class="hidden pt-2 tabular-nums @min-[100px]:inline">
      {#if remainingSeconds < 60}
        {Duration.fromObject({ seconds: remainingSeconds }).toFormat('m:ss')}
      {:else if remainingSeconds < 3600}
        {Duration.fromObject({ seconds: remainingSeconds }).toFormat('mm:ss')}
      {:else}
        {Duration.fromObject({ seconds: remainingSeconds }).toFormat('h:mm:ss')}
      {/if}
    </span>
  {/if}

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span
    class={live
      ? [
          'flex pe-1.5 pt-1.5 @max-[99px]:pe-1 @max-[99px]:pt-1',
          playbackOnIconHover && 'pointer-events-auto relative z-3',
        ]
      : 'pe-2 pt-2 drop-shadow-[1px_1px_6px_rgb(0_0_0)] @max-[99px]:scale-75 @max-[99px]:pe-1 @max-[99px]:pt-1'}
    onmouseenter={onMouseEnter}
    onmouseleave={onMouseLeave}
  >
    {#if live}
      <LiveBadge {compact} playing={enablePlayback && !loading && !error} failed={enablePlayback && error} />
    {:else if enablePlayback}
      {#if loading}
        <LoadingSpinner size="large" />
      {:else if error}
        <Icon icon={mdiAlertCircleOutline} size="24" class="text-red-600" />
      {:else}
        <Icon icon={mdiPauseCircleOutline} size="24" />
      {/if}
    {:else}
      <Icon icon={mdiPlayCircleOutline} size="24" />
    {/if}
  </span>
</div>
