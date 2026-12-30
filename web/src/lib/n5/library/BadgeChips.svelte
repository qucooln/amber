<script lang="ts">
  import type { BadgeSegments, BadgeTone } from './library-badges.svelte.ts';

  // n5: a thumbnail badge: one line on a dark chip, the camera in white, the size and frame rate dimmer in even-width
  // digits, and what stands out as colored blocks — in colors chosen on purpose (log footage yellow,
  // Dolby Vision purple…): keep them, they are information, not decoration. Sized by the
  // thumbnail (a container query on our own layer over it): narrow ones keep the first block (else the camera), very
  // narrow ones nothing. No z-index: drawn over the thumbnail, under the phone sidebar (z-1).
  interface Props {
    segments: BadgeSegments;
    title: string;
    // where it sits (above upstream's icons at the bottom left)
    position: string;
  }

  let { segments, title, position }: Props = $props();

  const TONES: Record<BadgeTone, string> = {
    log: 'bg-yellow-300 text-neutral-950',
    'apple-log': 'bg-orange-400 text-neutral-950',
    hdr: 'bg-sky-400 text-neutral-950',
    'dolby-vision': 'bg-violet-400 text-neutral-950',
    raw: 'bg-rose-500 text-white',
    'slow-motion': 'bg-emerald-400 text-neutral-950',
  };

  const hasChips = $derived(segments.chips.length > 0);
</script>

<div class="@container pointer-events-none absolute inset-0" data-n5-chrome="badge">
  <span
    data-n5-library-badge
    {title}
    class={[
      'absolute inset-s-1.5 flex max-w-[calc(100%-0.75rem)] items-center gap-1 overflow-hidden rounded-[3px] bg-[rgb(7_7_8/0.72)] py-[3px] ps-1.5 font-mono text-[10px]/3 font-semibold whitespace-nowrap @max-[5rem]:hidden',
      hasChips ? 'pe-[3px] @max-[10rem]:ps-[3px]' : 'pe-1.5',
      position,
    ]}
  >
    {#if segments.device}
      <span data-n5-badge-device class={['truncate text-white', hasChips && '@max-[10rem]:hidden']}>
        {segments.device}
      </span>
    {/if}
    {#if segments.spec}
      <span data-n5-badge-spec class="text-white/65 tabular-nums @max-[10rem]:hidden">{segments.spec}</span>
    {/if}
    {#each segments.chips as chip, index (chip.label)}
      <span
        data-n5-badge-chip={chip.tone}
        class={[
          'shrink-0 rounded-[3px] px-1 py-px font-sans text-[9px]/[12px] font-bold tracking-wide',
          TONES[chip.tone],
          index > 0 && '@max-[10rem]:hidden',
        ]}
      >
        {chip.label}
      </span>
    {/each}
  </span>
</div>
