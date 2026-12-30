import { eventManager } from '#lib/managers/event-manager.svelte.ts';
import { persisted } from 'svelte-persisted-store';
import { SvelteMap } from 'svelte/reactivity';
import { badgeOf } from '../footage/footage-filter.ts';
import { colorLabel } from '../footage/footage-labels.ts';
import type { N5Message } from '../i18n.ts';

// n5: the badges on the thumbnails of the photo library: the camera, RAW, and for videos size, frame rate and HDR
// (server/src/n5/badges). Asked for as thumbnails come on screen, a batch at a time, and kept while the page is open.

export type AssetBadge = {
  device: string;
  raw?: true;
  video?: {
    width: number | null;
    height: number | null;
    fps: number | null;
    color: 'dlog' | 'dlogm' | 'dlog2' | 'apple-log' | 'dolby-vision' | 'hlg' | 'hdr10' | null;
  };
};

// on by default, per browser (account settings, app settings)
export const showLibraryBadges = persisted('n5-library-badges', true);

// asset id -> its badge, or null for nothing to show (no camera: screenshots, saved pictures)
export const libraryBadges = new SvelteMap<string, AssetBadge | null>();

const BATCH = 500;
const WAIT_MS = 40;
// bookkeeping, not shown
// eslint-disable-next-line svelte/prefer-svelte-reactivity
const pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | undefined;

const fetchBatch = async (ids: string[]) => {
  let found: Record<string, AssetBadge> = {};
  try {
    const response = await fetch('/api/n5/assets/badges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assetIds: ids }),
    });
    if (response.ok) {
      found = (await response.json()) as Record<string, AssetBadge>;
    }
  } catch {
    // no badges this time; the thumbnails look as they do upstream
  }
  for (const id of ids) {
    libraryBadges.set(id, found[id] ?? null);
  }
};

const flush = () => {
  timer = undefined;
  const ids = [...pending];
  pending.clear();
  for (let start = 0; start < ids.length; start += BATCH) {
    void fetchBatch(ids.slice(start, start + BATCH));
  }
};

export const requestBadge = (assetId: string) => {
  if (libraryBadges.has(assetId) || pending.has(assetId)) {
    return;
  }
  pending.add(assetId);
  timer ??= setTimeout(flush, WAIT_MS);
};

type Translate = (key: N5Message, values?: Record<string, string | number>) => string;

// the camera, and the rest ("RAW", "4K60 杜比视界", "慢动作 240") that narrow thumbnails leave out
// what a badge is made of, each part drawn its own way (BadgeChips): the camera, the size and frame rate, and chips for
// what stands out (log footage, HDR, RAW, slow motion) in the colors the footage badges had
export type BadgeTone = 'log' | 'apple-log' | 'hdr' | 'dolby-vision' | 'raw' | 'slow-motion';
export type BadgeChip = { label: string; tone: BadgeTone };
export type BadgeSegments = { device?: string; spec?: string; chips: BadgeChip[] };

const LOG = new Set(['dlog', 'dlogm', 'dlog2']);

export const colorTone = (color: string): BadgeTone => {
  if (LOG.has(color)) {
    return 'log';
  }
  if (color === 'apple-log') {
    return 'apple-log';
  }
  return color === 'dolby-vision' ? 'dolby-vision' : 'hdr';
};

type BadgeVideo = { width: number | null; height: number | null; fps: number | null; color: string | null };

export const badgeSegments = (
  t: Translate,
  { device, raw, video }: { device?: string; raw?: true; video?: BadgeVideo },
): BadgeSegments => {
  const chips: BadgeChip[] = [];
  let spec: string | undefined;
  if (raw) {
    chips.push({ label: 'RAW', tone: 'raw' });
  }
  if (video) {
    const { quality } = badgeOf({ ...video, color: 'sdr' } as Parameters<typeof badgeOf>[0]);
    if (video.fps && video.fps >= 100) {
      chips.push({ label: t('n5_badge_slow_motion', { fps: Math.round(video.fps) }), tone: 'slow-motion' });
    } else if (quality) {
      spec = quality;
    }
    if (video.color && video.color !== 'sdr') {
      chips.push({
        label: colorLabel(t, video.color as Parameters<typeof colorLabel>[1]),
        tone: colorTone(video.color),
      });
    }
  }
  return { device, spec, chips };
};

// "α7R IVA", "X-T50 · RAW", "iPhone 15PM · 4K60 · 杜比视界", "iPhone 14P · 慢动作 240": the badge read out (its title)
export const badgeLabel = (t: Translate, badge: AssetBadge) => {
  const { device, spec, chips } = badgeSegments(t, badge);
  return [device, spec, ...chips.map(({ label }) => label)].filter(Boolean).join(' · ');
};

export const resetLibraryBadges = () => {
  libraryBadges.clear();
  pending.clear();
  if (timer) {
    clearTimeout(timer);
    timer = undefined;
  }
};

eventManager.on({ AuthLogout: resetLibraryBadges });

// how far a thumbnail badge goes up, by how many of upstream's icons are at the bottom left (the heart of a favorite,
// the box of an archived one)
const BADGE_LIFT = ['bottom-1.5', 'bottom-9', 'bottom-[4.25rem]'];
export const badgeLift = (icons: number) => BADGE_LIFT[Math.min(icons, BADGE_LIFT.length - 1)];
