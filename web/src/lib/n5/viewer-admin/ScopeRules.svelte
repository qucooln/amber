<script lang="ts">
  import { n5t, type N5Message } from '#lib/n5/i18n.ts';
  import { daylightIcons } from '#lib/n5/theme/daylight-icons.ts';
  import {
    excludePhonePhotos,
    fields,
    kinds,
    maxRules,
    maxValueLength,
    validFilter,
    validRule,
    type Facets,
    type Field,
    type Filter,
    type Rule,
  } from '#lib/n5/viewer-admin/policy.ts';

  let {
    filter,
    facets,
    onChange,
  }: { filter: Filter; facets?: Facets; onChange: (next: Filter, preset?: boolean) => void } = $props();
  const fieldNames: Record<Field, N5Message> = {
    kind: 'n5_va_rule_kind',
    make: 'n5_va_rule_make',
    model: 'n5_va_rule_model',
    lens: 'n5_ins_lens',
    city: 'n5_va_rule_city',
    country: 'n5_va_rule_country',
    filename: 'n5_va_rule_filename',
    from: 'n5_va_rule_from',
    to: 'n5_va_rule_to',
    rating: 'n5_va_rule_rating',
  };
  const kindNames: Record<(typeof kinds)[number], N5Message> = {
    iphone: 'n5_va_rule_iphone',
    screenshot: 'n5_va_rule_screenshot',
    image: 'n5_nav_photos',
    video: 'n5_nav_videos',
    favorite: 'n5_nav_favorites',
    noCamera: 'n5_info_no_camera',
    noLocation: 'n5_va_rule_noLocation',
  };
  const deny = $derived(filter.mode === 'deny');
  const detected = $derived(filter.rules.some((r) => r.field === 'kind' && ['iphone', 'screenshot'].includes(r.value)));
  const bothDates = $derived(
    filter.rules.some((r) => r.field === 'from') && filter.rules.some((r) => r.field === 'to'),
  );

  function replace(index: number, rule?: Rule) {
    const rules = [...filter.rules];
    if (rule) rules[index] = rule;
    else rules.splice(index, 1);
    onChange({ ...filter, rules });
  }
</script>

<div class="scope-head">
  <h2>{$n5t('n5_va_scope')}</h2>
  <div class="segmented">
    {#each ['allow', 'deny'] as mode (mode)}
      <button
        type="button"
        aria-pressed={filter.mode === mode}
        onclick={() => {
          if (filter.mode !== mode) onChange({ mode: mode === 'allow' ? 'allow' : 'deny', match: 'any', rules: [] });
        }}
      >
        {$n5t(mode === 'allow' ? 'n5_va_allowlist' : 'n5_va_denylist')}
      </button>
    {/each}
  </div>
</div>
<p class:emphasis={deny}>{$n5t(deny ? 'n5_va_deny_help' : 'n5_va_allow_help')}</p>
<button type="button" class="quick" onclick={() => onChange(excludePhonePhotos(), true)}>
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d={daylightIcons['sliders-horizontal']} /></svg>
  {$n5t('n5_va_exclude_phone')}
</button>
{#if filter.rules.length > 1}
  <div class="segmented">
    <button type="button" aria-pressed={filter.match === 'any'} onclick={() => onChange({ ...filter, match: 'any' })}>
      {$n5t(deny ? 'n5_va_deny_any' : 'n5_va_rule_any')}
    </button>
    <button type="button" aria-pressed={filter.match === 'all'} onclick={() => onChange({ ...filter, match: 'all' })}>
      {$n5t(deny ? 'n5_va_deny_all' : 'n5_va_rule_all')}
    </button>
  </div>
{/if}
{#each filter.rules as rule, index (index)}
  {const label = $derived($n5t('n5_va_rule_value') + ' ' + (index + 1))}
  {const suggestions = $derived(facets?.[rule.field as keyof Facets] ?? [])}
  <div class="rule">
    <select
      aria-label={$n5t('n5_va_rule_field') + ' ' + (index + 1)}
      value={rule.field}
      onchange={(e) => replace(index, { field: e.currentTarget.value as Field, value: '' })}
    >
      {#each fields as key (key)}<option value={key}>{$n5t(fieldNames[key])}</option>{/each}
    </select>
    {#if rule.field === 'kind' || rule.field === 'rating'}
      <select
        aria-label={label}
        value={rule.value}
        onchange={(e) => replace(index, { ...rule, value: e.currentTarget.value })}
      >
        <option value="" disabled>{$n5t('n5_va_rule_empty')}</option>
        {#if rule.field === 'kind'}
          {#each kinds as key (key)}<option value={key}>{$n5t(kindNames[key])}</option>{/each}
        {:else}
          {#each ['1', '2', '3', '4', '5'] as stars (stars)}
            <option value={stars}>{$n5t('n5_footage_rating_at_least', { stars })}</option>
          {/each}
        {/if}
      </select>
    {:else if rule.field === 'from' || rule.field === 'to'}
      <input
        type="date"
        aria-label={label}
        value={rule.value}
        onchange={(e) => replace(index, { ...rule, value: e.currentTarget.value })}
      />
    {:else}
      <input
        type="text"
        aria-label={label}
        value={rule.value}
        maxlength={maxValueLength}
        aria-invalid={rule.value.length > 0 && !validRule(rule)}
        list={suggestions.length > 0 ? 'scope-' + index : undefined}
        placeholder={$n5t('n5_va_rule_contains')}
        oninput={(e) => replace(index, { ...rule, value: e.currentTarget.value })}
      />
      {#if suggestions.length > 0}
        <datalist id={'scope-' + index}>
          {#each suggestions as entry (entry)}<option value={entry}></option>{/each}
        </datalist>
      {/if}
    {/if}
    <button
      type="button"
      class="delete"
      aria-label={$n5t('n5_va_rule_delete') + ' ' + (index + 1)}
      onclick={() => replace(index)}
    >
      <svg aria-hidden="true" viewBox="0 0 24 24"><path d={daylightIcons.x} /></svg>
    </button>
  </div>
{/each}
<button
  type="button"
  class="add"
  disabled={filter.rules.length >= maxRules}
  onclick={() => replace(filter.rules.length, { field: 'kind', value: '' })}
>
  <svg aria-hidden="true" viewBox="0 0 24 24"><path d={daylightIcons.plus} /></svg>
  {$n5t('n5_va_rule_add')}
</button>
{#if !validFilter(filter)}
  <p class="emphasis" aria-live="polite">
    {$n5t(filter.rules.length === 0 ? 'n5_va_rule_missing' : 'n5_va_rule_invalid')}
  </p>
{:else if bothDates && filter.match === 'any'}
  <p class="emphasis">{$n5t('n5_va_range_tip')}</p>
{/if}
{#if detected}<p>{$n5t('n5_va_detect_hint')}</p>{/if}

<style>
  h2 {
    font-size: 15px;
    font-weight: 640;
  }
  .scope-head,
  .segmented,
  button {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .scope-head {
    justify-content: space-between;
    flex-wrap: wrap;
  }
  p {
    font-size: 12.5px;
    color: var(--muted);
    line-height: 1.55;
    margin: 8px 0;
  }
  .emphasis {
    color: var(--gold);
  }
  .segmented {
    display: flex;
    background: var(--field);
    padding: 3px;
    border-radius: 10px;
    gap: 2px;
  }
  button,
  select,
  input {
    font: inherit;
    font-size: 13px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    padding: 8px;
    min-width: 0;
    color: inherit;
  }
  select,
  input {
    width: 100%;
  }
  button {
    font-weight: 530;
    cursor: pointer;
    justify-content: center;
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  button:hover:not(:disabled) {
    color: var(--gold);
    border-color: var(--selected);
  }
  .segmented button {
    background: none;
    border-color: transparent;
    flex: 1;
    line-height: 1.25;
    padding: 6px 10px;
    align-self: stretch;
  }
  .scope-head .segmented button {
    flex: auto;
  }
  .segmented button[aria-pressed='true'] {
    color: var(--gold);
    background: var(--panel);
    border-color: var(--line);
    font-weight: 600;
  }
  .quick {
    color: var(--gold);
    border-color: var(--selected);
    background: var(--soft);
    width: 100%;
    margin: 10px 0;
  }
  .quick:hover:not(:disabled) {
    background: var(--panel);
  }
  .rule {
    display: grid;
    grid-template-columns: minmax(0, 0.82fr) minmax(0, 1.18fr) auto;
    align-items: stretch;
    gap: 6px;
    margin: 7px 0;
  }
  .delete,
  .add {
    border: none;
    background: transparent;
  }
  .delete {
    padding-inline: 6px;
  }
  .delete:hover:not(:disabled) {
    color: var(--danger);
    background: var(--soft);
  }
  .add {
    color: var(--gold);
    padding: 5px 0;
  }
  .add:hover {
    text-decoration: underline;
  }
  svg {
    width: 16px;
    height: 16px;
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.75;
  }
</style>
