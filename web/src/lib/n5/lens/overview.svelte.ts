import { fetchInSet } from '../library/library-set.svelte.ts';
import { YEAR_LANES, YEAR_SLOTS, yearColumns, type LensOverview } from './year-layout.ts';

// The cache describes a particular set at a particular year-grid density.
// Keep one request in flight. If its inputs change, the same promise waits
// for the latest layout, so a click during first load still reaches its view.
export function createLensOverview() {
  let slots = YEAR_SLOTS;
  let wantedSet: string | undefined;
  let loadedSlots = 0;
  let loadedSet: string | undefined;
  let data = $state.raw<LensOverview>();
  let raw = '';
  let fetchedAt = 0;
  let pending: Promise<void> | undefined;

  const refresh = async () => {
    // The filter and the viewport can both change in the same render pass.
    await Promise.resolve();
    try {
      for (;;) {
        const set = wantedSet;
        const count = slots;
        try {
          const text = set
            ? JSON.stringify(await fetchInSet<LensOverview>('/api/n5/lens/overview', { slots: count, ring: 240 }, set))
            : await fetch(`/api/n5/lens/overview?slots=${count}&ring=240`).then((response) =>
                response.ok ? response.text() : undefined,
              );
          if (set !== wantedSet || count !== slots) {
            continue;
          }
          if (text === undefined) {
            return;
          }
          // Avoid relaying out the year and rings in the middle of a roll
          // when the minute-old overview is refreshed without any changes.
          if (text !== raw) {
            data = JSON.parse(text) as LensOverview;
            raw = text;
          }
          loadedSet = set;
          loadedSlots = count;
          fetchedAt = Date.now();
          return;
        } catch {
          // A failed obsolete request must not swallow the new one either.
          if (set === wantedSet && count === slots) {
            return;
          }
        }
      }
    } finally {
      pending = undefined;
    }
  };

  const load = (maxAge = 60_000): Promise<void> => {
    if (pending) {
      return pending;
    }
    if (loadedSlots === slots && loadedSet === wantedSet && Date.now() - fetchedAt < maxAge) {
      return Promise.resolve();
    }
    pending = refresh();
    return pending;
  };

  return {
    get value() {
      return data;
    },
    load,
    fit(width: number) {
      const next = yearColumns(width) * YEAR_LANES;
      if (next !== slots) {
        slots = next;
        if (loadedSlots) {
          void load();
        }
      }
    },
    useSet(set: string | undefined) {
      if (set !== wantedSet) {
        wantedSet = set;
        if (loadedSlots) {
          void load();
        }
      }
    },
  };
}

export const lensOverview = createLensOverview();
