<script lang="ts">
  // n5: how the photos' rulers look on a phone, the
  // timeline's (Scrubber.svelte) and the year level's (YearRuler.svelte): a thin track down the right edge, the years
  // along it, a small light pill where you are, and while a finger drags it a bubble saying where that is. Out of sight
  // until wanted: only the pill while the photos scroll (and a moment after, to be taken); the track
  // and the years only while the pill is held. Only looks: what is touched is the caller's
  interface Props {
    // from the top of the box it sits in, and how long
    top: number;
    length: number;
    marks: { key: string | number; label: string; y: number }[];
    knob: number;
    bubble?: string;
    // the pill in sight
    shown: boolean;
    // the track and the years in sight (the pill held)
    open: boolean;
    desk?: boolean;
  }

  let { top, length, marks, knob, bubble, shown, open, desk = false }: Props = $props();
</script>

<div
  class="n5-ruler"
  class:shown
  class:open
  class:desk
  style:top={top + 'px'}
  style:height={Math.max(0, length) + 'px'}
  aria-hidden="true"
  data-n5-ruler
>
  <i class="track"></i>
  {#each marks as mark (mark.key)}
    <span class="mark" style:top={mark.y + 'px'} data-n5-ruler-mark>{mark.label}</span>
  {/each}
  <i class="knob" style:top={knob + 'px'} data-n5-ruler-knob></i>
  {#if bubble}
    <span class="bubble" style:top={knob + 'px'} data-n5-ruler-bubble>{bubble}</span>
  {/if}
</div>

<style>
  .n5-ruler {
    position: absolute;
    right: 0;
    width: 44px;
    pointer-events: none;
  }
  .track,
  .mark,
  .knob {
    opacity: 0;
    transition: opacity 0.22s ease-out;
  }
  .open .track,
  .open .mark,
  .shown .knob,
  .open .knob {
    opacity: 1;
  }
  .track {
    position: absolute;
    right: 6px;
    top: 0;
    bottom: 0;
    width: 3px;
    border-radius: 2px;
    background: rgb(from var(--n5-fg) r g b / 0.12);
  }
  .mark {
    position: absolute;
    right: 13px;
    translate: 0 -50%;
    font-size: 10px;
    line-height: 1;
    font-weight: 600;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: rgb(from var(--n5-fg) r g b / 0.64);
    text-shadow:
      0 0 4px var(--n5-bg),
      0 0 2px var(--n5-bg);
  }
  .knob {
    position: absolute;
    right: 2px;
    width: 11px;
    height: 30px;
    border-radius: 6px;
    translate: 0 -50%;
    background: var(--n5-fg);
    box-shadow: 0 1px 4px rgb(0 0 0 / 0.35);
  }
  .bubble {
    position: absolute;
    right: 26px;
    translate: 0 -50%;
    padding: 6px 12px;
    border-radius: 14px;
    font-size: 14px;
    line-height: 1.2;
    font-weight: 650;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
    color: var(--n5-fg);
    background: rgb(from var(--n5-surface) r g b / 0.78);
    -webkit-backdrop-filter: blur(22px) saturate(1.5);
    backdrop-filter: blur(22px) saturate(1.5);
    box-shadow:
      inset 0 0 0 0.5px rgb(from var(--n5-fg) r g b / 0.1),
      0 10px 34px rgb(0 0 0 / 0.5),
      0 1px 2px rgb(0 0 0 / 0.4);
    transition: opacity 0.15s ease-out;
    @starting-style {
      opacity: 0;
    }
  }
  .desk {
    width: 24px;
  }
  .desk .knob {
    right: 8px;
    width: 8px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--n5-fg) 38%, var(--n5-bg));
    box-shadow:
      inset 0 0 0 0.5px #0d0d0c16,
      0 1px 3px #1917101c;
    transition:
      opacity 180ms ease-out,
      background 140ms ease,
      width 140ms ease,
      right 140ms ease;
  }
  .desk.open .knob,
  :global(.desk-ruler:hover) .desk .knob {
    right: 6.5px;
    width: 11px;
    background: color-mix(in srgb, var(--n5-fg) 76%, var(--n5-bg));
  }
  .desk .track {
    right: 11px;
    width: 2px;
  }
  .desk .mark {
    right: 24px;
    padding: 2px 4px;
    border-radius: 4px;
    background: rgb(from var(--n5-bg) r g b / 0.92);
    color: rgb(from var(--n5-fg) r g b / 0.85);
    font-size: 10.5px;
    text-shadow: none;
  }
  .desk .mark::after {
    content: '';
    position: absolute;
    height: 1px;
    width: 6px;
    right: -9px;
    top: 50%;
    background: rgb(from var(--n5-fg) r g b / 0.28);
  }
  .desk .bubble {
    right: 68px;
    padding: 7px 13px;
    background: rgb(from var(--n5-surface) r g b / 0.9);
    font-size: 13px;
    box-shadow:
      inset 0 0 0 0.5px #8883,
      0 2px 14px #0f121626;
  }
  @media (prefers-reduced-motion: reduce) {
    .n5-ruler.desk * {
      transition: none;
    }
  }
</style>
