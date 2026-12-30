<script lang="ts">
  import Image from '#lib/components/Image.svelte';
  import LocalOriginal from '#lib/n5/original/LocalOriginal.svelte';
  import { parseLocalOriginalUrl } from '#lib/n5/original/urls.ts';
  import type { AdaptiveImageLoader, ImageQuality } from '#lib/utils/adaptive-image-loader.svelte.ts';

  type Props = {
    adaptiveImageLoader: AdaptiveImageLoader;
    quality: ImageQuality;
    src: string | undefined;
    alt?: string;
    role?: string;
    ref?: HTMLImageElement;
    width: string;
    height: string;
  };

  let { adaptiveImageLoader, quality, src, alt = '', role, ref = $bindable(), width, height }: Props = $props();
</script>

{#key adaptiveImageLoader}
  <div class="absolute top-0" style:width style:height>
    <!-- n5: a HEIC's or DNG's original, shown from what the browser can read of it (lib/n5/original) -->
    {#if src && parseLocalOriginalUrl(src)}
      <LocalOriginal
        {src}
        {alt}
        onStart={() => adaptiveImageLoader.onStart(quality)}
        onLoad={() => adaptiveImageLoader.onLoad(quality)}
        bind:ref
      />
    {:else}
      <Image
        {src}
        onStart={() => adaptiveImageLoader.onStart(quality)}
        onLoad={() => adaptiveImageLoader.onLoad(quality)}
        onError={() => adaptiveImageLoader.onError(quality)}
        bind:ref
        class="pointer-events-auto size-full bg-transparent"
        {alt}
        {role}
        draggable={false}
        data-testid={quality}
      />
    {/if}
  </div>
{/key}
