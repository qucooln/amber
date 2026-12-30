<script lang="ts">
  import { n5t } from '#lib/n5/i18n.ts';

  // Keep the dotted ring even when a thumbnail is too small for the word.
  let {
    compact = false,
    playing = false,
    control = false,
    failed = false,
  }: {
    compact?: boolean;
    playing?: boolean;
    control?: boolean;
    failed?: boolean;
  } = $props();
</script>

<span
  data-n5-live={playing ? 'playing' : 'still'}
  class={['live-badge', { compact, playing, control }]}
  role="img"
  aria-label={$n5t('n5_pic_live')}
>
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
    <circle cx="12" cy="12" r="10" stroke-dasharray="0.45 3.04" stroke-linecap="round" />
    <circle cx="12" cy="12" r="6.8" />
    {#if failed}
      <path d="M12 8.5v4m0 2.9v.1" stroke-linecap="round" />
    {:else if playing && control}
      <rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor" stroke="none" />
    {:else}
      <circle cx="12" cy="12" r="3.1" />
    {/if}
  </svg>
  {#if !compact}LIVE{/if}
</span>

<style>
  .live-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    flex-shrink: 0;
    padding: 2px 6px 2px 3px;
    border-radius: 6px;
    background: rgb(16 15 13 / 64%);
    color: white;
    font-size: 10px;
    font-weight: 650;
    line-height: 1;
    letter-spacing: 0.045em;
    vertical-align: middle;
    font-variant-numeric: normal;
  }
  svg {
    width: 15px;
    height: 15px;
  }
  .compact {
    border-radius: 50%;
    padding: 1px;
  }
  .control {
    padding: 4px 8px 4px 5px;
    gap: 4px;
    font-size: 11px;
    border-radius: 8px;
  }
  .control svg {
    width: 18px;
    height: 18px;
  }
  .playing,
  :global(button:hover) .control {
    background: var(--n5-accent);
    color: var(--n5-on-accent);
  }
</style>
