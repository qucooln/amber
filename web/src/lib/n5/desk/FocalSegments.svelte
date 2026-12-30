<script lang="ts">
  import { n5t, type N5Message } from '../i18n.ts';
  import type { LensLevel } from '../lens/geometry.ts';
  import { LEVELS, lensBar } from '../lens/lens-bar.svelte.ts';
  import { desktopKey } from '../shell/desktop-key.ts';

  // n5: the photos' focal lengths at the top, left of the search: rings · year ·
  // month · day, the current one lit; [ and ] step out and in (as the design). Shown while the photos page offers its
  // levels (lens-bar.svelte.ts: the page hands over how to change level, the phone's tab bar shows the same).
  const LABELS: Record<LensLevel, N5Message> = {
    rings: 'n5_lens_rings',
    year: 'n5_lens_year',
    month: 'n5_lens_month',
    all: 'n5_lens_day',
  };
  // the design's icons
  const ICONS: Record<LensLevel, string> = {
    rings:
      '<path d="M13.56 20.86A9 9 0 1 0 10.44 20.86"/><path d="M13.33 17.34A5.5 5.5 0 1 0 10.67 17.34"/><circle cx="12" cy="12" r="1.9"/>',
    year: '<path d="M3.5 12h1.5M6.5 9.5v5M9.5 7v10M12.5 10.5v3M15.5 6v12M18.5 9v6M21 12h-.5"/>',
    month:
      '<rect x="4" y="4" width="4.6" height="4.6" rx="1"/><rect x="9.7" y="4" width="4.6" height="4.6" rx="1"/><rect x="15.4" y="4" width="4.6" height="4.6" rx="1"/><rect x="4" y="9.7" width="4.6" height="4.6" rx="1"/><rect x="9.7" y="9.7" width="4.6" height="4.6" rx="1"/><rect x="15.4" y="9.7" width="4.6" height="4.6" rx="1"/><rect x="4" y="15.4" width="4.6" height="4.6" rx="1"/><rect x="9.7" y="15.4" width="4.6" height="4.6" rx="1"/>',
    all: '<rect x="4" y="5" width="16" height="15" rx="2.2"/><path d="M4 9.5h16M8.5 3v4M15.5 3v4"/><path d="M8 13.5h3v3H8z"/>',
  };

  const go = (level: LensLevel) => {
    void lensBar.goTo?.(level);
  };

  // [ out (towards the rings), ] in (towards the days); not while typing
  const onKeydown = (event: KeyboardEvent) => {
    if (!lensBar.goTo || event.metaKey || event.ctrlKey || event.altKey || !desktopKey(event)) {
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('input, textarea, select, [contenteditable="true"]')) {
      return;
    }
    const index = LEVELS.indexOf(lensBar.level);
    if (event.key === '[' && index > 0) {
      event.preventDefault();
      go(LEVELS[index - 1]);
    } else if (event.key === ']' && index < LEVELS.length - 1) {
      event.preventDefault();
      go(LEVELS[index + 1]);
    }
  };
</script>

<svelte:window onkeydown={onKeydown} />

{#if lensBar.goTo}
  <div class="n5-focal" role="radiogroup" aria-label={$n5t('n5_lens_levels')} data-n5-focal>
    {#each LEVELS as level (level)}
      <button
        type="button"
        role="radio"
        aria-checked={lensBar.level === level}
        aria-current={lensBar.level === level}
        data-n5-focal-level={level}
        title={$n5t(LABELS[level])}
        aria-label={$n5t(LABELS[level])}
        onclick={() => go(level)}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <!-- eslint-disable-next-line svelte/no-at-html-tags -->
          {@html ICONS[level]}
        </svg>
        <span>{$n5t(LABELS[level])}</span>
      </button>
    {/each}
  </div>
{/if}

<style>
  .n5-focal {
    display: flex;
    flex: none;
    align-items: center;
    height: 34px;
    padding: 3px;
    gap: 2px;
    border-radius: var(--n5-radius, 10px);
    background: color-mix(in srgb, var(--n5-fg) 6%, transparent);
  }
  .n5-focal button {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 28px;
    padding: 0 9px;
    justify-content: center;
    flex: 1 auto;
    white-space: nowrap;
    border-radius: calc(var(--n5-radius, 10px) - 2px);
    font-size: 12.5px;
    font-weight: 600;
    color: var(--n5-muted);
  }
  .n5-focal button:hover {
    color: var(--n5-fg);
  }
  /* a ring for the keyboard only, none after a click */
  .n5-focal button:focus {
    outline: none;
  }
  .n5-focal button:focus-visible {
    outline: 2px solid var(--n5-accent);
    outline-offset: 1px;
  }
  .n5-focal svg {
    width: 16px;
    height: 16px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
  }
  .n5-focal button[aria-current='true'] {
    background: var(--n5-bg);
    color: var(--n5-fg);
    box-shadow:
      0 1px 2px rgb(0 0 0 / 0.12),
      inset 0 0 0 0.5px var(--n5-line);
  }
  .n5-focal button[aria-current='true'] svg {
    color: var(--n5-accent);
  }
  @container topbar (width < 53rem) {
    .n5-focal button {
      padding: 0 8px;
    }
    .n5-focal span {
      display: none;
    }
  }
</style>
