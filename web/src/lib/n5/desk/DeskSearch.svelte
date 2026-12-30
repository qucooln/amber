<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { Route } from '#lib/route.ts';
  import { mdiClose, mdiMagnify, mdiTune } from '@mdi/js';
  import { onMount, untrack } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { emptyFilter, type FootageFilter } from '../footage/footage-filter.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import { libraryFilter } from '../library/library-filter.svelte.ts';
  import { loadVocabulary, type LibrarySetField, type LibraryVocabulary } from '../library/library-set.svelte.ts';
  import { PHOTO_FILTERS, panelChip, photoFilterParams } from '../search/photo-filters.ts';
  import { parseQuery, queryWithout, type QueryChip, type QueryChipKind } from '../search/photo-query.ts';
  import { rememberSearch } from '../search/recent-searches.ts';
  import { userSettings } from '../settings/user-settings.svelte.ts';
  import { desktopKey } from '../shell/desktop-key.ts';
  import DeskCommands from './DeskCommands.svelte';
  import DeskFilters from './DeskFilters.svelte';
  import DeskSearchHelp from './DeskSearchHelp.svelte';
  import { currentFilter, hasParam, showFilter } from './lens-filter.svelte.ts';

  // n5: one line in the top bar searches the photos in place: as it is
  // typed it is read into capsules (where, when, who, camera, kind, what is in them: the phone's search,
  // search/photo-query.ts), each with its × to take it off, and the photos page filters by it (its address' q). From
  // another page, Enter opens the photos with it. ⌘K, ⌘F or / goes to it; Esc leaves it. The button at the end opens filters in place.
  const onPhotos = $derived(page.url.pathname === Route.photos());
  // what is searched by shows once: as capsules (query), and the line (text) holds only what is being typed after
  // them; Enter or leaving the line turns it into capsules too
  let query = $state(page.url.pathname === Route.photos() ? (page.url.searchParams.get('q') ?? '') : '');
  let text = $state('');
  let input = $state<HTMLInputElement>();
  let focused = $state(false);
  let mode = $state<'search' | 'filters'>();
  const expanded = $derived(mode !== undefined);
  const joined = (...parts: string[]) =>
    parts
      .map((part) => part.trim())
      .filter(Boolean)
      .join(' ');
  const isCommand = $derived(/^[>＞]/.test(text.trimStart()));
  const whole = $derived(joined(query, isCommand ? '' : text));

  // the address changed elsewhere (a lens, the inspector, back): the capsules follow
  $effect(() => {
    const q = onPhotos ? (page.url.searchParams.get('q') ?? '') : '';
    untrack(() => {
      if (!focused && q !== query) {
        query = q;
        text = '';
      }
    });
  });

  let vocabulary = $state<LibraryVocabulary>();
  $effect(() => {
    if (!vocabulary && (focused || whole || expanded)) {
      void loadVocabulary().then((loaded) => (vocabulary = loaded));
    }
  });
  const vocabularyForQuery = $derived({
    places: vocabulary?.places.map(({ name }) => name) ?? [],
    people: vocabulary?.people ?? [],
    cameras: onPhotos ? (libraryFilter.desktop?.facets?.camera.map(({ value }) => value) ?? []) : [],
  });
  const chips = $derived(query.trim() ? parseQuery(query, vocabularyForQuery) : []);
  const draftChips = $derived(text.trim() && expanded ? parseQuery(whole, vocabularyForQuery) : chips);

  const KIND: Record<QueryChipKind, N5Message> = {
    place: 'n5_q_where',
    when: 'n5_q_when',
    person: 'n5_q_who',
    camera: 'n5_q_camera',
    type: 'n5_q_type',
    text: 'n5_q_what',
  };
  const chipLabel = (chip: QueryChip) => {
    switch (chip.kind) {
      case 'person': {
        return chip.name;
      }
      case 'place': {
        return chip.name;
      }
      default: {
        return chip.text;
      }
    }
  };

  const panelId = $props.id();
  let panel: HTMLDivElement;
  let form: HTMLFormElement;
  let trigger: HTMLButtonElement;
  let filters: DeskFilters | undefined = $state();
  let commands: DeskCommands | undefined = $state();
  const filter = $derived(onPhotos ? currentFilter() : emptyFilter());
  const favorite = $derived(onPhotos && hasParam('mark', 'fav'));
  const places = $derived([...new Set(vocabulary?.places.map(({ name }) => name))].slice(0, 3));
  const filterCount = $derived(
    PHOTO_FILTERS.reduce((count, key) => count + filter[key].length, 0) +
      (userSettings.value.lensPhotos
        ? draftChips.filter((chip) => panelChip(chip, places)).length + Number(favorite)
        : 0),
  );
  const filterLabel = $derived(
    filterCount ? $n5t('n5_search_conditions', { count: filterCount }) : $n5t('n5_desk_search_more'),
  );

  const open = (next: 'search' | 'filters') => {
    if (next === 'filters' && isCommand) text = '';
    if (next === 'search') filters?.collapse();
    mode = next;
    if (!panel.matches(':popover-open')) panel.showPopover();
    panel.scrollTop = 0;
  };
  const close = (restore = false) => {
    if (isCommand) text = '';
    mode = undefined;
    panel.hidePopover();
    if (restore) trigger.focus({ preventScroll: true });
  };

  const apply = (value: string) => {
    if (onPhotos && value.trim() !== currentFilter().q) {
      showFilter({ ...currentFilter(), q: value.trim() });
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const onInput = (event: Event) => {
    const target = event.currentTarget as HTMLInputElement;
    text = target.value;
    clearTimeout(timer);
    if (!expanded || mode !== 'search') open('search');
    if (!isCommand && !(event instanceof InputEvent && event.isComposing)) {
      timer = setTimeout(() => apply(whole), 400);
    }
  };
  const commit = () => {
    clearTimeout(timer);
    timer = undefined;
    query = whole;
    text = '';
  };
  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    if (isCommand) return;
    commit();
    rememberSearch(query);
    close();
    input?.blur();
    if (onPhotos) {
      apply(query);
    } else if (query) {
      void goto(`${Route.photos()}?${new URLSearchParams({ q: query }).toString()}`);
    }
  };
  const remove = (chip: QueryChip) => {
    query = queryWithout(chips, chip);
    clearTimeout(timer);
    apply(whole);
  };
  const clear = () => {
    clearTimeout(timer);
    if (!isCommand) {
      query = '';
      apply('');
    }
    text = '';
    input?.focus();
    open('search');
  };
  const onKey = (event: KeyboardEvent) => {
    if (event.isComposing) return;
    if (isCommand && ['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) {
      event.preventDefault();
      commands?.navigate(event);
    } else if (event.key === 'Backspace' && !text && chips.length > 0 && input?.selectionStart === 0) {
      event.preventDefault();
      remove(chips.at(-1)!);
    } else if (event.key === 'ArrowDown' && !isCommand) {
      event.preventDefault();
      open('search');
      panel
        .querySelector<HTMLButtonElement>(
          ':scope [data-n5-desk-recent] button, :scope [data-n5-desk-kind], :scope [data-n5-filter]',
        )
        ?.focus();
    }
  };
  const onBlur = () => {
    focused = false;
    if (!isCommand && onPhotos && (text.trim() || timer !== undefined)) {
      clearTimeout(timer);
      timer = undefined;
      if (text.trim()) {
        commit();
        rememberSearch(query);
      }
      apply(query);
    }
  };

  const changeFilters = (next: FootageFilter, fav = favorite, relax?: LibrarySetField) => {
    clearTimeout(timer);
    query = next.q;
    text = '';
    const params = photoFilterParams(next, fav, onPhotos ? page.url.searchParams : new URLSearchParams(), relax);
    const search = params.toString();
    if (onPhotos) assetMultiSelectManager.clear();
    void goto(`${Route.photos()}${search ? `?${search}` : ''}`, { replace: onPhotos, reset: !onPhotos });
  };
  const recall = (entry: string) => {
    rememberSearch(entry);
    changeFilters({ ...filter, q: entry });
    input?.focus();
  };
  const enterCommands = () => {
    clearTimeout(timer);
    text = '>';
    input?.focus();
  };

  // The palette listens at document.body, so claim these keys on the way down,
  // only while this desktop header is visible and there is no modal above it.
  const onWindowKey = (event: KeyboardEvent) => {
    if (event.isComposing || event.defaultPrevented) return;
    if (expanded && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (isCommand) {
        text = '';
        input?.focus();
      } else if (!filters?.collapse(true)) {
        const fromInput = document.activeElement === input;
        close(!fromInput);
        input?.blur();
      }
      return;
    }
    const typing = event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable]');
    const modifier = event.metaKey || event.ctrlKey;
    const shortcut = modifier && ['k', 'f'].includes(event.key.toLowerCase());
    const slash = event.key === '/' && !typing && !modifier;
    if (
      (!shortcut && !slash) ||
      event.shiftKey ||
      event.altKey ||
      form.getClientRects().length === 0 ||
      !desktopKey(event)
    )
      return;
    event.preventDefault();
    event.stopPropagation();
    if (isCommand) text = '';
    input?.focus({ preventScroll: true });
    input?.select();
    open('search');
  };
  onMount(() => {
    const outside = (event: Event) => {
      if (expanded && event.target instanceof Node && !form.contains(event.target)) close();
    };
    const options = { capture: true };
    addEventListener('keydown', onWindowKey, options);
    document.addEventListener('pointerdown', outside, options);
    document.addEventListener('focusin', outside, options);
    return () => {
      clearTimeout(timer);
      removeEventListener('keydown', onWindowKey, options);
      document.removeEventListener('pointerdown', outside, options);
      document.removeEventListener('focusin', outside, options);
    };
  });
  // Keep the panel on screen even when the search field is narrow or the sidebar is resized.
  $effect(() => {
    if (!expanded) {
      return;
    }
    const place = () => {
      const rect = form.getBoundingClientRect();
      if (!rect.width) {
        close();
        return;
      }
      panel.style.width = `${Math.max(528, rect.width)}px`;
      panel.style.top = `${rect.bottom + 8}px`;
      panel.style.left = `${Math.max(10, Math.min(rect.right - panel.offsetWidth, window.innerWidth - panel.offsetWidth - 10))}px`;
      panel.style.maxHeight = `${window.innerHeight - rect.bottom - 20}px`;
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(form);
    observer.observe(form.closest('header') ?? form);
    observer.observe(document.documentElement);
    return () => observer.disconnect();
  });
</script>

<form
  bind:this={form}
  class={[
    'flex h-[34px] w-full min-w-0 items-center gap-1.5 rounded-(--n5-radius) bg-n5-fg/6 ps-2.5 pe-1.5 text-[13px] text-n5-fg',
    focused && 'shadow-[0_0_0_1.5px_var(--n5-accent)]',
  ]}
  role="search"
  onsubmit={submit}
  data-n5-desk-search
>
  <DeskIcon icon={mdiMagnify} size="17" class="shrink-0 text-n5-muted" />
  {#if chips.length > 0}
    <div
      style:max-width="min(65%, max(0px, 100% - 124px))"
      class="flex shrink-0 scrollbar-hidden items-center gap-1 overflow-x-auto"
      data-n5-desk-chips
    >
      {#each chips as chip, index (index)}
        <span
          class="flex h-6 shrink-0 items-center gap-1 rounded-md bg-n5-surface ps-[7px] pe-1 text-[12px] whitespace-nowrap text-n5-fg shadow-[inset_0_0_0_0.5px_var(--n5-line)]"
          data-n5-desk-chip={chip.kind}
        >
          <span class="text-[11px] text-n5-faint">{$n5t(KIND[chip.kind])}</span>
          {chipLabel(chip)}
          <button
            type="button"
            class="grid size-[18px] place-items-center rounded-sm text-n5-faint hover:bg-n5-fg/10 hover:text-n5-fg"
            aria-label="{$n5t('n5_clear')} {chipLabel(chip)}"
            onmousedown={(event) => event.preventDefault()}
            onclick={() => remove(chip)}
          >
            <DeskIcon icon={mdiClose} size="12" />
          </button>
        </span>
      {/each}
    </div>
  {/if}
  <input
    bind:this={input}
    bind:value={text}
    oninput={onInput}
    onfocus={() => {
      focused = true;
      open('search');
    }}
    onclick={() => open('search')}
    aria-expanded={expanded}
    aria-haspopup="dialog"
    aria-controls={panelId}
    role="combobox"
    onblur={onBlur}
    onkeydown={onKey}
    type="text"
    class="h-[30px] min-w-0 flex-1 bg-transparent outline-none placeholder:text-n5-faint"
    placeholder={chips.length > 0 ? '' : $n5t('n5_desk_search_ph')}
    aria-label={$n5t('n5_desk_search')}
    autocomplete="off"
    spellcheck="false"
  />
  {#if whole || isCommand}
    <button
      type="button"
      class="grid size-7 shrink-0 place-items-center rounded-md text-n5-muted hover:bg-n5-fg/8 hover:text-n5-fg"
      aria-label={$n5t('n5_clear')}
      onclick={clear}
    >
      <DeskIcon icon={mdiClose} size="15" />
    </button>
  {:else}
    <kbd class="me-1 rounded-sm bg-n5-fg/8 px-1.5 py-0.5 font-mono text-[10px] text-n5-muted">
      {navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K'}
    </kbd>
  {/if}
  <button
    bind:this={trigger}
    type="button"
    onclick={() => (mode === 'filters' ? close(true) : open('filters'))}
    class={[
      'flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 rounded-md px-1 transition-colors',
      expanded || filterCount
        ? 'bg-n5-accent-bg text-(--n5-nav-active)'
        : 'text-n5-muted hover:bg-n5-fg/8 hover:text-n5-fg',
    ]}
    data-n5-desk-filter-toggle
    title={filterLabel}
    aria-label={filterLabel}
    aria-haspopup="dialog"
    aria-expanded={expanded}
    aria-controls={panelId}
  >
    <DeskIcon icon={mdiTune} size="16" />
    {#if filterCount > 0}
      <span class="pe-0.5 text-[12px] font-semibold tabular-nums" data-n5-desk-filter-count>{filterCount}</span>
    {/if}
  </button>
  <div
    bind:this={panel}
    id={panelId}
    popover="manual"
    role="dialog"
    aria-label={$n5t('n5_search_filters')}
    class="fixed inset-auto m-0 w-[528px] max-w-[calc(100vw-20px)] overflow-y-auto overscroll-contain rounded-xl border border-n5-line bg-n5-bg p-0 text-[13px] text-n5-fg shadow-[0_10px_36px_#15110921,0_2px_6px_#1511090a]"
    data-n5-desk-filters
  >
    {#if expanded && isCommand}
      <DeskCommands bind:this={commands} query={text.trimStart().slice(1)} onClose={() => close(true)} />
    {:else if expanded}
      {#if mode === 'search'}
        <DeskSearchHelp
          filter={{ ...filter, q: whole }}
          chips={draftChips}
          {onPhotos}
          pending={whole !== filter.q}
          onRecall={recall}
          onRelax={(next, field) => changeFilters(next, favorite, field)}
          onCommand={enterCommands}
        />
      {/if}
      <DeskFilters
        bind:this={filters}
        {onPhotos}
        {favorite}
        {filterCount}
        chips={draftChips}
        {places}
        filter={{ ...filter, q: whole }}
        onChange={changeFilters}
        onClose={() => close(true)}
      />
    {/if}
  </div>
</form>

<style>
  @container topbar (width < 45rem) {
    kbd {
      display: none;
    }
  }
</style>
