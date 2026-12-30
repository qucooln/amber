<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { Tween } from 'svelte/motion';
  import { reducedMotion } from '../theme/motion.ts';

  // n5: the photos' icon: an aperture whose six blades close as the photos zoom out, from
  // all (open) to the rings (closed down to a small hole that is always there: the accent in it is what it is
  // remembered by). f: 1 all, 2 month, 3 year, 4 rings
  interface Props {
    f: number;
    size?: number;
    // f follows the photos a frame at a time (LensZoom): drawn as it is, not eased again
    live?: boolean;
  }

  let { f, size = 24, live = false }: Props = $props();

  const shown = new Tween(1, { duration: 360, easing: cubicOut });
  $effect(() => {
    void shown.set(f, { duration: live || reducedMotion() ? 0 : 360 });
  });

  const R = 21;
  const geometry = $derived.by(() => {
    const t = Math.min(1, Math.max(0, shown.current / 4));
    const open = 12.5 + (6 - 12.5) * t;
    const turn = shown.current * 26;
    const points = Array.from({ length: 6 }, (_, i) => {
      const a = ((turn + 60 * i) * Math.PI) / 180;
      return [open * Math.cos(a), open * Math.sin(a)] as const;
    });
    // each blade: from a corner of the hole along its side out to the rim
    const blades = points
      .map(([x0, y0], i) => {
        const [x1, y1] = points[(i + 1) % 6];
        const length = Math.hypot(x1 - x0, y1 - y0);
        const [dx, dy] = [(x1 - x0) / length, (y1 - y0) / length];
        const b = 2 * (x0 * dx + y0 * dy);
        const c = x0 * x0 + y0 * y0 - R * R;
        const reach = (-b + Math.sqrt(b * b - 4 * c)) / 2;
        return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${(x0 + dx * reach).toFixed(2)} ${(y0 + dy * reach).toFixed(2)}`;
      })
      .join('');
    const hole = `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;
    return { blades, hole };
  });
</script>

<svg viewBox="-22.5 -22.5 45 45" width={size} height={size} aria-hidden="true" class="shrink-0 overflow-visible">
  <circle r={R} fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.45" stroke-width="2" />
  <path d={geometry.hole} fill="var(--n5-accent, #d4963f)" />
  <path
    d={geometry.blades}
    stroke="currentColor"
    stroke-opacity="0.85"
    stroke-width="2.4"
    stroke-linecap="round"
    fill="none"
  />
</svg>
