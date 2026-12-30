<script lang="ts">
  import { handleError } from '#lib/utils/handle-error.ts';
  import { Icon, toastManager } from '@immich/ui';
  import { mdiChevronDown } from '@mdi/js';
  import 'media-chrome/media-gesture-receiver';
  import { n5t } from '../i18n.ts';
  import { lutLabel, type Cube } from './cube.ts';
  import { getAssetColor, loadLut, setAssetsColor, type AssetColor } from './footage-color.ts';
  import { createLutRenderer, type LutRenderer } from './lut-renderer.ts';

  // n5: log footage (DJI D-Log...) is restored live: the preview video stays in log and a canvas over it shows the
  // frames through the LUT. "Original" hides the canvas, "Compare" splits the picture at a draggable line.
  interface Props {
    assetId: string;
    video?: HTMLVideoElement | null;
  }

  let { assetId, video }: Props = $props();

  let color = $state<AssetColor | null>(null);
  let lut = $state<string | null>(null);
  let mode = $state<'restored' | 'original'>('restored');
  let compare = $state(false);
  let split = $state(0.5);
  let menuOpen = $state(false);
  let noWebgl = $state(false);
  let canvas = $state<HTMLCanvasElement>();
  let container = $state<HTMLDivElement>();
  let renderer = $state.raw<LutRenderer | null>(null);
  let cube = $state.raw<Cube | null>(null);

  // the picture goes into media-chrome's gesture layer: above the video, below the control layer. Anything positioned
  // in the control layer covers the control bar (and our toolbar), which hid both on desktops. noautohide keeps it
  // when the controls fade out. Slotting anything there replaces media-chrome's click-to-play receiver, so we bring it
  // back; it listens on the player and only acts on clicks that land on the video itself, so neither it nor the
  // picture may catch clicks (pointer-events-none on both).
  const gestureLayer = { slot: 'gestures-chrome' };
  const pictureLayer = { ...gestureLayer, noautohide: '' };

  // hls-video wraps the real <video>
  const media = $derived((video as (HTMLVideoElement & { nativeEl?: HTMLVideoElement }) | null)?.nativeEl ?? video);
  const showing = $derived(!!color && !noWebgl && (mode === 'restored' || compare));

  $effect(() => {
    const id = assetId;
    color = null;
    cube = null;
    compare = false;
    menuOpen = false;
    let cancelled = false;
    void getAssetColor(id).then((result) => {
      if (cancelled || !result?.restorable || !result.profile || result.luts.length === 0) {
        return;
      }
      lut = result.effectiveLut ?? result.luts.at(-1) ?? null;
      mode = result.effectiveLut ? 'restored' : 'original';
      color = result;
    });
    return () => {
      cancelled = true;
    };
  });

  // one renderer per canvas: moving to another clip keeps this component but remakes the canvas
  $effect(() => {
    const element = canvas;
    if (!element) {
      return;
    }
    const created = createLutRenderer(element);
    renderer = created;
    noWebgl = !created;
    return () => {
      created?.destroy();
      if (renderer === created) {
        renderer = null;
      }
    };
  });

  $effect(() => {
    const profile = color?.profile;
    const name = lut;
    if (!profile || !name) {
      return;
    }
    let cancelled = false;
    void loadLut(profile, name)
      .then((loaded) => {
        if (!cancelled) {
          cube = loaded;
        }
      })
      .catch((error) => handleError(error, name));
    return () => {
      cancelled = true;
    };
  });

  $effect(() => {
    if (renderer && cube) {
      renderer.setLut(cube);
    }
  });

  // redraw on every new frame (also after seeking while paused), and whenever the split moves
  $effect(() => {
    const element = media;
    const value = compare ? split : 0;
    if (!element || !renderer || !cube || !showing) {
      return;
    }
    const current = renderer;
    let handle = 0;
    let stopped = false;
    const frameCallbacks = 'requestVideoFrameCallback' in element;
    const loop = () => {
      if (stopped) {
        return;
      }
      current.draw(element, value);
      handle = frameCallbacks ? element.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    };
    loop();
    return () => {
      stopped = true;
      if (frameCallbacks) {
        element.cancelVideoFrameCallback(handle);
      } else {
        cancelAnimationFrame(handle);
      }
    };
  });

  const choose = (name: string) => {
    lut = name;
    mode = 'restored';
    menuOpen = false;
  };

  const save = async () => {
    menuOpen = false;
    if (!color || !lut) {
      return;
    }
    try {
      await setAssetsColor({ assetIds: [color.assetId], restore: true, lut });
      color = { ...color, restore: true, lut, effectiveLut: lut };
      toastManager.success($n5t('n5_color_saved'));
    } catch (error) {
      handleError(error, $n5t('n5_color_not_saved'));
    }
  };

  const moveSplit = (event: PointerEvent) => {
    if (!container || !(event.currentTarget as HTMLElement).hasPointerCapture(event.pointerId)) {
      return;
    }
    const rect = container.getBoundingClientRect();
    split = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1);
  };

  const keySplit = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowLeft' ? -0.05 : event.key === 'ArrowRight' ? 0.05 : 0;
    if (step) {
      event.preventDefault();
      split = Math.min(Math.max(split + step, 0), 1);
    }
  };
</script>

{#if color}
  <media-gesture-receiver {...gestureLayer} class="pointer-events-none"></media-gesture-receiver>
  <div bind:this={container} {...pictureLayer} class="pointer-events-none absolute inset-0">
    {#if !noWebgl}
      <canvas
        bind:this={canvas}
        data-testid="n5-color-canvas"
        class="absolute inset-0 size-full object-contain"
        style:visibility={showing ? 'visible' : 'hidden'}
      ></canvas>
    {/if}

    {#if compare && !noWebgl}
      <div
        role="slider"
        tabindex="0"
        aria-label={$n5t('n5_color_split')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        class="pointer-events-auto absolute inset-y-0 flex w-8 -translate-x-1/2 cursor-ew-resize touch-none justify-center"
        style:left="{split * 100}%"
        onpointerdown={(event) => (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)}
        onpointermove={moveSplit}
        onkeydown={keySplit}
      >
        <div class="h-full w-0.5 bg-white shadow-[0_0_6px_rgba(0,0,0,0.8)]"></div>
      </div>
    {/if}
  </div>

  <!-- the toolbar hides with the player controls; below the asset viewer's top bar, which sits over the video -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div
    data-n5-color-toolbar
    class="pointer-events-auto absolute top-18 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-black/60 p-1 text-sm whitespace-nowrap text-white"
    onclick={(event) => event.stopPropagation()}
  >
    {#if noWebgl}
      <span class="px-3 py-1">{$n5t('n5_color_no_webgl')}</span>
    {:else}
      <button
        type="button"
        class="rounded-full px-3 py-1 {mode === 'restored' ? 'bg-white/25' : ''}"
        aria-pressed={mode === 'restored'}
        onclick={() => (mode = 'restored')}
      >
        {$n5t('n5_color_restored')} · {lut ? lutLabel(lut) : ''}
      </button>
      <button
        type="button"
        class="-ms-1 rounded-full p-1"
        aria-label={$n5t('n5_color_choose_lut')}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onclick={() => (menuOpen = !menuOpen)}
      >
        <Icon icon={mdiChevronDown} size="18" />
      </button>
      <button
        type="button"
        class="rounded-full px-3 py-1 {mode === 'original' && !compare ? 'bg-white/25' : ''}"
        aria-pressed={mode === 'original'}
        onclick={() => {
          mode = 'original';
          compare = false;
        }}
      >
        {$n5t('n5_color_original')}
      </button>
      <button
        type="button"
        class="rounded-full px-3 py-1 {compare ? 'bg-white/25' : ''}"
        aria-pressed={compare}
        onclick={() => (compare = !compare)}
      >
        {$n5t('n5_color_compare')}
      </button>

      {#if menuOpen}
        <div role="menu" class="absolute top-full left-0 mt-1 min-w-full overflow-hidden rounded-xl bg-black/80 py-1">
          {#each color.luts as name (name)}
            <button
              type="button"
              role="menuitem"
              class="block w-full px-4 py-1.5 text-start hover:bg-white/15 {name === lut ? 'font-semibold' : ''}"
              onclick={() => choose(name)}
            >
              {lutLabel(name)}
            </button>
          {/each}
          <div class="my-1 border-t border-white/20"></div>
          <button
            type="button"
            role="menuitem"
            class="block w-full px-4 py-1.5 text-start hover:bg-white/15"
            onclick={save}
          >
            {$n5t('n5_color_use_for_clip')}
          </button>
        </div>
      {/if}
    {/if}
  </div>
{/if}
