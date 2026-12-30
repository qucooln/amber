<script lang="ts">
  import { Route } from '#lib/route.ts';
  import { toastManager } from '@immich/ui';
  import { locale } from 'svelte-i18n';
  import { persisted } from 'svelte-persisted-store';
  import { SvelteURLSearchParams } from 'svelte/reactivity';
  import { get } from 'svelte/store';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { leafOf } from '../album-path.ts';
  import { FILTER_KEYS, filterFromParams } from '../footage/footage-filter.ts';
  import { n5t, type N5Message } from '../i18n.ts';
  import {
    createLibrarySet,
    loadRules,
    loadVocabulary,
    saveRules,
    type LibraryMark,
    type LibraryRule,
    type LibrarySetConditions,
  } from '../library/library-set.svelte.ts';
  import { MARK_LABEL } from '../library/marks.ts';
  import { conditionsOf, parseQuery } from '../search/photo-query.ts';
  import { openContextMenu } from './context-menu.svelte.ts';
  import {
    clearFilter,
    currentFilter,
    hasCamera,
    hasParam,
    hasWord,
    kindWord,
    setParam,
    showFilter,
    toggleCamera,
    toggleParam,
    toggleWord,
    type Kind,
  } from './lens-filter.svelte.ts';

  // n5: the lens bar on the left of the photos page (its d-left). Every lens is
  // something the photos can be looked at through, with when its photos were taken and how many; a click looks through
  // it on the photos page itself (lens-filter.svelte.ts), again takes it off. As the design: the library (all of
  // it: no lens; its button chooses which groups show, kept on this computer), the rule collections (searches kept:
  // its + keeps the conditions shown), the years, the kinds, the ratings and marks (culling, the stars,
  // favorites), the cameras, the places; a group looked through has its «clear». GET /api/n5/library/lenses,
  // server/src/n5/library.
  type Lens = { count: number; spark: number[] };
  type Lenses = {
    from: number;
    total: Lens;
    years?: (Lens & { year: number })[];
    types: (Lens & { key: Kind })[];
    cameras: (Lens & { label: string })[];
    places: (Lens & { label: string })[];
    albums?: (Lens & { id: string; name: string; thumb?: string | null })[];
    marks?: (Lens & { key: LibraryMark })[];
  };

  type Group = 'rules' | 'years' | 'types' | 'marks' | 'cameras' | 'places';
  const GROUPS: { key: Group; title: N5Message }[] = [
    { key: 'rules', title: 'n5_lensbar_rules' },
    { key: 'years', title: 'n5_lensbar_years' },
    { key: 'types', title: 'n5_ins_types' },
    { key: 'marks', title: 'n5_lensbar_marks' },
    { key: 'cameras', title: 'n5_lensbar_cameras' },
    { key: 'places', title: 'n5_ins_places' },
  ];
  // the groups hidden (a new group shows)
  const hidden = persisted<Group[]>('n5-lensbar-hidden', [], {});
  // n5: a group folded to its title (a click on it), kept on this computer
  const folded = persisted<Group[]>('n5-lensbar-folded', [], {});
  const isFolded = (group: Group) => $folded.includes(group);
  const toggleFold = (group: Group) =>
    folded.set(isFolded(group) ? $folded.filter((other) => other !== group) : [...$folded, group]);
  const showing = (group: Group) => !$hidden.includes(group);
  const pickGroups = (event: MouseEvent) => {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    openContextMenu(
      rect.left,
      rect.bottom + 4,
      GROUPS.map(({ key, title }) => ({
        label: $n5t(title),
        icon: showing(key) ? CHECK : '',
        onclick: () => hidden.set(showing(key) ? [...$hidden, key] : $hidden.filter((other) => other !== key)),
      })),
    );
  };

  let lenses = $state<Lenses>();
  // the server could not answer: said so, with a way to ask again (never a blank bar)
  let failed = $state(false);
  let attempt = $state(0);
  $effect(() => {
    void attempt;
    const controller = new AbortController();
    failed = false;
    fetch('/api/n5/library/lenses', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json() as Promise<Lenses>;
      })
      .then((value) => (lenses = value))
      .catch(() => {
        if (!controller.signal.aborted) {
          failed = true;
        }
      });
    return () => controller.abort();
  });

  const filter = $derived(currentFilter());
  const KIND_LABEL: Record<Kind, N5Message> = { photo: 'n5_ins_photo', live: 'n5_ins_live', video: 'n5_ins_video' };
  const number = (value: number) => value.toLocaleString($locale ?? undefined);
  // n5: the years as the other lenses (a row each: its twelve months), the latest five until more are asked
  // for (a year looked through further back shows anyway)
  const YEARS = 5;
  let allYears = $state(false);
  const shownYears = $derived.by(() => {
    const years = lenses?.years ?? [];
    return allYears ? years : years.filter((year, index) => index < YEARS || hasWord(filter, String(year.year)));
  });

  // ---- the rule collections: kept on the server, each counted as the photos page would show it
  let rules = $state<LibraryRule[]>([]);
  let ruleLenses = $state<Record<string, Lens>>({});
  $effect(() => {
    void loadRules()
      .then((loaded) => (rules = loaded))
      .catch(() => {});
  });
  // a rule's conditions, as the photos page reads its address (the videos' own filters: not counted here)
  const conditionsOfSearch = async (search: string): Promise<LibrarySetConditions | undefined> => {
    const params = new URLSearchParams(search);
    const kept = filterFromParams(params);
    if (FILTER_KEYS.some((key) => key !== 'camera' && key !== 'month' && kept[key].length > 0)) {
      return;
    }
    const vocabulary = await loadVocabulary();
    const searched = conditionsOf(
      parseQuery(kept.q, {
        places: vocabulary.places.map(({ name }) => name),
        people: vocabulary.people,
        cameras: lenses?.cameras.map(({ label }) => label) ?? [],
      }),
    );
    const albums = params.getAll('album');
    const marks = params.getAll('mark') as LibraryMark[];
    return {
      cameras: kept.camera.length > 0 ? kept.camera : searched.cameras,
      months: kept.month.length > 0 ? kept.month : undefined,
      when: searched.when,
      places: searched.places,
      people: searched.people,
      albums: albums.length > 0 ? albums : undefined,
      marks: marks.length > 0 ? marks : undefined,
      types: searched.types,
      text: searched.text,
      language: searched.text ? ($locale ?? undefined) : undefined,
    };
  };
  $effect(() => {
    const list = rules;
    if (!lenses) {
      return;
    }
    for (const rule of list) {
      if (Object.hasOwn(ruleLenses, rule.id)) {
        continue;
      }
      void conditionsOfSearch(rule.search)
        .then((conditions) => (conditions ? createLibrarySet(conditions) : undefined))
        .then((set) => {
          if (set) {
            ruleLenses = { ...ruleLenses, [rule.id]: { count: set.count, spark: set.spark } };
          }
        })
        .catch(() => {});
    }
  });
  const shownSearch = () => {
    const params = new SvelteURLSearchParams(page.url.searchParams.toString());
    params.delete('at');
    return params.toString();
  };
  // the conditions shown, by name: the search, the cameras, the albums, the marks
  const shownName = () => {
    const params = page.url.searchParams;
    const albumNames = params
      .getAll('album')
      .map((id) => lenses?.albums?.find((album) => album.id === id)?.name)
      .filter((name): name is string => !!name)
      .map((name) => leafOf(name));
    const marks = params.getAll('mark').map((mark) => get(n5t)(MARK_LABEL[mark as LibraryMark] ?? 'n5_clear'));
    return [filter.q.trim(), ...filter.camera, ...albumNames, ...marks].filter(Boolean).join(' · ');
  };
  const saveRule = async () => {
    const search = shownSearch();
    const name = shownName();
    if (!search || !name) {
      toastManager.primary($n5t('n5_lensbar_no_rule'));
      return;
    }
    const rule = { id: `r-${Date.now().toString(36)}`, name, search };
    rules = await saveRules([...rules, rule]);
    toastManager.primary($n5t('n5_lensbar_rule_saved', { name }));
  };
  const deleteRule = async (rule: LibraryRule) => {
    rules = await saveRules(rules.filter((other) => other.id !== rule.id));
  };
  const openRule = (rule: LibraryRule) =>
    void goto(`${Route.photos()}${rule.search ? `?${rule.search}` : ''}`, { replace: true });
  const ruleOn = (rule: LibraryRule) => shownSearch() === rule.search;

  // a group looked through, and its «clear»
  const yearsOn = $derived((lenses?.years ?? []).some(({ year }) => hasWord(filter, String(year))));
  const typesOn = $derived((lenses?.types ?? []).some(({ key }) => hasWord(filter, kindWord(key, $locale, filter))));
  const placesOn = $derived((lenses?.places ?? []).some(({ label }) => hasWord(filter, label)));
  const withoutWords = (words: string[]) => {
    let q = ` ${filter.q} `;
    for (const word of words) {
      q = q.replace(` ${word} `, ' ');
    }
    showFilter({ ...filter, q: q.replaceAll(/\s+/g, ' ').trim() });
  };
  const clearYears = () => withoutWords((lenses?.years ?? []).map(({ year }) => String(year)));
  const clearTypes = () => withoutWords((lenses?.types ?? []).map(({ key }) => kindWord(key, $locale, filter)));
  const clearPlaces = () => withoutWords((lenses?.places ?? []).map(({ label }) => label));
  const clearCameras = () => showFilter({ ...filter, camera: [] });

  // the design's spark: a bar a quarter, as tall and as strong as the quarter has photos
  const bars = (spark: number[]) => {
    const max = Math.max(1, ...spark);
    const w = 44 / Math.max(1, spark.length);
    return spark
      .map((value, index) => ({ value, index }))
      .filter(({ value }) => value > 0)
      .map(({ value, index }) => ({
        x: index * w,
        w: Math.max(0.8, w * 0.7),
        h: (value / max) * 13,
        opacity: 0.35 + 0.65 * (value / max),
      }));
  };

  const CHECK = 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z';
  const ICON = {
    library:
      '<path d="M13.56 20.86A9 9 0 1 0 10.44 20.86"/><path d="M13.33 17.34A5.5 5.5 0 1 0 10.67 17.34"/><circle cx="12" cy="12" r="1.9"/>',
    photo:
      '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3 3-2.5 4 3.5"/>',
    live: '<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="9" stroke-dasharray="1.6 2.2"/>',
    video: '<rect x="3.5" y="6" width="12.5" height="12" rx="2.5"/><path d="M16 10.5l4.5-2.5v8l-4.5-2.5z"/>',
    camera: '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3v10H4z"/><circle cx="12" cy="13.2" r="3.3"/>',
    year: '<rect x="4" y="5.5" width="16" height="14.5" rx="2.5"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    place:
      '<path d="M12 21s-6.5-5.8-6.5-11a6.5 6.5 0 0 1 13 0c0 5.2-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    rules: '<path d="M4 5h16l-6.2 7.4V19l-3.6-1.8v-4.8z"/>',
    pick: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
    reject: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M9 9l6 6M15 9l-6 6"/>',
    none: '<circle cx="12" cy="12" r="8.5"/><path d="M8.3 12.2l2.6 2.6 4.9-5.3"/>',
    star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6-5.1-2.7-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>',
    fav: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    facet: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  };
  const MARK_ICON: Record<LibraryMark, string> = {
    pick: ICON.pick,
    reject: ICON.reject,
    none: ICON.none,
    r5: ICON.star,
    r4: ICON.star,
    fav: ICON.fav,
  };
</script>

{#snippet svg(icon: string)}
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <!-- eslint-disable-next-line svelte/no-at-html-tags -->
    {@html icon}
  </svg>
{/snippet}

{#snippet lens(
  icon: string,
  name: string,
  item: Lens | undefined,
  on: boolean,
  onclick: () => void,
  key: string,
  drop?: 'favorites',
)}
  <button
    type="button"
    class="fr"
    class:on
    class:zero={item?.count === 0}
    aria-pressed={on}
    {onclick}
    title={name}
    data-n5-lens-row={key}
    data-n5-drop={drop}
  >
    <span class="ic">{@render svg(icon)}</span>
    <span class="nm">{name}</span>
    <svg class="spark" viewBox="0 0 44 14" aria-hidden="true">
      {#each bars(item?.spark ?? []) as bar (bar.x)}
        <rect x={bar.x} y={14 - bar.h} width={bar.w} height={bar.h} fill="currentColor" opacity={bar.opacity} />
      {/each}
    </svg>
    <span class="ct">{item ? number(item.count) : ''}</span>
  </button>
{/snippet}

{#snippet fold(key: Group, title: string)}
  <button
    type="button"
    class="fold"
    class:shut={isFolded(key)}
    aria-expanded={!isFolded(key)}
    onclick={() => toggleFold(key)}
    data-n5-lens-fold={key}
  >
    {title}
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" /></svg>
  </button>
{/snippet}

{#snippet head(key: Group, title: string, on: boolean, clear: () => void)}
  <h4>
    {@render fold(key, title)}
    {#if on}
      <button type="button" onclick={clear} data-n5-lens-clear>{$n5t('n5_clear')}</button>
    {/if}
  </h4>
{/snippet}

<nav class="n5-lensbar" aria-label={$n5t('n5_lensbar_label')} data-n5-lensbar>
  {#if !lenses && failed}
    <div class="lg" data-n5-lensbar-failed>
      <h4>{$n5t('n5_lensbar_library')}</h4>
      <button type="button" class="more" onclick={() => attempt++}>
        {$n5t('n5_lensbar_failed')} · {$n5t('n5_import_retry')}
      </button>
    </div>
  {/if}
  {#if !lenses && !failed}
    <!-- still asked for: the rows' places, not a blank bar -->
    <div class="lg" aria-busy="true" aria-label={$n5t('n5_lensbar_loading')} data-n5-lensbar-loading>
      <h4>{$n5t('n5_lensbar_library')}</h4>
      {#each [72, 56, 64, 48, 60, 40] as width, index (index)}
        <div class="fr ghost"><i></i><i style:width="{width}%"></i><i></i><i></i></div>
      {/each}
    </div>
  {/if}
  {#if lenses}
    <div class="lg">
      <h4>
        {$n5t('n5_lensbar_library')}
        <button
          type="button"
          class="hb"
          onclick={pickGroups}
          aria-label={$n5t('n5_lensbar_groups')}
          title={$n5t('n5_lensbar_groups')}
          data-n5-lensbar-choose
        >
          {@render svg(ICON.facet)}
        </button>
      </h4>
      {@render lens(ICON.library, $n5t('n5_lensbar_all'), lenses.total, false, clearFilter, 'all')}
    </div>
    {#if showing('rules')}
      <div class="lg" class:folded={isFolded('rules')} data-n5-lens-rules>
        <h4>
          {@render fold('rules', $n5t('n5_lensbar_rules'))}
          <button
            type="button"
            class="hb"
            onclick={saveRule}
            aria-label={$n5t('n5_lensbar_save_rule')}
            title={$n5t('n5_lensbar_save_rule')}
            data-n5-rule-save
          >
            {@render svg(ICON.plus)}
          </button>
        </h4>
        {#each rules as rule (rule.id)}
          <div class="rule">
            {@render lens(
              ICON.rules,
              rule.name,
              ruleLenses[rule.id],
              ruleOn(rule),
              () => openRule(rule),
              `rule:${rule.id}`,
            )}
            <button
              type="button"
              class="del"
              aria-label="{$n5t('n5_delete_rule')} {rule.name}"
              title={$n5t('n5_delete_rule')}
              onclick={() => deleteRule(rule)}
            >
              ×
            </button>
          </div>
        {/each}
      </div>
    {/if}
    {#if showing('years') && (lenses.years?.length ?? 0) > 0}
      {const years = $derived(lenses.years ?? [])}
      <div class="lg" class:folded={isFolded('years')} data-n5-lens-years>
        {@render head('years', $n5t('n5_lensbar_years'), yearsOn, clearYears)}
        {#each shownYears as year (year.year)}
          {@render lens(
            ICON.year,
            String(year.year),
            year,
            hasWord(filter, String(year.year)),
            () => toggleWord(String(year.year)),
            `year:${year.year}`,
          )}
        {/each}
        {#if years.length > YEARS}
          <button type="button" class="more" onclick={() => (allYears = !allYears)} data-n5-lens-more-years>
            {allYears ? $n5t('n5_lensbar_less') : $n5t('n5_lensbar_more', { count: years.length - YEARS })}
          </button>
        {/if}
      </div>
    {/if}
    {#if showing('types') && lenses.types.length > 0}
      <div class="lg" class:folded={isFolded('types')}>
        {@render head('types', $n5t('n5_ins_types'), typesOn, clearTypes)}
        {#each lenses.types as type (type.key)}
          {@render lens(
            ICON[type.key],
            $n5t(KIND_LABEL[type.key]),
            type,
            hasWord(filter, kindWord(type.key, $locale, filter)),
            () => toggleWord(kindWord(type.key, $locale, filter)),
            `type:${type.key}`,
          )}
        {/each}
      </div>
    {/if}
    {#if showing('marks') && lenses.marks}
      {const marksOn = $derived(page.url.searchParams.getAll('mark').length > 0)}
      <div class="lg" data-n5-lens-marks class:folded={isFolded('marks')}>
        {@render head('marks', $n5t('n5_lensbar_marks'), marksOn, () => setParam('mark', []))}
        {#each lenses.marks as mark (mark.key)}
          {@render lens(
            MARK_ICON[mark.key],
            $n5t(MARK_LABEL[mark.key]),
            mark,
            hasParam('mark', mark.key),
            () => toggleParam('mark', mark.key),
            `mark:${mark.key}`,
            // photos dragged here are favorites (desk/photo-drag.ts), as onto the directory's «favorites»
            mark.key === 'fav' ? 'favorites' : undefined,
          )}
        {/each}
      </div>
    {/if}
    {#if showing('cameras') && lenses.cameras.length > 0}
      <div class="lg" class:folded={isFolded('cameras')}>
        {@render head('cameras', $n5t('n5_lensbar_cameras'), filter.camera.length > 0, clearCameras)}
        {#each lenses.cameras as camera (camera.label)}
          {@render lens(
            ICON.camera,
            camera.label,
            camera,
            hasCamera(filter, camera.label),
            () => toggleCamera(camera.label),
            `camera:${camera.label}`,
          )}
        {/each}
      </div>
    {/if}
    {#if showing('places') && lenses.places.length > 0}
      <div class="lg" class:folded={isFolded('places')}>
        {@render head('places', $n5t('n5_ins_places'), placesOn, clearPlaces)}
        {#each lenses.places as place (place.label)}
          {@render lens(
            ICON.place,
            place.label,
            place,
            hasWord(filter, place.label),
            () => toggleWord(place.label),
            `place:${place.label}`,
          )}
        {/each}
      </div>
    {/if}
  {/if}
</nav>

<style>
  .n5-lensbar {
    position: relative;
    margin-top: 6px;
    container-type: inline-size;
  }
  .lg {
    padding: 6px 0 8px;
  }
  h4 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0;
    padding: 4px 16px 6px;
    font-size: 11px;
    font-weight: 650;
    letter-spacing: 0.06em;
    color: var(--n5-faint);
  }
  /* a group folded: its title only */
  .lg.folded > :not(h4) {
    display: none;
  }
  .lg.folded {
    padding-bottom: 2px;
  }
  h4 .fold {
    display: flex;
    gap: 2px;
    align-items: center;
    font-weight: 650;
    letter-spacing: 0.06em;
  }
  h4 .fold svg {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    opacity: 0;
    transition:
      transform 120ms,
      opacity 120ms;
  }
  h4:hover .fold svg,
  h4 .fold.shut svg {
    opacity: 1;
  }
  h4 .fold.shut svg {
    transform: rotate(-90deg);
  }
  h4 button {
    font-size: 11px;
    letter-spacing: 0;
    color: var(--n5-faint);
  }
  h4 button:hover {
    color: var(--n5-fg);
  }
  h4 .hb {
    display: grid;
    place-items: center;
    width: 20px;
    height: 20px;
    margin: -3px -4px -3px 0;
    border-radius: 5px;
  }
  h4 .hb svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.7;
    stroke-linecap: round;
  }
  .fr {
    position: relative;
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr) 44px minmax(32px, max-content);
    gap: 8px;
    align-items: center;
    width: 100%;
    height: 31px;
    border-radius: var(--n5-radius, 8px);
    padding: 0 12px;
    font-size: 12.5px;
    text-align: left;
    color: var(--n5-fg);
  }
  .fr:hover {
    background: color-mix(in srgb, var(--n5-fg) 5%, transparent);
  }
  .fr.zero {
    opacity: 0.38;
  }
  .ic {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    color: var(--n5-faint);
  }
  .ic svg {
    width: 15px;
    height: 15px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    stroke-linejoin: round;
  }
  .nm {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .ct {
    font-size: 11.5px;
    text-align: right;
    color: var(--n5-muted);
    font-variant-numeric: tabular-nums;
  }
  .spark {
    display: block;
    width: 100%;
    height: 14px;
    color: var(--n5-muted);
  }
  @container (width < 244px) {
    h4 {
      padding-inline: 12px;
    }
    .fr {
      grid-template-columns: 18px minmax(0, 1fr) 34px minmax(28px, max-content);
      gap: 5px;
      padding-inline: 8px;
    }
  }
  @container (width < 200px) {
    .fr {
      grid-template-columns: 18px minmax(0, 1fr) 24px minmax(24px, max-content);
      gap: 4px;
      padding-inline: 6px;
    }
  }
  .fr.on {
    background: var(--n5-accent-bg);
  }
  .fr.on .ic {
    color: var(--n5-accent);
  }
  .fr.on .nm {
    font-weight: 650;
    color: var(--n5-fg);
  }
  .rule {
    position: relative;
  }
  .rule .del {
    position: absolute;
    top: 4px;
    right: 6px;
    display: none;
    width: 20px;
    height: 20px;
    border-radius: 5px;
    background: var(--n5-bg, #fff);
    font-size: 14px;
    line-height: 1;
    color: var(--n5-faint);
  }
  .rule:hover .del {
    display: block;
  }
  .rule .del:hover {
    color: var(--n5-fg);
  }
  .ghost i {
    display: block;
    height: 9px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--n5-fg) 7%, transparent);
    animation: n5-ghost 1.4s ease-in-out infinite alternate;
  }
  .ghost i:first-child {
    width: 14px;
    height: 14px;
  }
  .ghost:hover {
    background: none;
  }
  @media (prefers-reduced-motion: reduce) {
    .ghost i {
      animation: none;
    }
  }
  @keyframes n5-ghost {
    to {
      opacity: 0.45;
    }
  }
  .more {
    width: 100%;
    height: 24px;
    padding: 0 16px 0 42px;
    font-size: 11.5px;
    text-align: left;
    color: var(--n5-faint);
  }
  .more:hover {
    color: var(--n5-fg);
  }
</style>
