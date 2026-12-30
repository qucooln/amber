<script lang="ts">
  import { clickOutside } from '#lib/actions/click-outside.ts';
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { mdiCheck, mdiMonitor } from '@mdi/js';
  import { amberOptions, setAmberOption } from '../desk/amber-options.svelte.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { updateUserSettings, userSettings } from '../settings/user-settings.svelte.ts';
  import { sidebarAlbums } from '../sidebar-albums.svelte';

  let { previews = false }: { previews?: boolean } = $props();
  const covers = $derived(
    previews
      ? (sidebarAlbums.albums ?? [])
          .map((a) => a.albumThumbnailAssetId)
          .filter((id): id is string => !!id)
          .slice(0, 4)
      : [],
  );

  const choices = [
    { id: 'warm', label: 'n5_appearance_warm', color: '#dfa34b' },
    { id: 'dark', label: 'n5_settings_mode_dark', color: '#25272a' },
    { id: 'paper', label: 'n5_appearance_paper', color: '#f4e6ce' },
    { id: 'system', label: 'n5_settings_mode_system' },
  ] as const satisfies { id: string; label: N5Message; color?: string }[];
  type Choice = (typeof choices)[number]['id'];

  let open = $state(false);
  const current = $derived(
    userSettings.value.mode === 'light' ? (amberOptions.paper ? 'paper' : 'warm') : userSettings.value.mode,
  );
  const choose = (value: Choice) => {
    open = false;
    const light = value === 'warm' || value === 'paper';
    if (light) setAmberOption('paper', value === 'paper');
    const mode = light ? 'light' : value;
    if (mode !== userSettings.value.mode) void updateUserSettings({ mode });
  };
</script>

{#if previews}
  <div class="px-4 py-3" data-n5-appearance-previews>
    <h3 class="mb-2.5 text-sm font-semibold">{$n5t('n5_desk_appearance')}</h3>
    <div class="mx-[-7px] grid grid-cols-3 gap-2">
      {#each choices as choice (choice.id)}
        {#if choice.id !== 'system'}
          <button
            type="button"
            data-n5-look={choice.id}
            aria-pressed={current === choice.id}
            class="rounded-lg border border-transparent p-1.5 text-xs hover:border-n5-accent-line aria-pressed:border-n5-accent aria-pressed:bg-n5-accent-bg"
            onclick={() => choose(choice.id)}
          >
            <span class="preview" aria-hidden="true">
              <span class="mock-nav"><i></i><i></i><i></i></span>
              <span class="mock-grid">
                {#each [0, 1, 2, 3] as i (i)}
                  <i
                    style:background-image={covers.length > i
                      ? 'url(' + getAssetMediaUrl({ id: covers[i] }) + ')'
                      : undefined}
                  ></i>
                {/each}
              </span>
            </span>
            <span class="mt-1.5 flex items-center justify-between">
              {$n5t(choice.label)}
              {#if current === choice.id}<DeskIcon icon={mdiCheck} size="14" class="text-n5-accent" />{/if}
            </span>
          </button>
        {/if}
      {/each}
    </div>
  </div>
{:else}
  <div class="relative" {@attach clickOutside({ onOutclick: () => (open = false), onEscape: () => (open = false) })}>
    <button
      type="button"
      class="flex h-[34px] items-center gap-2 rounded-(--n5-radius) px-2 text-[13px] text-n5-muted hover:bg-n5-fg/5 hover:text-n5-fg"
      data-n5-appearance
      aria-label={$n5t('n5_settings_appearance')}
      title={$n5t('n5_settings_appearance')}
      aria-expanded={open}
      onclick={() => (open = !open)}
    >
      <span class="flex -space-x-1" aria-hidden="true">
        {#each choices as choice (choice.id)}
          {#if 'color' in choice}
            <span class="size-3.5 rounded-full border border-black/15 ring-1 ring-n5-bg" style:background={choice.color}
            ></span>
          {/if}
        {/each}
      </span>
      <span class="label">{$n5t('n5_settings_appearance')}</span>
    </button>
    {#if open}
      <div
        class="absolute inset-e-0 top-full z-50 mt-2 w-48 rounded-xl border border-n5-line bg-n5-bg p-1 shadow-lg"
        data-n5-appearance-menu
      >
        {#each choices as choice (choice.id)}
          <button
            type="button"
            class="flex h-9 w-full items-center gap-2 rounded-lg px-3 text-[13px] hover:bg-n5-fg/5"
            data-n5-look={choice.id}
            aria-pressed={current === choice.id}
            onclick={() => choose(choice.id)}
          >
            {#if 'color' in choice}
              <span class="size-4 rounded-full border border-n5-fg/20" style:background={choice.color}></span>
            {:else}
              <DeskIcon icon={mdiMonitor} size="16" />
            {/if}
            {$n5t(choice.label)}
            {#if current === choice.id}<DeskIcon icon={mdiCheck} class="ms-auto text-n5-accent" size="16" />{/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .preview {
    display: grid;
    grid-template-columns: 21% 1fr;
    aspect-ratio: 1.9;
    overflow: hidden;
    background: #fefdfb;
    border: 1px solid var(--n5-line);
    border-radius: 5px;
  }
  .mock-nav {
    background: #f1eee8;
    padding: 6px 4px;
  }
  .mock-nav i {
    display: block;
    height: 3px;
    margin-bottom: 4px;
    border-radius: 3px;
    background: #bebbb5;
  }
  .mock-nav i:first-child {
    background: var(--n5-accent);
  }
  .mock-grid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    grid-template-rows: 1.6fr 1fr;
    gap: 2px;
    padding: 5px;
  }
  .mock-grid i {
    background: #929b8b center/cover;
    border-radius: 2px;
  }
  .mock-grid i:first-child {
    grid-column: span 3;
    background: linear-gradient(#879faf, #f8dbb9 65%, #869782 66%) center/cover;
  }
  .mock-grid i:nth-child(2) {
    background-color: #c2b196;
  }
  .mock-grid i:nth-child(3) {
    background-color: #7b8c9d;
  }
  [data-n5-look='dark'] .preview {
    background: #161719;
  }
  [data-n5-look='dark'] .mock-nav {
    background: #26282b;
  }
  [data-n5-look='paper'] .preview {
    background: white;
  }
  [data-n5-look='paper'] .mock-nav {
    background: #faf8f3;
  }
  [data-n5-look='paper'] .mock-grid {
    gap: 4px;
  }
  [data-n5-look='paper'] .mock-grid i {
    border-radius: 5px;
  }

  @container topbar (width < 58rem) {
    .label {
      display: none;
    }
  }
</style>
