<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import { drawHeic } from './heic-decode.ts';
  import { loadLocalOriginal } from './source.ts';

  // n5: an original the browser cannot show as it is (source.ts), in the viewer in place of the original's <img>: a
  // HEIC drawn on a canvas from its own HEVC, or a DNG's own JPEG. It shows once complete, over the preview; when it
  // cannot be shown the preview stays, and nothing is reported broken.
  type Props = {
    src: string;
    alt?: string;
    onStart?: () => void;
    onLoad?: () => void;
    ref?: HTMLImageElement;
  };

  let { src, alt = '', onStart, onLoad, ref = $bindable() }: Props = $props();

  let canvas = $state<HTMLCanvasElement>();
  let jpegUrl = $state<string>();
  let mode = $state<'canvas' | 'img'>();
  let shown = $state(false);
  const controller = new AbortController();

  const show = () => {
    if (controller.signal.aborted) {
      return;
    }
    shown = true;
    onLoad?.();
  };

  const giveUp = (error: unknown) => {
    if (!controller.signal.aborted) {
      console.warn('n5: the original is not shown, the preview stays', error);
    }
  };

  onMount(() => {
    onStart?.();
    void (async () => {
      try {
        const original = await loadLocalOriginal(src, controller.signal);
        if (original.kind === 'jpeg') {
          jpegUrl = URL.createObjectURL(original.blob);
          mode = 'img';
          return;
        }
        mode = 'canvas';
        await tick();
        if (!canvas) {
          return;
        }
        await drawHeic(original.bytes, canvas, { signal: controller.signal });
        show();
      } catch (error) {
        giveUp(error);
      }
    })();
  });

  onDestroy(() => {
    controller.abort();
    // let go of later: the viewer's closing motion may still draw it
    const url = jpegUrl;
    if (url) {
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }
  });

  // decoded before it shows, so it never paints over the preview by halves
  const onImageLoad = (event: Event) => {
    void (event.currentTarget as HTMLImageElement).decode().then(show).catch(giveUp);
  };
</script>

{#if mode === 'canvas'}
  <canvas
    bind:this={canvas}
    class="pointer-events-auto size-full"
    style:visibility={shown ? undefined : 'hidden'}
    aria-label={alt}
    data-testid="original"
    data-n5-original="canvas"
  ></canvas>
{:else if mode === 'img'}
  <img
    bind:this={ref}
    src={jpegUrl}
    {alt}
    class="pointer-events-auto size-full bg-transparent"
    style:visibility={shown ? undefined : 'hidden'}
    draggable={false}
    data-testid="original"
    data-n5-original="jpeg"
    onload={onImageLoad}
    onerror={giveUp}
  />
{/if}
