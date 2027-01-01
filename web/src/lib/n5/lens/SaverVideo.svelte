<script lang="ts">
  import type { Cube } from '#lib/n5/color/cube.ts';
  import { paintSaverVideo, saverColor } from '#lib/n5/lens/saver-color.ts';
  import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';
  import { getAssetMediaUrl, getAssetPlaybackUrl } from '#lib/utils.ts';

  type Props = { photo: SaverPhoto; paused: boolean; primary: boolean; original?: boolean; contain?: boolean };
  let { photo, paused, primary, original = false, contain = false }: Props = $props();
  let player: HTMLVideoElement;
  let canvas = $state<HTMLCanvasElement>();
  let cube = $state.raw<Cube>();
  let resolved = $state(false);
  let corrected = $state(false);
  let playing = $state(false);
  let rejected = $state<string>();
  let software = $state(false);
  let previous: string | undefined;
  let resumeAt = 0;
  const assetId = $derived(photo.id);
  const main = $derived(primary);
  const useOriginal = $derived(!photo.viewer && (main || original) && rejected !== assetId);
  const url = $derived.by(() => {
    if (photo.viewer) return photo.viewer.playback;
    const options = { id: assetId, cacheKey: photo.thumbhash, saver: true };
    return useOriginal ? getAssetMediaUrl({ ...options, size: 'original' }) : getAssetPlaybackUrl(options);
  });

  $effect(() => {
    const id = assetId;
    if (photo.viewer) {
      cube = undefined;
      resolved = true;
      return;
    }
    const controller = new AbortController();
    cube = undefined;
    resolved = false;
    const deadline = setTimeout(() => (resolved = true), 2500);
    void saverColor(id, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      clearTimeout(deadline);
      cube = value;
      resolved = true;
    });
    return () => {
      controller.abort();
      clearTimeout(deadline);
    };
  });

  function fallback() {
    if (useOriginal) rejected = assetId;
    playing = false;
    corrected = false;
  }

  $effect(() => {
    const video = player;
    const id = assetId;
    if (previous !== id) resumeAt = 0;
    previous = id;
    playing = false;
    corrected = false;
    software = false;
    video.muted = true;
    if (!url) return;
    video.src = url;
    return () => {
      resumeAt = video.currentTime;
      video.pause();
      video.removeAttribute('src');
      video.load();
    };
  });

  $effect(() => {
    const video = player;
    const current = url;
    if (paused || !url) {
      video.pause();
      return;
    }
    const timer = setTimeout(
      () => {
        void video.play().catch((error: unknown) => {
          if (current === url && !paused && error instanceof DOMException && error.name === 'NotSupportedError')
            fallback();
        });
      },
      useOriginal ? 60 : 120,
    );
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (!useOriginal || paused || playing) return;
    const id = assetId;
    const timer = setTimeout(() => {
      if (assetId === id && !playing) fallback();
    }, 4500);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    if (canvas && cube && playing) {
      return paintSaverVideo(player, canvas, cube, main, software, (success) => {
        corrected = success;
        if (!success) {
          if (software) cube = undefined;
          else software = true;
        }
      });
    }
  });
</script>

<video
  data-n5-saver-video
  data-source={useOriginal ? 'original' : 'preview'}
  bind:this={player}
  muted
  loop
  playsinline
  preload="none"
  aria-hidden="true"
  class:playing={playing && resolved && !cube}
  class:contain
  class:portrait={photo.height > photo.width}
  onloadedmetadata={() => {
    if (resumeAt > 0 && resumeAt < player.duration) player.currentTime = resumeAt;
  }}
  onplaying={() => (playing = true)}
  onerror={() => {
    if (player.error) fallback();
  }}
></video>
{#if cube && playing}
  {#key Number(software) * 2 + Number(main)}
    <canvas
      data-n5-saver-color
      bind:this={canvas}
      aria-hidden="true"
      class:playing={corrected}
      class:contain
      class:portrait={photo.height > photo.width}
    ></canvas>
  {/key}
{/if}

<style>
  video,
  canvas {
    display: block;
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    opacity: 0;
    transition: opacity 240ms ease;
    pointer-events: none;
  }
  .portrait {
    object-position: 50% 40%;
  }
  .contain {
    object-fit: contain;
    object-position: center;
    background: #0d0e0f;
  }
  .playing {
    opacity: 1;
  }
</style>
