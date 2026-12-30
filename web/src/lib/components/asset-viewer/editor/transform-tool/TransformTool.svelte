<script lang="ts">
  import { transformManager } from '#lib/managers/edit/transform-manager.svelte.ts';
  import { n5t } from '#lib/n5/i18n.ts';
  import { Button, HStack, IconButton, shortcuts } from '@immich/ui';
  import { mdiFlipHorizontal, mdiFlipVertical, mdiRotateLeft, mdiRotateRight } from '@mdi/js';
  import { t } from 'svelte-i18n';

  interface AspectRatioOption {
    label: string;
    value: string;
    width?: number;
    height?: number;
    isFree?: boolean;
  }

  const aspectRatios: AspectRatioOption[] = [
    { label: $t('crop_aspect_ratio_free'), value: 'free', isFree: true },
    { label: $t('crop_aspect_ratio_original'), value: 'original', width: 24, height: 18 },
    { label: '5:4', value: '5:4', width: 22, height: 18 },
    { label: '4:5', value: '4:5', width: 18, height: 22 },
    { label: '4:3', value: '4:3', width: 24, height: 18 },
    { label: '3:4', value: '3:4', width: 18, height: 24 },
    { label: '3:2', value: '3:2', width: 24, height: 16 },
    { label: '2:3', value: '2:3', width: 16, height: 24 },
    { label: '16:9', value: '16:9', width: 24, height: 14 },
    { label: '9:16', value: '9:16', width: 14, height: 24 },
    { label: $t('crop_aspect_ratio_square'), value: '1:1', width: 20, height: 20 },
  ];

  let isRotated = $derived(transformManager.normalizedRotation % 180 !== 0);

  function rotatedRatio(ratio: AspectRatioOption): string {
    if (ratio.value === 'free' || ratio.value === 'original') {
      return ratio.value;
    }

    if (isRotated) {
      const [width, height] = ratio.value.split(':', 2);
      return `${height}:${width}`;
    }
    return ratio.value;
  }

  async function rotateImage(degrees: number) {
    await transformManager.rotate(degrees);
  }

  function mirrorImage(axis: 'horizontal' | 'vertical') {
    transformManager.mirror(axis);
  }
</script>

<svelte:window
  {@attach shortcuts([
    { shortcut: { key: ']' }, onShortcut: () => rotateImage(90) },
    { shortcut: { key: '[' }, onShortcut: () => rotateImage(-90) },
  ])}
/>

<div class="mt-3 px-4">
  <div class="mt-2 flex h-10 w-full items-center justify-between text-sm">
    <h2>{$t('editor_orientation')}</h2>
  </div>
  <div data-n5-orientation class="flex items-center gap-2">
    <IconButton
      class="w-full"
      size="small"
      data-n5-orient="rotate_left"
      data-n5-caption={$n5t('n5_editor_rotate_left')}
      aria-label={$t('editor_rotate_left')}
      icon={mdiRotateLeft}
      onclick={() => rotateImage(-90)}
    />
    <IconButton
      class="w-full"
      size="small"
      data-n5-orient="rotate_right"
      data-n5-caption={$n5t('n5_editor_rotate_right')}
      aria-label={$t('editor_rotate_right')}
      icon={mdiRotateRight}
      onclick={() => rotateImage(90)}
    />
    <IconButton
      class="w-full"
      size="small"
      data-n5-orient="flip_horizontal"
      data-n5-caption={$t('editor_flip_horizontal')}
      aria-label={$t('editor_flip_horizontal')}
      icon={mdiFlipHorizontal}
      onclick={() => mirrorImage('horizontal')}
    />
    <IconButton
      class="w-full"
      size="small"
      data-n5-orient="flip_vertical"
      data-n5-caption={$t('editor_flip_vertical')}
      aria-label={$t('editor_flip_vertical')}
      icon={mdiFlipVertical}
      onclick={() => mirrorImage('vertical')}
    />
  </div>

  <div class="mt-6 flex h-10 w-full items-center justify-between text-sm">
    <h2>{$t('crop')}</h2>
  </div>

  <!-- Aspect Ratio Grid -->
  <div data-n5-ratios class="mb-4 grid grid-cols-2">
    {#each aspectRatios as ratio (ratio.value)}
      {const aspectRatio = $derived(rotatedRatio(ratio))}
      {const selected = $derived(transformManager.cropAspectRatio === aspectRatio)}
      <HStack>
        <Button
          class="m-2 size-14"
          shape="round"
          onclick={() => transformManager.setAspectRatio(aspectRatio)}
          aria-pressed={selected}
          aria-label={ratio.label}
          color={selected ? 'primary' : 'secondary'}
          variant={selected ? 'filled' : 'outline'}
        >
          {#if ratio.isFree}
            <!-- Free crop icon with dashed border -->
            <div
              class="size-6 shrink-0 rounded-xs border-2 border-dashed {selected ? 'border-black' : 'border-white'}"
            ></div>
          {:else}
            <!-- Aspect ratio box -->
            <div
              class="shrink-0 rounded-xs border-2 {selected ? 'border-black' : 'border-white'}"
              style="width: {ratio.width}px; height: {ratio.height}px;"
            ></div>
          {/if}
        </Button>
        <span class="text-sm text-white">{ratio.label}</span>
      </HStack>
    {/each}
  </div>
</div>
