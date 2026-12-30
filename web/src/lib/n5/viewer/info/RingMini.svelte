<script lang="ts">
  import { ringPoint } from '../../lens/ring-layout.ts';

  // n5: the rings of the photos page drawn small, the ring of the photo's year
  // brighter and an amber dot where in that year it was taken (as the rings: the oldest year innermost, from the gap at
  // the bottom round clockwise, midsummer at the top: lib/n5/lens/ring-layout.ts)
  type Props = { years: number[]; year: number; tau: number; label: string };
  const { years, year, tau, label }: Props = $props();

  const SIZE = 96;
  const C = { x: SIZE / 2, y: SIZE / 2 };
  const OUTER = 42;
  const INNER = 13;
  // (the gap at the bottom a little wider than the rings' own: at this size theirs would be a hairline)
  const span = Math.PI - 0.2;
  const R = $derived.by(() => {
    const count = years.length;
    const spacing = count > 1 ? Math.min(6, (OUTER - INNER) / (count - 1)) : 0;
    return years.map((_, b) => OUTER - (count - 1 - b) * spacing);
  });
  const arc = (r: number) => {
    // from the start of the year (left of the gap) round to its end (right of it)
    const from = { x: C.x - r * Math.sin(span), y: C.y - r * Math.cos(span) };
    const to = { x: C.x + r * Math.sin(span), y: from.y };
    return `M ${from.x.toFixed(2)} ${from.y.toFixed(2)} A ${r} ${r} 0 1 1 ${to.x.toFixed(2)} ${to.y.toFixed(2)}`;
  };
  const ring = $derived(years.indexOf(year));
  const dot = $derived(ring === -1 ? undefined : ringPoint({ C, R, span }, ring, tau));
</script>

<svg viewBox="0 0 {SIZE} {SIZE}" class="block size-24" role="img" aria-label={label} data-n5-info-rings>
  {#each years as y, b (y)}
    <path
      d={arc(R[b])}
      fill="none"
      stroke="currentColor"
      stroke-linecap="round"
      stroke-width={y === year ? 1.7 : 1.1}
      stroke-opacity={y === year ? 0.95 : 0.45}
    />
  {/each}
  {#if dot}
    <circle cx={dot.x} cy={dot.y} r="6" fill="var(--n5-accent)" fill-opacity="0.25" />
    <circle cx={dot.x} cy={dot.y} r="3.2" fill="var(--n5-accent)" data-n5-info-ring-dot />
  {/if}
</svg>
