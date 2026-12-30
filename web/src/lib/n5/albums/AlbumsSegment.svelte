<script lang="ts">
  import { AlbumFilter, albumViewSettings } from '#lib/stores/preferences.store.ts';
  import { n5t, type N5Message } from '../i18n.ts';

  // n5: all / mine / shared, over the albums tab (upstream's filter setting, so it is kept as before)
  const options: [AlbumFilter, N5Message][] = [
    [AlbumFilter.All, 'n5_albums_all'],
    [AlbumFilter.Owned, 'n5_albums_mine'],
    [AlbumFilter.Shared, 'n5_albums_shared'],
  ];
  let { class: className = '' }: { class?: string } = $props();
</script>

<!-- a computer: the small segments of the page header -->
<div
  role="radiogroup"
  class="grid grid-cols-3 gap-0.5 rounded-[10px] bg-n5-surface p-0.5 md:h-8 md:rounded-lg md:bg-n5-fg/6 {className}"
  data-n5-segment
>
  {#each options as [value, label] (value)}
    <button
      type="button"
      role="radio"
      aria-checked={$albumViewSettings.filter === value}
      class={[
        'h-9 min-w-20 rounded-lg px-4 text-[14px] transition md:h-7 md:min-w-0 md:rounded-md md:px-2.5 md:text-[12px] md:font-semibold',
        $albumViewSettings.filter === value
          ? 'bg-n5-surface-2 text-n5-fg md:shadow-[0_1px_2px_rgb(0_0_0/0.2),inset_0_0_0_0.5px_var(--n5-line)]'
          : 'text-n5-muted hover:text-n5-fg',
      ]}
      onclick={() => ($albumViewSettings.filter = value)}
    >
      {$n5t(label)}
    </button>
  {/each}
</div>
