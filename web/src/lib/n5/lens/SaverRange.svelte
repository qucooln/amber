<script lang="ts">
  import { amberLocale, n5t } from '#lib/n5/i18n.ts';
  import {
    emptyScope,
    filterItems,
    type SaverAlbum,
    type SaverItem,
    type SaverScope,
  } from '#lib/n5/lens/saver-types.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import { onMount, untrack } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { SvelteSet } from 'svelte/reactivity';

  let {
    scope,
    favorites = true,
    items,
    albums,
    onApply,
    onClose,
  }: {
    scope: SaverScope;
    favorites?: boolean;
    items: SaverItem[];
    albums: SaverAlbum[];
    onApply: (scope: SaverScope) => void;
    onClose: () => void;
  } = $props();

  const icons = {
    x: daylightIcons.x,
    images: daylightIcons.images,
    check: daylightIcons.check,
    heart: daylightIcons.heart,
    video: daylightIcons.video,
    filters: daylightIcons['sliders-horizontal'],
    reset: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
    minus: 'M5 12h14',
    left: 'm15 6-6 6 6 6',
    right: 'm9 6 6 6-6 6',
  };
  const photosPerPage = 120;
  const albumsPerPage = 24;
  const chinese = $derived(amberLocale($locale) !== 'en');
  const dates = ['from', 'to'] as const;
  let dialog: HTMLDialogElement;
  let heading: HTMLHeadingElement;
  let gallery: HTMLDivElement;
  const initial = untrack(() => scope);
  let filters = $state.raw({ media: initial.media, favorites: initial.favorites, from: initial.from, to: initial.to });
  let selectedAlbums = $state.raw(initial.albums);
  let manual = $state(initial.manual);
  const changes = new SvelteSet(initial.ids);
  const ids = $derived(new Set(changes));
  let filtering = $state(false);
  let selectedOnly = $state(false);
  let photoPage = $state(1);
  let albumPage = $state(1);

  const invalid = $derived(Boolean(filters.from && filters.to && filters.from > filters.to));
  const all = $derived(
    !filters.media && !filters.favorites && selectedAlbums.length === 0 && !filters.from && !filters.to,
  );
  const favoriteCount = $derived(items.reduce((total, item) => total + Number(item.fav), 0));
  const covers = $derived.by(() => {
    const covers: Record<string, SaverItem> = Object.create(null);
    for (const item of items) {
      for (const id of item.albums) {
        covers[id] ??= item;
      }
    }
    return covers;
  });
  const albumList = $derived(albums.filter((album) => covers[album.id] !== undefined));
  const matches = $derived(
    filters.media || filters.favorites || filters.from || filters.to
      ? filterItems(items, { ...emptyScope(), ...filters })
      : items,
  );
  const counts = $derived.by(() => {
    const counts: Record<string, number> = Object.create(null);
    for (const item of matches) {
      for (const id of item.albums) {
        counts[id] = (counts[id] ?? 0) + 1;
      }
    }
    return counts;
  });
  const pool = $derived(
    selectedAlbums.length > 0 ? filterItems(matches, { ...emptyScope(), albums: selectedAlbums }) : matches,
  );
  const chosen = $derived(ids.size > 0 ? pool.filter((item) => isChosen(item)) : manual ? [] : pool);
  const visible = $derived(selectedOnly ? chosen : pool);
  const pageCount = $derived(Math.ceil(visible.length / photosPerPage));
  const currentPage = $derived(Math.min(photoPage, pageCount));
  const yearText = $derived.by(() => {
    const years = new Set(chosen.map((item) => item.date.slice(0, 4)));
    if (years.size === 1) {
      return $n5t('n5_range_year', { year: chosen[0].date.slice(0, 4) });
    }
    return $n5t('n5_range_years', { count: years.size });
  });

  const groups = $derived.by(() => {
    const groups: SaverItem[][] = [];
    const lookup: Record<string, SaverItem[]> = Object.create(null);
    for (const item of visible) {
      const key = item.date + ' · ' + item.city;
      if (lookup[key] === undefined) {
        lookup[key] = [];
        groups.push(lookup[key]);
      }
      lookup[key].push(item);
    }
    return groups;
  });
  const sections = $derived.by(() => {
    const sections = [];
    let start = (currentPage - 1) * photosPerPage;
    let end = start + photosPerPage;
    for (const photos of groups) {
      if (start < photos.length) {
        const checked = photos.every((item) => isChosen(item));
        sections.push({
          photos,
          checked,
          mixed: !checked && photos.some((item) => isChosen(item)),
          tiles: photos.slice(Math.max(0, start), end),
        });
      }
      start -= photos.length;
      end -= photos.length;
      if (end <= 0) {
        break;
      }
    }
    return sections;
  });

  function isChosen(item: SaverItem) {
    return manual === ids.has(item.id);
  }

  function mark(photos: SaverItem[], select: boolean) {
    if (photos.length === items.length) {
      manual = !select;
      changes.clear();
      return;
    }
    for (const item of photos) {
      if (select === manual) {
        changes.add(item.id);
      } else {
        changes.delete(item.id);
      }
    }
  }

  function goToPage(page: number) {
    photoPage = page;
    gallery.scrollTop = 0;
  }

  function updateFilters(patch?: Partial<typeof filters>) {
    if (patch) {
      filters = { ...filters, ...patch };
    }
    selectedOnly = false;
    goToPage(1);
  }

  function reset() {
    manual = false;
    changes.clear();
    selectedAlbums = [];
    albumPage = 1;
    updateFilters({ media: undefined, from: '', to: '', favorites: false });
  }

  function toggleAlbum(id: string) {
    selectedAlbums = selectedAlbums.includes(id)
      ? selectedAlbums.filter((album) => album !== id)
      : [...selectedAlbums, id];
    updateFilters();
  }

  function toggleSelected() {
    selectedOnly = !selectedOnly;
    goToPage(1);
  }

  function clearDates() {
    updateFilters({ from: '', to: '' });
  }

  function apply() {
    if (chosen.length > 0 && !invalid) {
      onApply({ ...filters, albums: selectedAlbums, manual, ids: [...ids] });
    }
  }

  function backdrop(event: MouseEvent) {
    if (event.target !== dialog) {
      return;
    }
    const box = dialog.getBoundingClientRect();
    if (
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom
    ) {
      onClose();
    }
  }

  function photoTitle(item: SaverItem) {
    const kind = item.video ? $n5t('n5_pic_video') + ' · ' : '';
    return kind + (item.city ? item.city + ' · ' : '') + item.date + ' ' + item.time;
  }

  function itemCount(count: number) {
    return $n5t(count === 1 ? 'n5_range_item' : 'n5_items', { count });
  }

  onMount(() => {
    dialog.showModal();
    heading.focus();
    return () => dialog.close();
  });
</script>

{#snippet icon(name: keyof typeof icons, size: number)}
  <svg width={size} height={size} aria-hidden="true" viewBox="0 0 24 24"><path d={icons[name]} /></svg>
{/snippet}

{#snippet pagination(page: number, pages: number, label: string, go: (page: number) => void)}
  {#if pages > 1}
    <nav aria-label={label}>
      <button
        type="button"
        aria-label={$n5t('n5_range_previous_page')}
        onclick={() => go(page - 1)}
        disabled={page <= 1}
      >
        {@render icon('left', 18)}
      </button>
      <input
        type="number"
        min="1"
        max={pages}
        value={page}
        aria-label={$n5t('n5_range_page')}
        onchange={(event) => {
          const next = Math.min(pages, Math.max(1, Math.round(event.currentTarget.valueAsNumber) || page));
          event.currentTarget.value = String(next);
          go(next);
        }}
        onkeydown={(event) => {
          if (event.key === 'Enter') {
            event.currentTarget.blur();
          }
        }}
      />
      <span>/ {pages}</span>
      <button
        type="button"
        aria-label={$n5t('n5_range_next_page')}
        onclick={() => go(page + 1)}
        disabled={page >= pages}
      >
        {@render icon('right', 18)}
      </button>
    </nav>
  {/if}
{/snippet}

<svelte:window
  onkeydowncapture={(event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      event.preventDefault();
      onClose();
    } else if (event.target === document.body) {
      event.stopPropagation();
    }
  }}
/>

<dialog
  bind:this={dialog}
  aria-labelledby="range-title"
  class:filtering
  style:--date-offset={chinese ? '27px' : '44px'}
  data-n5-saver-range
  onkeydown={(event) => event.stopPropagation()}
  oncancel={(event) => {
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }}
  onclick={backdrop}
>
  <header class="rg-head">
    <h2 id="range-title" bind:this={heading} tabindex="-1">{$n5t('n5_saver_range')}</h2>
    <span>{$n5t('n5_range_shared')}</span>
    <button type="button" class="rg-close" aria-label={$n5t('n5_range_close')} onclick={onClose}>
      {@render icon('x', 17)}
    </button>
  </header>
  <div class="rg-body">
    <aside class="rg-side" aria-label={$n5t('n5_range_filters')}>
      <button type="button" class="rg-row" aria-pressed={all} onclick={reset}>
        {@render icon('images', 17)}
        {$n5t('n5_range_all_items')}
        <small>{items.length}</small>
      </button>
      {#if favorites}
        <button
          type="button"
          class="rg-row"
          aria-pressed={filters.favorites}
          onclick={() => updateFilters({ favorites: !filters.favorites })}
        >
          {@render icon('heart', 17)}
          {$n5t('n5_range_favorites')}
          <small>{favoriteCount}</small>
        </button>
      {/if}
      <div class="rg-media" role="group" aria-label={$n5t('n5_range_media_type')}>
        <button type="button" aria-pressed={!filters.media} onclick={() => updateFilters({ media: undefined })}>
          {$n5t('n5_range_all')}
        </button>
        <button
          type="button"
          aria-pressed={filters.media === 'photo'}
          onclick={() => updateFilters({ media: 'photo' })}
        >
          {$n5t('n5_nav_photos')}
        </button>
        <button
          type="button"
          aria-pressed={filters.media === 'video'}
          onclick={() => updateFilters({ media: 'video' })}
        >
          {$n5t('n5_nav_videos')}
        </button>
      </div>
      {#if albumList.length > 0}
        <div class="rg-section">
          <h3>{$n5t('n5_nav_albums')}</h3>
          <span>{$n5t('n5_range_multiple')}</span>
        </div>
        <div class="rg-albums">
          {#each albumList.slice((albumPage - 1) * albumsPerPage, albumPage * albumsPerPage) as album (album.id)}
            <button
              type="button"
              class="rg-row rg-album"
              title={album.name}
              aria-pressed={selectedAlbums.includes(album.id)}
              onclick={() => toggleAlbum(album.id)}
            >
              <img src={covers[album.id].src} alt="" loading="lazy" decoding="async" draggable="false" />
              <span>{album.name}</span>
              <small>{counts[album.id] ?? 0}</small>
              {#if selectedAlbums.includes(album.id)}
                {@render icon('check', 14)}
              {/if}
            </button>
          {/each}
        </div>
        {@render pagination(
          albumPage,
          Math.ceil(albumList.length / albumsPerPage),
          $n5t('n5_range_album_pages'),
          (page) => (albumPage = page),
        )}
      {/if}
      <div class="rg-section">
        <h3>{$n5t('n5_range_date_taken')}</h3>
        {#if filters.from || filters.to}
          <button type="button" class="rg-link" onclick={clearDates}>{$n5t('n5_range_clear_dates')}</button>
        {/if}
      </div>
      <div class="rg-dates">
        {#each dates as field (field)}
          <label>
            <span>{field === 'from' ? $n5t('n5_range_from') : $n5t('n5_range_to')}</span>
            <input
              type="date"
              value={filters[field]}
              aria-invalid={invalid}
              aria-label={field === 'from' ? $n5t('n5_range_start_date') : $n5t('n5_range_end_date')}
              onchange={(event) => updateFilters({ [field]: event.currentTarget.value })}
            />
            <span class="rg-dateText">
              {filters[field] === '' ? $n5t('n5_range_any') : filters[field].replaceAll('-', '.')}
            </span>
          </label>
        {/each}
      </div>
    </aside>
    <section class="rg-main">
      <div class="rg-tools" class:compact={!chinese || pool.length > 9999}>
        <button
          type="button"
          class="rg-mobile"
          aria-expanded={filtering}
          aria-pressed={!all}
          onclick={() => (filtering = !filtering)}
        >
          {@render icon('filters', 14)}
          {filtering ? $n5t('n5_done') : $n5t('n5_range_filter')}
        </button>
        <strong class="rg-count" aria-live="polite">
          <span>{$n5t('n5_range_selected')}</span>
          {$n5t('n5_range_selection', { selected: chosen.length, total: pool.length })}
        </strong>
        <button
          type="button"
          class="rg-link"
          aria-pressed={selectedOnly}
          disabled={!selectedOnly && chosen.length === 0}
          onclick={toggleSelected}
        >
          {selectedOnly ? $n5t('n5_range_show_all') : $n5t('n5_range_selected_only')}
        </button>
        <i></i>
        <button type="button" class="rg-link" disabled={chosen.length === pool.length} onclick={() => mark(pool, true)}>
          {$n5t('n5_range_select_all')}
        </button>
        <button type="button" class="rg-link" disabled={chosen.length === 0} onclick={() => mark(pool, false)}>
          {$n5t('n5_range_clear')}
        </button>
      </div>
      <div class="rg-gallery" bind:this={gallery} hidden={visible.length === 0}>
        {#each sections as group (group.photos[0].id)}
          <section>
            <button
              type="button"
              class="rg-group"
              aria-pressed={group.mixed ? 'mixed' : group.checked}
              title={group.checked ? $n5t('n5_range_deselect_group') : $n5t('n5_range_select_group')}
              onclick={() => mark(group.photos, !group.checked)}
            >
              <i>{@render icon(group.mixed ? 'minus' : 'check', 12)}</i>
              <b>{group.photos[0].date.replaceAll('-', '.')}</b>
              {#if group.photos[0].city}<span>{group.photos[0].city}</span>{/if}
              <small>{itemCount(group.photos.length)}</small>
            </button>
            <div class="rg-grid">
              {#each group.tiles as item (item.id)}
                <button
                  type="button"
                  class="rg-pic"
                  aria-pressed={isChosen(item)}
                  aria-label={photoTitle(item)}
                  title={photoTitle(item)}
                  onclick={() => mark([item], !isChosen(item))}
                >
                  <img src={item.src} alt="" loading="lazy" decoding="async" draggable="false" />
                  <i>{@render icon('check', 12)}</i>
                  {#if item.fav}<small>{@render icon('heart', 14)}</small>{/if}
                  {#if item.video}<span class="rg-video">{@render icon('video', 15)}</span>{/if}
                </button>
              {/each}
            </div>
          </section>
        {/each}
      </div>
      {#if visible.length > 0}
        {@render pagination(currentPage, pageCount, $n5t('n5_range_media_pages'), goToPage)}
      {:else}
        <div class="rg-empty">
          {@render icon('images', 30)}
          {#if invalid}
            <strong>{$n5t('n5_range_invalid_dates')}</strong>
            <button type="button" class="rg-link" onclick={clearDates}>{$n5t('n5_range_clear_dates')}</button>
          {:else if selectedOnly}
            <strong>{$n5t('n5_range_none_selected')}</strong>
            <button type="button" class="rg-link" onclick={toggleSelected}>{$n5t('n5_range_show_all')}</button>
          {:else}
            <strong>{$n5t('n5_range_no_matches')}</strong>
            <button type="button" class="rg-link" onclick={reset}>{$n5t('n5_range_reset_filters')}</button>
          {/if}
        </div>
      {/if}
    </section>
  </div>
  <footer class="rg-foot">
    <button type="button" class="rg-reset" disabled={all && chosen.length === items.length} onclick={reset}>
      {@render icon('reset', 15)}
      {$n5t('n5_range_reset')}
    </button>
    <span class="rg-note">
      {#if chosen.length > 0}
        {yearText} · {itemCount(chosen.length)}
      {:else}
        {$n5t('n5_range_require_selection')}
      {/if}
    </span>
    <button type="button" class="rg-cancel" onclick={onClose}>{$n5t('n5_range_cancel')}</button>
    <button type="button" class="rg-use" disabled={chosen.length === 0 || invalid} onclick={apply}>
      {$n5t('n5_range_apply')}
    </button>
  </footer>
</dialog>

<style>
  dialog {
    color-scheme: dark;
    font:
      13px/1.35 -apple-system,
      BlinkMacSystemFont,
      'Segoe UI',
      'PingFang SC',
      'Microsoft Yahei',
      sans-serif;
    user-select: none;
    --rg-line: #ffffff14;
    --rg-muted: #a4a6a6;
    --rg-accent: #f3bd6c;
    position: fixed;
    inset: 0;
    width: min(964px, 95vw);
    height: min(756px, 92dvh);
    max-height: none;
    max-width: none;
    margin: auto;
    padding: 0;
    color: #f7f6f3;
    background: #202122;
    border: 1px solid #ffffff1d;
    border-radius: 21px;
    box-shadow: 0 25px 100px #0009;
    overflow: hidden;
    font-variant-numeric: tabular-nums;
  }

  button {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex: none;
    gap: 8px;
    font: inherit;
    font-weight: 500;
    color: inherit;
    appearance: none;
    background: transparent;
    border: 0;
    cursor: pointer;
    padding: 0;
    white-space: nowrap;
    touch-action: manipulation;
    transition:
      background-color 0.22s,
      color 0.22s,
      transform 0.22s,
      opacity 0.22s;
  }
  button:focus-visible,
  nav input:focus-visible {
    outline: 2px solid var(--rg-accent);
    outline-offset: 2px;
  }
  button:active {
    transform: scale(0.95);
  }
  svg {
    display: block;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.8;
  }
  .rg-pic small svg {
    fill: currentColor;
    stroke-width: 1;
  }
  .rg-pic i svg,
  .rg-group i svg {
    stroke-width: 2.8;
  }
  .rg-album svg {
    stroke-width: 2.3;
  }
  .rg-album span,
  .rg-group span,
  .rg-head span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .rg-album img,
  .rg-group i,
  .rg-head h2 {
    flex: none;
  }
  .rg-group {
    max-width: 100%;
  }
  .rg-count {
    white-space: nowrap;
  }
  .rg-pic {
    width: 100%;
  }
  .rg-gallery[hidden] {
    display: none;
  }
  nav {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    font-size: 12px;
    color: var(--rg-muted);
  }
  .rg-main nav {
    border-top: 1px solid var(--rg-line);
  }
  nav button {
    width: 36px;
    height: 34px;
    color: #fff;
  }
  nav input {
    width: 5ch;
    border: 1px solid var(--rg-line);
    border-radius: 6px;
    background: #ffffff08;
    font: inherit;
    color: #fff;
    padding: 3px 0;
    text-align: center;
    appearance: textfield;
    user-select: text;
  }
  nav input::-webkit-inner-spin-button,
  nav input::-webkit-outer-spin-button {
    -webkit-appearance: none;
  }
  dialog[open] {
    display: flex;
    flex-direction: column;
    animation: rg-in 0.23s ease-out;
  }
  dialog::backdrop {
    background: #07080999;
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
  }
  @keyframes rg-in {
    from {
      opacity: 0;
      transform: scale(0.98) translateY(4px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }
  h2,
  h3,
  small {
    margin: 0;
    font: inherit;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .rg-head,
  .rg-foot,
  .rg-tools,
  .rg-section {
    display: flex;
    flex: none;
    align-items: center;
  }
  .rg-head {
    gap: 14px;
    padding: 0 23px 0 25px;
    height: 67px;
    border-bottom: 1px solid var(--rg-line);
  }
  h2 {
    font-weight: 590;
    font-size: 19px;
    letter-spacing: 0.03em;
  }
  .rg-head span {
    color: var(--rg-muted);
    font-size: 12px;
  }
  .rg-close {
    width: 33px;
    height: 33px;
    border-radius: 50%;
    background: #ffffff0b;
    color: #dcdcdc;
    margin-left: auto;
  }
  .rg-body {
    display: grid;
    grid-template-columns: 247px minmax(0, 1fr);
    min-height: 0;
    flex: 1;
  }
  .rg-side,
  .rg-gallery {
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: thin;
    scrollbar-color: #ffffff26 transparent;
  }
  .rg-side {
    border-right: 1px solid var(--rg-line);
    background: #1b1c1d;
    padding: 17px 13px;
  }
  .rg-row {
    justify-content: flex-start;
    gap: 11px;
    width: 100%;
    padding: 0 12px;
    height: 37px;
    font-weight: 460;
    border-radius: 9px;
    color: #e1e1df;
    letter-spacing: 0.015em;
  }
  .rg-row > svg {
    color: #c3c3c3;
  }
  .rg-row small {
    margin-left: auto;
    font-size: 12px;
    color: var(--rg-muted);
  }
  .rg-row + .rg-row {
    margin-top: 2px;
  }
  .rg-media {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 2px;
    margin: 10px 8px 0;
    padding: 3px;
    background: #ffffff08;
    border-radius: 9px;
  }
  .rg-media button {
    height: 30px;
    border-radius: 7px;
    color: #c3c3c3;
    font-size: 12px;
  }
  .rg-media button:hover {
    background: #ffffff0b;
  }
  .rg-media button[aria-pressed='true'],
  .rg-row[aria-pressed='true'] {
    color: var(--rg-accent);
    background: #f8b6501a;
    font-weight: 530;
  }
  .rg-row[aria-pressed='true'] svg,
  .rg-row[aria-pressed='true'] small {
    color: inherit;
  }
  .rg-section {
    height: 35px;
    margin: 15px 11px 5px;
    justify-content: space-between;
    border-top: 1px solid var(--rg-line);
    padding-top: 9px;
  }
  h3 {
    color: var(--rg-muted);
    font-size: 12px;
    letter-spacing: 0.025em;
    font-weight: 500;
  }
  .rg-section span {
    font-size: 11px;
    color: #939595;
  }
  .rg-album {
    padding-left: 9px;
  }
  .rg-album img {
    width: 27px;
    height: 27px;
    object-fit: cover;
    border-radius: 6px;
  }
  .rg-dates {
    display: grid;
    gap: 6px;
    margin: 9px 10px 2px;
  }
  .rg-dates label {
    display: flex;
    align-items: center;
    padding: 0 9px;
    gap: 12px;
    height: 34px;
    border-radius: 8px;
    background: #ffffff08;
    border: 1px solid #ffffff13;
    color: #acaeaf;
    font-size: 12px;
  }
  .rg-dates label:focus-within {
    border-color: #f1b862af;
  }
  .rg-dates input {
    color: #eaeae8;
    background: transparent;
    outline: none;
    font: inherit;
    border: none;
    min-width: 0;
    flex: 1;
    user-select: text;
  }
  .rg-dates input::-webkit-calendar-picker-indicator {
    cursor: pointer;
    opacity: 0.7;
  }
  .rg-dates input[aria-invalid='true'] {
    color: #f3aa92;
  }
  .rg-main {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
  }
  .rg-tools {
    padding: 0 24px;
    height: 54px;
    gap: 16px;
    border-bottom: 1px solid var(--rg-line);
  }
  .rg-tools i {
    width: 1px;
    height: 12px;
    background: #ffffff24;
  }
  .rg-count {
    margin-right: auto;
    font-weight: 530;
  }
  .rg-link {
    color: #c5c6c7;
    min-height: 30px;
    font-weight: 440;
    font-size: 12px;
  }
  .rg-link[aria-pressed='true'],
  .rg-mobile[aria-pressed='true'],
  .rg-empty button {
    color: var(--rg-accent);
  }
  .rg-gallery {
    padding: 0 24px 18px;
    flex: 1;
  }
  .rg-group {
    height: 48px;
    gap: 9px;
  }
  .rg-group span,
  .rg-group small {
    font-size: 12px;
    color: #cbcccc;
    font-weight: 440;
  }
  .rg-group small {
    font-size: 11px;
    color: #9a9b9c;
  }
  .rg-group b {
    font-size: 13px;
    font-weight: 570;
    letter-spacing: 0.01em;
  }
  .rg-group i,
  .rg-pic i {
    display: grid;
    place-items: center;
    border-radius: 50%;
    width: 19px;
    height: 19px;
    background: #15171955;
    border: 1px solid #ffffffb5;
    color: transparent;
    transition:
      background 0.14s,
      color 0.14s;
  }
  .rg-group i {
    width: 16px;
    height: 16px;
    border-radius: 5px;
    border-color: #ffffff50;
  }
  .rg-group[aria-pressed='true'] i,
  .rg-group[aria-pressed='mixed'] i,
  .rg-pic[aria-pressed='true'] i {
    color: #23190c;
    background: var(--rg-accent);
    border-color: transparent;
  }
  .rg-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 7px;
  }
  .rg-pic {
    display: block;
    aspect-ratio: 1.62;
    overflow: hidden;
    border-radius: 7px;
    background: #0b0c0d;
  }
  button.rg-pic:active {
    transform: scale(0.98);
  }
  .rg-pic img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
    transition:
      opacity 0.2s,
      transform 0.45s;
  }
  .rg-pic[aria-pressed='false'] img {
    opacity: 0.5;
  }
  .rg-pic i {
    position: absolute;
    right: 9px;
    top: 9px;
    box-shadow: 0 1px 5px #0003;
  }
  .rg-pic small {
    position: absolute;
    left: 10px;
    bottom: 9px;
    color: #fff;
    filter: drop-shadow(0 1px 3px #0005);
  }
  .rg-video {
    position: absolute;
    right: 7px;
    bottom: 7px;
    padding: 2px 4px;
    border-radius: 5px;
    color: #fff;
    background: #0008;
  }
  .rg-empty {
    display: flex;
    flex-direction: column;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: 10px;
  }
  .rg-empty > svg {
    color: #999b9c;
    width: 30px;
    height: 30px;
  }
  .rg-empty strong {
    font-weight: 480;
    color: #d9d9d8;
  }
  .rg-foot {
    border-top: 1px solid var(--rg-line);
    height: 70px;
    padding: 0 22px;
    gap: 11px;
  }
  .rg-foot button {
    border-radius: 19px;
    height: 36px;
    min-width: 76px;
  }
  .rg-foot .rg-reset {
    color: #c8c9c9;
    min-width: auto;
    margin-right: auto;
  }
  .rg-note {
    font-size: 12px;
    color: #b0b1b1;
    margin-right: 9px;
  }
  .rg-cancel {
    background: #ffffff0b;
    border: 1px solid #ffffff14;
  }
  .rg-use {
    padding: 0 22px;
    background: #f2b969;
    color: #261907;
    font-weight: 580;
  }
  .rg-mobile {
    display: none;
  }
  @media (hover: hover) {
    .rg-close:hover,
    .rg-row:not([aria-pressed='true']):hover,
    .rg-cancel:hover {
      background: #ffffff11;
    }
    .rg-pic:hover img {
      transform: scale(1.035);
    }
    .rg-link:not(:disabled):hover,
    .rg-reset:not(:disabled):hover {
      color: var(--rg-accent);
    }
    .rg-use:not(:disabled):hover {
      background: #ffcb7f;
    }
  }
  @media (max-width: 780px) {
    dialog {
      height: 94dvh;
      width: 96vw;
      border-radius: 17px;
    }
    .rg-head {
      height: 54px;
      padding: 0 13px 0 16px;
      gap: 9px;
    }
    .rg-head span {
      font-size: 11px;
    }
    h2 {
      font-size: 16px;
    }
    .rg-body {
      display: flex;
      position: relative;
    }
    .rg-side {
      display: none;
      border: 0;
      position: absolute;
      z-index: 1;
      inset: 47px 0 0;
    }
    .filtering .rg-side {
      display: block;
    }
    .filtering .rg-gallery,
    .filtering .rg-empty,
    .filtering .rg-main nav {
      visibility: hidden;
    }
    .rg-main {
      width: 100%;
    }
    .rg-mobile {
      display: inline-flex;
      gap: 5px;
      font-size: 12px;
      height: 34px;
    }
    .rg-tools {
      height: 47px;
      padding: 0 14px;
      gap: 10px;
    }
    .rg-count {
      font-size: 12px;
    }
    .rg-gallery {
      padding: 0 10px 10px;
    }
    .rg-group {
      height: 40px;
      gap: 7px;
    }
    .rg-grid {
      gap: 4px;
    }
    .rg-pic {
      aspect-ratio: 1.17;
      border-radius: 5px;
    }
    .rg-pic i {
      right: 5px;
      top: 5px;
      width: 16px;
      height: 16px;
    }
    .rg-pic small {
      left: 6px;
      bottom: 5px;
    }
    .rg-pic small svg {
      width: 11px;
      height: 11px;
    }
    .rg-foot {
      padding: 0 12px;
      gap: 7px;
      height: 58px;
    }
    .rg-foot button {
      min-width: 58px;
      font-size: 12px;
    }
    .rg-foot .rg-use {
      padding: 0 15px;
    }
    .rg-note {
      font-size: 11px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin: 0;
    }
    .rg-albums {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px;
    }
    .rg-album {
      font-size: 12px;
      gap: 6px;
      padding: 0 6px;
    }
    .rg-album + .rg-album {
      margin: 0;
    }
    .rg-album[aria-pressed='true'] small {
      display: none;
    }
    .rg-album[aria-pressed='true'] svg {
      margin-left: auto;
    }
  }
  @media (max-width: 480px) {
    .compact .rg-count span {
      display: none;
    }
    .rg-tools {
      padding: 0 10px;
      gap: 7px;
    }
    .compact i {
      display: none;
    }
  }
  @media (max-width: 420px) {
    .compact .rg-mobile svg {
      display: none;
    }
    .compact {
      gap: 5px;
    }
    .compact .rg-link,
    .compact .rg-mobile,
    .compact .rg-count {
      font-size: 11px;
    }
  }
  @media (max-width: 340px) {
    .rg-mobile svg,
    .rg-tools i {
      display: none;
    }
    .rg-tools {
      gap: 5px;
    }
    .compact .rg-count {
      letter-spacing: -0.4px;
    }
  }
  @media (max-width: 370px) {
    .rg-tools {
      padding: 0 7px;
    }
    .rg-head span {
      display: none;
    }
    .rg-albums {
      display: block;
    }
    .rg-note {
      display: none;
    }
  }
  h2:focus {
    outline: none;
  }
  .rg-dates label {
    position: relative;
  }
  .rg-dates label > span:first-child {
    width: calc(var(--date-offset, 27px) - 12px);
  }
  .rg-dateText {
    position: absolute;
    left: auto;
    margin-left: var(--date-offset, 27px);
    pointer-events: none;
    color: #e2e3e3;
  }
  .rg-dates input:not(:focus) {
    color: transparent;
  }
  .rg-dates input:focus + .rg-dateText {
    visibility: hidden;
  }
  .rg-dates input[aria-invalid='true'] + .rg-dateText {
    color: #f3aa92;
  }
  @media (max-height: 800px) and (min-width: 781px) {
    .rg-side {
      padding-top: 11px;
    }
    .rg-row {
      height: 33px;
    }
    .rg-row + .rg-row {
      margin-top: 1px;
    }
    .rg-section {
      margin-top: 8px;
      height: 30px;
      padding-top: 6px;
    }
    .rg-dates {
      margin-top: 5px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    dialog[open],
    button,
    .rg-group i,
    .rg-pic i,
    .rg-pic img {
      animation: none;
      transition: none;
    }
  }
</style>
