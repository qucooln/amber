<script lang="ts">
  import DeskIcon from '#lib/n5/theme/DeskIcon.svelte';
  import { mdiImageOutline, mdiMotionPlayOutline, mdiVideoOutline } from '@mdi/js';
  import { locale } from 'svelte-i18n';
  import { n5t } from '../i18n.ts';
  import type { Kind } from './lens-filter.svelte.ts';

  const {
    types,
    onselect,
    active,
  }: {
    types: { type: Kind; count: number }[];
    onselect: (kind: Kind) => void;
    active?: (kind: Kind) => boolean;
  } = $props();

  const kinds = [
    { type: 'photo', key: 'n5_ins_photo', icon: mdiImageOutline },
    { type: 'live', key: 'n5_ins_live', icon: mdiMotionPlayOutline },
    { type: 'video', key: 'n5_ins_video', icon: mdiVideoOutline },
  ] as const;
</script>

<div class="types" data-n5-ins-types aria-label={$n5t('n5_ins_types')} role="group">
  {#each kinds as { type, icon, key } (type)}
    {const count = $derived(types.find((item) => item.type === type)?.count ?? 0)}
    <button
      type="button"
      disabled={!count}
      aria-pressed={active?.(type)}
      onclick={() => onselect(type)}
      data-n5-ins-row="type:{type}"
    >
      <span><DeskIcon {icon} size="14" /> {$n5t(key)}</span>
      <strong>{count.toLocaleString($locale ?? undefined)}</strong>
    </button>
  {/each}
</div>

<style>
  .types {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: 8px 0;
  }
  button {
    display: grid;
    place-items: center;
    grid-template-rows: 1fr auto;
    padding-block: 4px;
    gap: 3px;
    line-height: 1.3;
  }
  button + button {
    border-inline-start: 1px solid var(--n5-line);
  }
  button:disabled {
    opacity: 0.48;
  }
  button:enabled:hover,
  button[aria-pressed='true'] {
    background: var(--n5-accent-bg);
    color: var(--n5-accent-text);
  }
  span {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 11.5px;
    color: var(--n5-muted);
  }
  strong {
    font-variant-numeric: tabular-nums;
    font-size: clamp(13px, 1.2vw, 17px);
    font-weight: 600;
  }
</style>
