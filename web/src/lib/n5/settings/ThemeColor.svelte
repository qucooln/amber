<script lang="ts">
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetOrder, AssetTypeEnum, searchAssets } from '@immich/sdk';
  import { Icon, Switch } from '@immich/ui';
  import { mdiCheck } from '@mdi/js';
  import { onMount } from 'svelte';
  import { n5t, type N5Message } from '../i18n.ts';
  import { ACCENT_PRESETS, contrastOnDark, fromHsl, sameRgb, toHex, toHsl, type Rgb } from './accent.ts';
  import { updateUserSettings, userSettings } from './user-settings.svelte.ts';

  // n5 (Amber): the theme color page: a live preview of what the color marks, the
  // eight presets, and a custom color by hue and lightness with its contrast on the dark background
  const accent = $derived(userSettings.value.accent);
  const hsl = $derived(toHsl(accent));
  const contrast = $derived(contrastOnDark(accent));

  // the sliders move the color at once and save when let go
  let draft = $state<Rgb>();
  const shown = $derived(draft ?? accent);
  const shownHsl = $derived(draft ? toHsl(draft) : hsl);
  const preview = (next: Rgb) => {
    draft = next;
    document.documentElement.style.setProperty('--n5-accent-r', String(next[0]));
    document.documentElement.style.setProperty('--n5-accent-g', String(next[1]));
    document.documentElement.style.setProperty('--n5-accent-b', String(next[2]));
  };
  const commit = async () => {
    if (draft) {
      const next = draft;
      draft = undefined;
      await updateUserSettings({ accent: next });
    }
  };
  // keep some color in it: a custom color is never gray
  const saturation = $derived(Math.max(shownHsl.s, 45));

  let previewSwitch = $state(true);

  // the preview shows the newest photos of the library, the first one selected
  let photos = $state<string[]>([]);
  onMount(() => {
    void searchAssets({ metadataSearchDto: { size: 3, type: AssetTypeEnum.Image, order: AssetOrder.Desc } })
      .then(({ assets }) => (photos = assets.items.map(({ id }) => id)))
      .catch(() => {});
  });
</script>

<div class="mx-auto flex max-w-2xl flex-col gap-5 pb-8" data-n5-theme-color>
  <p class="px-1 text-[13px] text-n5-muted">{$n5t('n5_settings_accent_hint')}</p>

  <section class="rounded-xl bg-n5-surface p-3.5" aria-label={$n5t('n5_settings_preview')} data-n5-accent-preview>
    <div class="mb-2.5 flex items-center gap-1.5">
      <span
        class="flex h-[30px] items-center rounded-lg border border-n5-accent-line bg-n5-accent-bg px-3 text-[13px] text-n5-accent-text"
      >
        {$n5t('n5_nav_videos')} · D-Log
      </span>
      <span class="flex h-[30px] items-center rounded-lg border border-n5-line px-3 text-[13px] text-n5-fg">
        {$n5t('n5_nav_tags')}
      </span>
      <Switch class="ms-auto" bind:checked={previewSwitch} aria-label={$n5t('n5_settings_preview')} />
    </div>
    <div class="grid grid-cols-3 gap-1">
      {#each [0, 1, 2] as index (index)}
        <span
          class={[
            'relative aspect-square overflow-hidden rounded-md bg-n5-surface-2',
            index === 0 && 'outline-2 -outline-offset-2 outline-n5-accent',
          ]}
        >
          {#if index < photos.length}
            <img src={getAssetMediaUrl({ id: photos[index] })} alt="" class="absolute inset-0 size-full object-cover" />
          {/if}
          {#if index === 0}
            <span
              class="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded-full bg-n5-accent text-n5-on-accent"
            >
              <Icon icon={mdiCheck} size="14" aria-hidden />
            </span>
          {/if}
        </span>
      {/each}
    </div>
    <div class="mt-3 h-1 overflow-hidden rounded-full bg-n5-line">
      <span class="block h-full w-3/5 bg-n5-accent"></span>
    </div>
  </section>

  <div role="radiogroup" aria-label={$n5t('n5_nav_theme_color')} class="grid grid-cols-4 gap-x-2 gap-y-4 px-1">
    {#each ACCENT_PRESETS as preset (preset.key)}
      {const selected = $derived(!draft && sameRgb(preset.rgb, accent))}
      <button
        type="button"
        role="radio"
        aria-checked={selected}
        class={['flex flex-col items-center gap-1.5 text-[12.5px]', selected ? 'text-n5-fg' : 'text-n5-muted']}
        onclick={() => updateUserSettings({ accent: [...preset.rgb] })}
        data-n5-preset={preset.key}
      >
        <span
          class={['size-11 rounded-full', selected && 'ring-2 ring-n5-fg ring-offset-3 ring-offset-n5-bg']}
          style:background-color={toHex(preset.rgb)}
        ></span>
        {$n5t(`n5_accent_${preset.key.replaceAll('-', '_')}` as N5Message)}
      </button>
    {/each}
  </div>

  <section class="rounded-xl bg-n5-surface p-4" data-n5-accent-custom>
    <div class="flex items-center justify-between text-[15px] text-n5-fg">
      <span>{$n5t('n5_settings_custom')}</span>
      <span class="font-mono text-[12.5px] text-n5-muted" data-n5-contrast>
        {toHex(shown)} · {$n5t('n5_settings_contrast', {
          value: (draft ? contrastOnDark(draft) : contrast).toFixed(1),
        })}
        {(draft ? contrastOnDark(draft) : contrast) >= 3 ? '✓' : '!'}
      </span>
    </div>
    <label class="mt-4 block">
      <span class="sr-only">{$n5t('n5_settings_hue')}</span>
      <input
        type="range"
        min="0"
        max="359"
        value={Math.round(shownHsl.h)}
        class="n5-slider h-2 w-full"
        style:background="linear-gradient(90deg, #ff5555, #ffd23f, #3dff5a, #3dffff, #3d5aff, #ff3dff, #ff5555)"
        oninput={(event) => preview(fromHsl({ h: Number(event.currentTarget.value), s: saturation, l: shownHsl.l }))}
        onchange={commit}
      />
    </label>
    <label class="mt-5 block">
      <span class="sr-only">{$n5t('n5_settings_lightness')}</span>
      <input
        type="range"
        min="30"
        max="80"
        value={Math.round(shownHsl.l)}
        class="n5-slider h-2 w-full"
        style:background="linear-gradient(90deg, {toHex(fromHsl({ h: shownHsl.h, s: saturation, l: 30 }))}, {toHex(
          fromHsl({ h: shownHsl.h, s: saturation, l: 55 }),
        )}, {toHex(fromHsl({ h: shownHsl.h, s: saturation, l: 80 }))})"
        oninput={(event) => preview(fromHsl({ h: shownHsl.h, s: saturation, l: Number(event.currentTarget.value) }))}
        onchange={commit}
      />
    </label>
  </section>
</div>

<style>
  .n5-slider {
    appearance: none;
    border-radius: 9999px;
    outline-offset: 6px;
  }
  .n5-slider::-webkit-slider-thumb {
    appearance: none;
    width: 22px;
    height: 22px;
    border-radius: 9999px;
    background: #fff;
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.6);
    cursor: pointer;
  }
  .n5-slider::-moz-range-thumb {
    width: 22px;
    height: 22px;
    border: 0;
    border-radius: 9999px;
    background: #fff;
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.6);
    cursor: pointer;
  }
</style>
