<script lang="ts">
  import { assetMultiSelectManager } from '#lib/managers/asset-multi-select-manager.svelte.ts';
  import type { TimelineManager } from '#lib/managers/timeline-manager/timeline-manager.svelte.ts';
  import type { TimelineAsset } from '#lib/managers/timeline-manager/types.ts';
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { getAssetMediaUrl } from '#lib/utils.ts';
  import { AssetMediaSize, type AssetResponseDto } from '@immich/sdk';
  import { onMount, tick, type Snippet } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import { amberOptions, reduceDeskMotion } from '../desk/amber-options.svelte.ts';
  import RingSaver from './RingSaver.svelte';
  import RingsView from './RingsView.svelte';
  import YearView from './YearView.svelte';
  import { averageColor, placeholder } from './color.ts';
  import type { CurlBand, RibbonShape } from './curl.ts';
  import { paintFrame } from './film.ts';
  import { pinchProgress, type LensLevel, type Rect } from './geometry.ts';
  import { apertureOf } from './lens-bar.svelte.ts';
  import { clamp, placeMorph, scrollFor, smooth01, visibleFraction, type Zoom } from './morph.ts';
  import { RELEASE_MS, SPRING_MS, springAt, springFrames } from './motion.ts';
  import { lensOverview } from './overview.svelte.ts';
  import { paintRibbons, paintSwarms, type Ribbon, type Swarm, type SwarmDot } from './ribbon.ts';
  import { ringAt, ringLayout, ringPhotos, ringPoint } from './ring-layout.ts';
  import { hashThumb, paintPhoto, thumb } from './thumbs.ts';
  import { planTimeline, timelineNow, type Found } from './timeline-plan.ts';
  import {
    NO_INSET,
    YEAR_GAP,
    YEAR_LANES,
    YEAR_MARGIN,
    localIso,
    slotOf,
    tauOf,
    yearLayout,
    type LensInset,
    type LensRep,
  } from './year-layout.ts';

  // n5: the new photos page, four levels: rings (every year a ring), year (a band of photos a year), month (a month
  // in five columns) and all (squares a day). A pinch, the level switch or a tap moves between them. While it goes, a
  // layer carries the photos from their place at one level to their place at the other (the design's rules: a photo
  // seen at both ends goes straight there, one seen at one end only grows or shrinks around the fingers and fades; a
  // photo of a year slot it stands in fades into it; year ↔ rings rolls the page up), the levels' own photos hidden
  // and their titles fading. On release the layer springs to a level on the compositor (WAAPI) while that level is
  // laid out and scrolled underneath so that every photo lies exactly where the layer puts it; its titles fade in and
  // the layer goes.
  interface Props {
    timelineManager: TimelineManager | undefined;
    level: LensLevel;
    // the timeline's own level, kept while the year or the rings are shown
    timelineLevel: 'all' | 'month';
    enabled: boolean;
    // room kept clear at the top and the bottom of the box (a phone: the floating title, the tab bar), which the
    // year and the rings lay out around; the timeline keeps its own (the photos page: its top spacer)
    inset?: LensInset;
    // n5: where the photos' aperture is while they change level (its f, lens-bar.svelte.ts: 1 all … 4 rings), a frame
    // at a time as they move, as in the design (its blades turn with the photos, not on their own); unset otherwise
    aperture?: number;
    // the year under the floating title at the year level (YearView), told as it changes
    onTopYear?: (year: { year: number; count: number } | undefined) => void;
    children: Snippet;
  }

  let {
    timelineManager,
    level = $bindable(),
    timelineLevel = $bindable(),
    enabled,
    inset = NO_INSET,

    aperture = $bindable(),
    onTopYear,
    children,
  }: Props = $props();

  // the levels, the outermost first
  const LEVELS: LensLevel[] = ['rings', 'year', 'month', 'all'];
  const outerOf = (from: LensLevel) => LEVELS[LEVELS.indexOf(from) - 1] as LensLevel | undefined;
  const innerOf = (from: LensLevel) => LEVELS[LEVELS.indexOf(from) + 1] as LensLevel | undefined;
  type View = 'timeline' | 'year' | 'rings';
  const viewOf = (of: LensLevel): View => (of === 'year' ? 'year' : of === 'rings' ? 'rings' : 'timeline');
  const OFF = -1e5;

  type Tile = {
    id: string;
    thumbhash: string | null;
    color?: string;
    el?: HTMLImageElement;
    // from rectangle to rectangle (all, month, year), seen at each end or not (a photo inside its year slot is not)
    a: Rect;
    b: Rect;
    opA: number;
    opB: number;
    far?: number;
  };
  // a title (or the card at the top) carried out in the layer, or the level's own brought in
  type Text = { el: HTMLElement; rect: Rect; dir: 'out' | 'in'; animations: Animation[] };
  // where a level was: the first photo on the screen and its top (the timeline), or how far it was scrolled (the year)
  type Spot = { id?: string; top?: number; scroll?: number };
  type Session = {
    from: LensLevel;
    to: LensLevel;
    tiles: Tile[];
    // where the change started (the fingers, the tap, or the middle of the screen), in the photos' box
    start: { x: number; y: number };
    zoom: Zoom;
    // how much the fingers spread (above 1) or close (below) to go the whole way
    grow: number;
    width: number;
    height: number;
    // the view left and the view come to (the same element within the timeline)
    fromRoot: HTMLElement;
    toRoot: HTMLElement;
    commit: () => Promise<void>;
    // let go of what was held still, the change made or not
    release: (made: boolean) => void;
    top?: { el?: HTMLElement; a: number; b: number };
    // the roll between the year and the rings: every year's ribbon, and the canvas in the layer they are drawn on
    curl?: {
      toRings: boolean;
      ref: CurlBand;
      C: { x: number; y: number };
      ribbons: Ribbon[];
      shape: RibbonShape;
      // every year's slots, and its further photos for its ring (hidden behind the slot standing for them)
      slots: Swarm[];
      more: Swarm[];
      sizes: { slot: number; dot: number };
      canvas?: HTMLCanvasElement;
    };
    texts: Text[];
    // the timeline and the rings in one take (the design's ring jump): a camera pulling back around a fixed point
    // (zoom.x, zoom.y) by zoom.k, logarithmically, until the photo it holds on to is its dot on its ring
    jump?: { toRings: boolean; relaid: boolean };
  };

  let wrapper = $state<HTMLDivElement>();
  let layer = $state<HTMLDivElement>();
  let scene = $state<HTMLDivElement>();
  let yearBox = $state<HTMLDivElement>();
  let ringsBox = $state<HTMLDivElement>();
  const desktop = $derived(!mediaQueryManager.maxMd);
  let ringsView = $state<RingsView>();
  let screensaver = $state(false);
  let yearGrid = $state<HTMLElement>();
  let tiles = $state.raw<Tile[]>([]);
  // the layer is up (a change under way)
  let layered = $state(false);
  let box = $state({ left: 0, top: 0, width: 0, height: 0 });
  let moving = $state(false);
  // the camera badges, which the layer does not carry: faded in once the photos are back
  let textIn = $state(false);
  // no date bubble from the scrubber for the scrolling a change of level does itself
  let quiet = $state(false);
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  // the year and the rings, laid out once first wanted (unseen, their photos would still load with the page)
  let yearWanted = $state(false);
  let ringsWanted = $state(false);
  // the views shown during a change (both ends); otherwise the level's own
  let transit = $state<View[] | undefined>();
  let session: Session | undefined;
  let progress = 0;
  let mid = { x: 0, y: 0 };

  const overview = $derived(lensOverview.value);
  // the years with the timeline's counts (they add up to the months' titles), and everything
  const years = $derived.by(() => {
    const counts = new SvelteMap<number, number>();
    for (const month of timelineManager?.months ?? []) {
      counts.set(month.yearMonth.year, (counts.get(month.yearMonth.year) ?? 0) + month.assetsCount);
    }
    return (overview?.years ?? []).map((year) => ({ ...year, count: counts.get(year.year) ?? year.count }));
  });
  const total = $derived((timelineManager?.months ?? []).reduce((sum, month) => sum + month.assetsCount, 0));
  const shows = (view: View) => (transit ? transit.includes(view) : viewOf(level) === view);

  // n5: as many photos a year as the year level's width takes (a computer: more than a phone's seven)
  $effect(() => {
    if (enabled && box.width > 0) {
      lensOverview.fit(box.width);
      void lensOverview.load();
    } else if (!enabled && level !== 'all') {
      level = 'all';
      timelineLevel = 'all';
    }
  });
  // the year and the rings are built once the page has settled, so the first tap on them does not wait for that
  $effect(() => {
    if (!enabled || transit || (yearWanted && ringsWanted)) return;
    const timer = setTimeout(
      () => {
        yearWanted = true;
        ringsWanted = true;
      },
      level === 'rings' ? 160 : 2500,
    );
    return () => clearTimeout(timer);
  });

  const hold = (element: HTMLImageElement, tile: Tile) => {
    tile.el = element;
  };
  const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  // the aperture where the photos are: t of the way from the level left to the level come to
  const follow = (current: Session | undefined, t: number) => {
    if (current) {
      aperture = lerp(apertureOf(current.from), apertureOf(current.to), clamp(t, 1));
    }
  };
  const gridOf = () => wrapper?.querySelector<HTMLElement>('#asset-grid') ?? undefined;
  // the middle of what shows of the box (the inset's title and tab bar float over the rest)
  const middle = () => ({ x: box.width / 2, y: inset.top + (box.height - inset.top - inset.bottom) / 2 });

  // the photos' box (the timeline's scrolling area) in the wrapper
  const measure = () => {
    const grid = gridOf();
    if (!wrapper || !grid) {
      return;
    }
    const outer = wrapper.getBoundingClientRect();
    const rect = grid.getBoundingClientRect();
    box = { left: rect.left - outer.left, top: rect.top - outer.top, width: rect.width, height: rect.height };
  };

  const pickNear = <T extends { a: Rect }>(
    found: T[],
    at: { x: number; y: number },
    matches?: (item: T) => boolean,
  ) => {
    const inside = (item: T) =>
      at.x >= item.a.x && at.x <= item.a.x + item.a.w && at.y >= item.a.y && at.y <= item.a.y + item.a.h;
    const distance = (item: T) => Math.hypot(item.a.x + item.a.w / 2 - at.x, item.a.y + item.a.h / 2 - at.y);
    const hit = (matches && found.find((item) => matches(item))) ?? found.find((item) => inside(item));
    if (hit) return hit;
    let closest = found[0];
    let minimum = Infinity;
    for (const item of found) {
      const d = distance(item);
      if (d >= minimum) continue;
      minimum = d;
      closest = item;
    }
    return closest;
  };
  const freeze = (grid: HTMLElement) => {
    const overflow = grid.style.overflowY;
    const scroll = grid.scrollTop;
    grid.style.overflowY = 'hidden';
    grid.scrollTop = scroll;
    return (made: boolean) => {
      grid.style.overflowY = overflow;
      if (!made) {
        grid.scrollTop = scroll;
      }
    };
  };

  const mark = (name: string) => performance.mark(`n5-lens:${name}`);

  // ---- the timeline ----

  // lay the timeline out at a level, scrolled so that a photo's top is at `top` on the screen
  const landTimeline = async (to: 'all' | 'month', id: string, top: number) => {
    const manager = timelineManager!;
    const grid = gridOf()!;
    const staged = desktop && to === 'month' && to !== timelineLevel && !reduceDeskMotion();
    const land = () => {
      const position = manager.getTimelineMonthByAssetId(id)?.findAssetAbsolutePosition(id);
      if (position) {
        grid.scrollTop = position.top - top;
        manager.updateSlidingWindow();
      }
    };
    if (staged) manager.setAssetWindowFraction(0);
    try {
      timelineLevel = to;
      level = to;
      await tick();
      await nextFrame();
      land();
      await nextFrame();
      land();
      if (staged) {
        for (let step = 1; step < 4 && grid.isConnected; step++) {
          manager.setAssetWindowFraction(step / 4);
          await nextFrame();
        }
      }
    } finally {
      if (staged) manager.setAssetWindowFraction(1);
    }
    await tick();
  };

  const keep = (list: Tile[], width: number, height: number) => {
    const seenA = (tile: Tile) => tile.opA > 0 && visibleFraction(tile.a, width, height) > 0.999;
    const seenB = (tile: Tile) => tile.opB > 0 && visibleFraction(tile.b, width, height) > 0.999;
    // only the photos seen at one end or the other (a photo inside a year's slot is not seen there: a month going
    // into the year sent all of its hundred-odd photos along, most of them from off the screen to nothing)
    const kept = list.filter((tile) => seenA(tile) || seenB(tile));
    // on top: the photos seen at both ends, then those leaving, then those arriving
    const rank = (tile: Tile) => (seenA(tile) && seenB(tile) ? 3 : seenA(tile) ? 1 : 0.5);
    return kept.sort((p, q) => rank(p) - rank(q));
  };

  // all ↔ month
  const beginTimeline = (
    from: 'all' | 'month',
    to: 'all' | 'month',
    at: { x: number; y: number },
    anchorId?: string,
    spot?: Spot,
  ): Session | undefined => {
    const grid = gridOf();
    if (!grid) {
      return;
    }
    const { width, height } = box;
    const now = timelineNow(timelineManager!, grid, height);
    if (now.length === 0) {
      return;
    }
    const anchor = pickNear(now, at, anchorId ? (item) => item.asset.id === anchorId : undefined);
    const plan = planTimeline(timelineManager!, to, width, desktop);
    const run = plan.runOf(anchor.month).rect(0, anchor.day, anchor.index);
    const absolute = { ...run, y: run.y + plan.tops[anchor.month] };
    const v = clamp((at.y - anchor.a.y) / anchor.a.h, 1);
    const scrollA = grid.scrollTop;
    let scrollB = scrollFor({ absoluteTop: absolute.y, total: plan.total, height, top: at.y - v * absolute.h });
    // back where this level was left, when nothing moved since
    const kept = spot?.id ? locate(spot.id) : undefined;
    if (kept && spot?.top !== undefined) {
      const r = plan.runOf(kept.m).rect(0, kept.d, kept.i);
      scrollB = clamp(r.y + plan.tops[kept.m] - spot.top, Math.max(0, plan.total - height));
    }
    const list: Tile[] = [];
    const ids = new SvelteSet<string>();
    for (const item of now) {
      ids.add(item.asset.id);
      const r = plan.runOf(item.month).rect(0, item.day, item.index);
      const b = { ...r, y: r.y + plan.tops[item.month] - scrollB };
      list.push({ id: item.asset.id, thumbhash: item.asset.thumbhash, a: item.a, b, opA: 1, opB: 1 });
    }
    for (const { asset, b } of plan.timelineThen(scrollB, height)) {
      if (!ids.has(asset.id)) {
        list.push({ id: asset.id, thumbhash: asset.thumbhash, a: { ...b, y: OFF }, b, opA: 1, opB: 1 });
      }
    }
    const anchorB = { ...absolute, y: absolute.y - scrollB };
    const ratio = Math.max(anchorB.w, anchorB.h) / Math.max(anchor.a.w, anchor.a.h);
    const grow = to === 'all' ? Math.max(ratio, 1.1) : Math.min(ratio, 1 / 1.1);
    return {
      from,
      to,
      tiles: keep(list, width, height),
      start: at,
      zoom: { x: at.x, y: at.y, k: 1 / grow },
      grow,
      width,
      height,
      fromRoot: grid,
      toRoot: grid,
      commit: () => landTimeline(to, anchor.asset.id, anchorB.y),
      release: freeze(grid),
      top: { a: -scrollA, b: -scrollB },
      texts: [],
    };
  };

  // ---- the year ----

  const yearPlan = $derived.by(() => {
    const layout = yearLayout(years, box.width, inset);
    const bandOf = new Map(years.map((year, b) => [year.year, b]));
    const slot = (asset: TimelineAsset) => {
      const b = bandOf.get(asset.localDateTime.year);
      if (b === undefined) {
        return;
      }
      const reps = years[b].reps;
      const q = slotOf(reps, localIso(asset.localDateTime));
      return { rect: layout.bands[b].rects[q], rep: reps[q] };
    };
    return { layout, slot, total: layout.height + 60 };
  });
  // the year's photos near the screen when scrolled to `scroll`
  const yearNear = (layout: ReturnType<typeof yearLayout>, scroll: number, height: number) => {
    const found: { rep: LensRep; a: Rect; band: number }[] = [];
    for (const [b, band] of layout.bands.entries()) {
      if (band.bottom < scroll - height || band.head > scroll + 2 * height) {
        continue;
      }
      for (const [q, rep] of years[b].reps.entries()) {
        const r = band.rects[q];
        found.push({ rep, a: { ...r, y: r.y - scroll }, band: b });
      }
    }
    return found;
  };

  // all or month → year
  const beginToYear = (
    from: LensLevel,
    at: { x: number; y: number },
    anchorId?: string,
    spot?: Spot,
  ): Session | undefined => {
    const grid = gridOf();
    const year = yearGrid;
    if (!grid || !year || !yearBox || years.length === 0) {
      return;
    }
    const { width, height } = box;
    const now = timelineNow(timelineManager!, grid, height);
    const plan = yearPlan;
    const dated = now.filter((item) => plan.slot(item.asset));
    if (dated.length === 0) {
      return;
    }
    const anchor = pickNear(dated, at, anchorId ? (item) => item.asset.id === anchorId : undefined);
    const anchorSlot = plan.slot(anchor.asset)!;
    const v = clamp((at.y - anchor.a.y) / anchor.a.h, 1);
    const scrollB =
      spot?.scroll === undefined
        ? scrollFor({ absoluteTop: anchorSlot.rect.y, total: plan.total, height, top: at.y - v * anchorSlot.rect.h })
        : clamp(spot.scroll, Math.max(0, plan.total - height));
    const list: Tile[] = [];
    const ids = new SvelteSet<string>();
    for (const item of now) {
      ids.add(item.asset.id);
      const slot = plan.slot(item.asset);
      list.push({
        id: item.asset.id,
        thumbhash: item.asset.thumbhash,
        a: item.a,
        b: slot ? { ...slot.rect, y: slot.rect.y - scrollB } : { ...item.a, y: OFF },
        opA: 1,
        opB: slot && slot.rep.id !== item.asset.id ? 0 : 1,
      });
    }
    for (const { rep, a } of yearNear(plan.layout, scrollB, height)) {
      if (!ids.has(rep.id)) {
        list.push({ id: rep.id, thumbhash: rep.thumbhash, a: { ...a, y: OFF }, b: a, opA: 1, opB: 1 });
      }
    }
    const grow = Math.min(anchorSlot.rect.w / Math.max(anchor.a.w, anchor.a.h), 1 / 1.1);
    return {
      from,
      to: 'year',
      tiles: keep(list, width, height),
      start: at,
      zoom: { x: at.x, y: at.y, k: 1 / grow },
      grow,
      width,
      height,
      fromRoot: grid,
      toRoot: yearBox,
      commit: async () => {
        year.scrollTop = scrollB;
        level = 'year';
        await tick();
        year.scrollTop = scrollB;
      },
      release: freeze(grid),
      texts: [],
    };
  };

  // the photo of the year under `at` (or `id`), and its month in the timeline
  const yearAnchor = (at: { x: number; y: number }, id?: string) => {
    if (!yearGrid || years.length === 0) {
      return;
    }
    const plan = yearPlan;
    const near = yearNear(plan.layout, yearGrid.scrollTop, box.height);
    if (near.length === 0) {
      return;
    }
    const anchor = pickNear(near, at, id ? (item) => item.rep.id === id : undefined);
    const month = timelineManager?.months.find(
      (candidate) =>
        candidate.yearMonth.year === Number(anchor.rep.from.slice(0, 4)) &&
        candidate.yearMonth.month === Number(anchor.rep.from.slice(5, 7)),
    );
    return { anchor, month };
  };

  // a tap on a year photo is coming: have its month ready, so the change does not start by waiting on the network
  const prepare = (id: string) => {
    const rep = years.flatMap((year) => year.reps).find((candidate) => candidate.id === id);
    const month =
      rep &&
      timelineManager?.months.find(
        (candidate) =>
          candidate.yearMonth.year === Number(rep.from.slice(0, 4)) &&
          candidate.yearMonth.month === Number(rep.from.slice(5, 7)),
      );
    if (month && !month.isLoaded) {
      void timelineManager?.loadTimelineMonth(month.yearMonth, { cancelable: false });
    }
  };

  // year → month or all: back where that level was left when nothing moved since, else into the photo under `at`
  // (its month loaded: see goTo)
  const beginFromYear = (
    to: 'all' | 'month',
    at: { x: number; y: number },
    anchorId?: string,
    spot?: Spot,
  ): Session | undefined => {
    const grid = gridOf();
    const year = yearGrid;
    if (!grid || !year || !yearBox || years.length === 0) {
      return;
    }
    const { width, height } = box;
    const plan = planTimeline(timelineManager!, to, width, desktop);
    const yp = yearPlan;
    const scrollA = year.scrollTop;
    let land: { id: string; absolute: Rect; top: number } | undefined;
    const kept = spot?.id ? locate(spot.id) : undefined;
    if (kept && spot?.id && spot.top !== undefined) {
      const r = plan.runOf(kept.m).rect(0, kept.d, kept.i);
      land = { id: spot.id, absolute: { ...r, y: r.y + plan.tops[kept.m] }, top: spot.top };
    } else {
      const found = yearAnchor(at, anchorId);
      const where = found?.month?.isLoaded ? locate(found.anchor.rep.id) : undefined;
      if (!found || !where) {
        return;
      }
      const r = plan.runOf(where.m).rect(0, where.d, where.i);
      const v = clamp((at.y - found.anchor.a.y) / found.anchor.a.h, 1);
      land = { id: found.anchor.rep.id, absolute: { ...r, y: r.y + plan.tops[where.m] }, top: at.y - v * r.h };
    }
    const landing = land;
    const scrollB = clamp(landing.absolute.y - landing.top, Math.max(0, plan.total - height));
    const list: Tile[] = [];
    const ids = new SvelteSet<string>();
    for (const { asset, b } of plan.timelineThen(scrollB, height)) {
      ids.add(asset.id);
      const slot = yp.slot(asset);
      list.push({
        id: asset.id,
        thumbhash: asset.thumbhash,
        a: slot ? { ...slot.rect, y: slot.rect.y - scrollA } : { ...b, y: OFF },
        b,
        opA: slot && slot.rep.id !== asset.id ? 0 : 1,
        opB: 1,
      });
    }
    for (const { rep, a } of yearNear(yp.layout, scrollA, height)) {
      if (!ids.has(rep.id)) {
        list.push({ id: rep.id, thumbhash: rep.thumbhash, a, b: { ...a, y: OFF }, opA: 1, opB: 1 });
      }
    }
    const landTop = landing.absolute.y - scrollB;
    const grow = Math.max(1.1, Math.max(landing.absolute.w, landing.absolute.h) / yp.layout.size);
    return {
      from: 'year',
      to,
      tiles: keep(list, width, height),
      start: at,
      zoom: { x: at.x, y: at.y, k: 1 / grow },
      grow,
      width,
      height,
      fromRoot: yearBox,
      toRoot: grid,
      commit: () => landTimeline(to, landing.id, landTop),
      release: freeze(year),
      texts: [],
    };
  };

  // ---- the rings ----

  // year ↔ rings: the page rolls up into the rings, or unrolls from them to `year` (else the ring under `at`)
  const beginCurl = (
    toRings: boolean,
    at: { x: number; y: number },
    year?: number,
    spot?: Spot,
  ): Session | undefined => {
    const grid = yearGrid;
    if (!overview || !grid || !yearBox || !ringsBox || years.length === 0) {
      return;
    }
    const { width, height } = box;
    const rings = ringLayout(overview.rings, width, height, inset, desktop ? amberOptions.size : undefined);
    const plan = yearPlan;
    const bandHeight = YEAR_LANES * (plan.layout.size + YEAR_GAP) - YEAR_GAP;
    let scroll = grid.scrollTop;
    if (!toRings && year === undefined && spot?.scroll !== undefined) {
      scroll = clamp(spot.scroll, Math.max(0, plan.total - height));
    } else if (!toRings) {
      const under = ringAt(rings, at.x, at.y);
      const target = year ?? (under === undefined ? undefined : rings.years[under]) ?? years[0].year;
      const band =
        plan.layout.bands[
          Math.max(
            0,
            years.findIndex((candidate) => candidate.year === target),
          )
        ];
      scroll = scrollFor({ absoluteTop: band.top, total: plan.total, height, top: (height - bandHeight) / 2 });
    }
    const cx = YEAR_MARGIN + (width - 2 * YEAR_MARGIN) / 2;
    const bandOf = (b: number): CurlBand | undefined => {
      const ring = rings.years.indexOf(years[b].year);
      if (ring === -1) {
        return;
      }
      return { baseline: plan.layout.bands[b].top + bandHeight / 2 - scroll, cx, R: rings.R[ring] };
    };
    // the oldest year, the innermost ring: the others roll round it
    const ref = bandOf(years.length - 1) ?? { baseline: plan.layout.height - scroll, cx, R: rings.R[0] };
    // every year's ribbon (on the screen or not: they all roll into the rings), its months where the year lays them
    const ribbons: Ribbon[] = [];
    for (const [b, band] of plan.layout.bands.entries()) {
      const curlBand = bandOf(b);
      if (curlBand) {
        ribbons.push({
          band: curlBand,
          xs: [...band.ticks.map((tick) => tick.x - cx), width - YEAR_MARGIN - cx],
          colors: rings.ribbons[rings.years.indexOf(years[b].year)],
        });
      }
    }
    // every year's photos, on the screen or not, drawn with the ribbons on one canvas by one loop: one picture, one
    // clock (the photos on the screen were elements animated on the compositor, the rest drawn on the main thread,
    // and the two rolled out of step). Each to its place on its ring as the rings have it (ringPhotos); the further
    // photos out from behind the slot standing for them
    const onRings = ringsView?.rollPhotos() ?? ringPhotos(rings, years);
    const slots: Swarm[] = [];
    const more: Swarm[] = [];
    for (const [b, band] of plan.layout.bands.entries()) {
      const curlBand = bandOf(b);
      if (!curlBand) {
        continue;
      }
      const ring = rings.years.indexOf(years[b].year);
      const dot = (photo: (typeof onRings)[number]) => {
        const rect = band.rects[photo.slot];
        return {
          s3: rect.x + rect.w / 2 - cx,
          o3: curlBand.baseline - (rect.y - scroll + rect.h / 2),
          arcWidth: photo.arcWidth,
          radius: curlBand.R,
          s4: (photo.tau - 0.5) * 2 * rings.span * curlBand.R,
          o4: 0,
          color: averageColor(photo.thumbhash) ?? 'rgb(128,128,128)',
          id: photo.id,
          thumbhash: photo.thumbhash,
        };
      };
      const own = onRings.filter((photo) => photo.ring === ring);
      slots.push({ band: curlBand, dots: own.filter((photo) => !photo.more).map((photo) => dot(photo)) });
      more.push({ band: curlBand, dots: own.filter((photo) => photo.more).map((photo) => dot(photo)) });
    }
    if (slots.length === 0) {
      return;
    }
    return {
      from: toRings ? 'year' : 'rings',
      to: toRings ? 'rings' : 'year',
      tiles: [],
      start: at,
      zoom: { x: at.x, y: at.y, k: 1 },
      grow: toRings ? 0.45 : 1 / 0.45,
      width,
      height,
      fromRoot: toRings ? yearBox : ringsBox,
      toRoot: toRings ? ringsBox : yearBox,
      commit: async () => {
        if (toRings) {
          level = 'rings';
          return;
        }
        grid.scrollTop = scroll;
        level = 'year';
        await tick();
        grid.scrollTop = scroll;
      },
      release: freeze(grid),
      curl: {
        toRings,
        ref,
        C: rings.C,
        ribbons,
        shape: { bandHeight, thickness: rings.thickness, span: rings.span },
        slots,
        more,
        sizes: { slot: plan.layout.size, dot: rings.photo },
      },
      texts: [],
    };
  };

  // ---- where each level was ----

  // a photo's month, day and place in the timeline (its month loaded)
  const locate = (id: string) => {
    const manager = timelineManager;
    const month = manager?.getTimelineMonthByAssetId(id);
    if (!manager || !month) {
      return;
    }
    const m = manager.months.indexOf(month);
    for (const [d, day] of month.timelineDays.entries()) {
      const i = day.viewerAssets.findIndex((viewerAsset) => viewerAsset.id === id);
      if (i !== -1) {
        return { m, d, i };
      }
    }
  };

  // Each level remembers where it was when it was left, and a change by the switch goes back there as long as
  // nothing moved in between (a scroll, a tap on a photo or a ring, a pinch): going all → month → year → all ends on
  // the photos it started from. Without it every change took the photo in the middle of the screen as its anchor,
  // a different one each time, and a few taps on the switch drifted far from where they began.
  let epoch = 0;
  const memory = new SvelteMap<LensLevel, Spot & { epoch: number }>();
  let arrived: { level: LensLevel; spot: Spot } | undefined;

  const spotOf = (of: LensLevel): Spot | undefined => {
    if (of === 'rings') {
      return {};
    }
    if (of === 'year') {
      return yearGrid ? { scroll: yearGrid.scrollTop } : undefined;
    }
    const grid = gridOf();
    if (!grid || !timelineManager) {
      return;
    }
    let first: Found | undefined;
    // (the screen only, give or take: the first photo on it is all this wants)
    for (const item of timelineNow(timelineManager!, grid, box.height, 0.25, 1)) {
      if (item.a.y + item.a.h <= 0) {
        continue;
      }
      if (!first || item.a.y < first.a.y - 0.5 || (Math.abs(item.a.y - first.a.y) <= 0.5 && item.a.x < first.a.x)) {
        first = item;
      }
    }
    return first ? { id: first.asset.id, top: first.a.y } : undefined;
  };
  const sameSpot = (p: Spot, q: Spot) =>
    p.id === q.id && Math.abs((p.top ?? 0) - (q.top ?? 0)) <= 2 && Math.abs((p.scroll ?? 0) - (q.scroll ?? 0)) <= 2;

  // leaving the level for `to`: remember this one, and give back where `to` was if that still holds. jump: the change
  // goes to a place of its own (a tapped photo or ring, the fingers of a pinch)
  const depart = (to: LensLevel, jump: boolean) => {
    const here = spotOf(level);
    const moved = !arrived || arrived.level !== level || !here || !sameSpot(here, arrived.spot);
    if (moved || jump) {
      epoch++;
    }
    if (here) {
      memory.set(level, { ...here, epoch });
    }
    const spot = memory.get(to);
    return !jump && spot?.epoch === epoch ? spot : undefined;
  };

  // ---- the change ----

  // a change built: its layer up, the levels' own photos and titles out of sight
  const install = (built: Session) => {
    for (const tile of built.tiles) {
      tile.color = averageColor(tile.thumbhash);
    }
    session = built;
    tiles = built.tiles;
    progress = 0;
    mid = built.start;
    moving = true;
    clearTimeout(quietTimer);
    quiet = true;
    transit = [...new Set([viewOf(built.from), viewOf(built.to)])];
    layered = true;
    // rolling up into the rings: they show from now on, but the roll draws their picture until it ends (rolling
    // down from them, their picture stays until the roll's first frame is drawn: see carry)
    if (built.curl?.toRings) {
      ringsView?.reveal(0, 0);
    }
  };

  const begin = (
    to: LensLevel,
    at: { x: number; y: number },
    { anchorId, year, spot }: { anchorId?: string; year?: number; spot?: Spot } = {},
  ) => {
    if (!timelineManager || session || to === level) {
      return false;
    }
    const from = level;
    const vf = viewOf(from);
    const vt = viewOf(to);
    let built: Session | undefined;
    if (vf === 'timeline' && vt === 'timeline') {
      built = beginTimeline(from as 'all' | 'month', to as 'all' | 'month', at, anchorId, spot);
    } else if (vf === 'timeline' && vt === 'year') {
      built = beginToYear(from, at, anchorId, spot);
    } else if (vf === 'year' && vt === 'timeline') {
      built = beginFromYear(to as 'all' | 'month', at, anchorId, spot);
    } else if (vf === 'year' && vt === 'rings') {
      built = beginCurl(true, at);
    } else if (vf === 'rings' && vt === 'year') {
      built = beginCurl(false, at, year, spot);
    }
    if (!built) {
      return false;
    }
    install(built);
    return true;
  };

  // how far rolled up (0: the year, 1: the rings) at t
  const rolled = (current: Session, t: number) => clamp(current.curl?.toRings ? t : 1 - t, 1);
  // the rings' marks and lettering (their picture is the roll's last frame itself), as the design has them:
  // rolling up, in only once the rings have all but closed (86-100%: earlier they lay over ribbons still
  // open, the spring being past 60% in a third of its time); rolling down, out over the first half
  const marksAt = (current: Session, t: number) =>
    current.curl?.toRings ? smooth01((t - 0.86) / 0.14) : 1 - smooth01(t / 0.5);

  const onScreen = (r: DOMRect, frame: DOMRect) => r.bottom > frame.top && r.top < frame.bottom && r.height > 0;
  const rectIn = (r: DOMRect, frame: DOMRect): Rect => ({
    x: r.left - frame.left,
    y: r.top - frame.top,
    w: r.width,
    h: r.height,
  });

  const copyTitles = (current: Session, dir: Text['dir']) => {
    if (!layer) return [];
    const root = dir === 'out' ? current.fromRoot : current.toRoot;
    const frame = layer.getBoundingClientRect();
    const created: Text[] = [];
    const sources = [...root.querySelectorAll<HTMLElement>('[data-n5-chrome="title"]')];
    const own = root.querySelector<HTMLElement>('[data-n5-top]');
    if (own && !current.top?.el) {
      sources.push(own);
    }
    // every place read first, every copy made after: reading one between two writes lays the page out again each
    // time (a hundred milliseconds and more on leaving the year, with its titles and its months)
    const seen = sources
      .map((element) => ({ element, r: element.getBoundingClientRect() }))
      .filter(({ r }) => onScreen(r, frame));
    const copies = document.createDocumentFragment();
    for (const { element, r } of seen) {
      const rect = rectIn(r, frame);
      const copy = element.cloneNode(true) as HTMLElement;
      delete copy.dataset.n5Chrome;
      delete copy.dataset.n5Top;
      copy.classList.add('n5-lens-text');
      Object.assign(copy.style, {
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        right: 'auto',
        bottom: 'auto',
        width: `${rect.w}px`,
        height: `${rect.h}px`,
        margin: '0',
        transformOrigin: '0 0',
      });
      copies.append(copy);
      created.push({ el: copy, rect, dir, animations: [] });
    }
    layer.querySelector('[data-lens-titles]')!.append(copies);
    current.texts.push(...created);
    return created;
  };

  const carry = (current: Session) => {
    if (!layer) {
      return;
    }
    const backdrop = layer.querySelector('[data-lens-backdrop]')!;
    if (current.curl) {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(current.width * ratio);
      canvas.height = Math.round(current.height * ratio);
      canvas.className = 'n5-lens-ribbon';
      backdrop.prepend(canvas);
      current.curl.canvas = canvas;
    }
    const card = gridOf()?.querySelector<HTMLElement>('[data-n5-top]');
    const h = timelineManager?.topSectionHeight ?? 0;
    if (current.top && card && h > 0 && !(current.top.a <= -h && current.top.b <= -h)) {
      const copy = card.cloneNode(true) as HTMLElement;
      delete copy.dataset.n5Top;
      copy.classList.add('n5-lens-top');
      copy.style.width = `${current.width}px`;
      backdrop.prepend(copy);
      current.top.el = copy;
    }
    copyTitles(current, 'out');
    if (!current.jump) draw();
    if (current.jump && !current.jump.toRings && !current.jump.relaid) {
      copyTitles(current, 'in');
    }
  };

  const place = (current: Session, tile: Tile, t: number, shift: { dx: number; dy: number }) => {
    const a = { ...tile.a, x: tile.a.x + shift.dx, y: tile.a.y + shift.dy };
    const p = placeMorph(a, tile.b, t, current.zoom, current.width, current.height);
    // a photo going into its year slot (or coming out of it) is gone (or there) by half way
    const seen =
      tile.opA === tile.opB ? tile.opA : tile.opA > tile.opB ? 1 - smooth01(t / 0.45) : smooth01((t - 0.4) / 0.6);
    return { ...p, op: p.op * seen };
  };
  const basis = ({ a, b }: Tile) => {
    if (a.w !== a.h) return a;
    return b.w !== b.h || b.w > a.w ? b : a;
  };
  const tileFrame = (tile: Tile, p: Rect) => {
    const { w, h } = basis(tile);
    const x = p.x + (p.w - w) / 2;
    const y = p.y + (p.h - h) / 2;
    const scale = Math.max(p.w / w, p.h / h);
    const transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${scale.toFixed(5)})`;
    if (w === h || scale <= 0) return { transform };
    const dy = Math.max(0, (h - p.h / scale) / 2);
    const dx = Math.max(0, (w - p.w / scale) / 2);
    return { transform, clipPath: `inset(${dy.toFixed(2)}px ${dx.toFixed(2)}px)` };
  };
  const topTransform = (current: Session, t: number, dy = 0) =>
    `translate3d(0,${lerp(current.top!.a + dy, current.top!.b, t).toFixed(2)}px,0)`;

  // a title moves as its level's layout does (a photo seen at one end only: morph.ts): going out, the layout left
  // scaled towards the level to come; coming in, the layout to come from the scale of the one left. Straight in t.
  const placeText = (current: Session, text: Text, t: number, shift: { dx: number; dy: number }) => {
    const { x: ox, y: oy, k } = current.zoom;
    const u = clamp(t, 1);
    if (text.dir === 'out') {
      const x = text.rect.x + shift.dx;
      const y = text.rect.y + shift.dy;
      return {
        x: lerp(x, ox + (x - ox) / k, t),
        y: lerp(y, oy + (y - oy) / k, t),
        s: lerp(1, 1 / k, t),
        op: 1 - smooth01(u / 0.4),
      };
    }
    return {
      x: lerp(ox + (text.rect.x - ox) * k, text.rect.x, t),
      y: lerp(oy + (text.rect.y - oy) * k, text.rect.y, t),
      s: lerp(k, 1, t),
      op: smooth01((u - 0.45) / 0.55),
    };
  };
  const textTransform = (text: Text, p: { x: number; y: number; s: number }) =>
    `translate3d(${(p.x - text.rect.x).toFixed(2)}px,${(p.y - text.rect.y).toFixed(2)}px,0) scale(${p.s.toFixed(4)})`;

  // One frame of the roll at t, everything from the one t: the ribbons (unseen behind the years, there by the rings),
  // every year's photos on them (in the order the rings draw them: their last frame is the rings' picture), the
  // titles of the year going or coming, and the rings' marks.
  const drawRoll = (current: Session, t: number) => {
    const curl = current.curl;
    const ctx = curl?.canvas?.getContext('2d');
    if (!curl?.canvas || !ctx) {
      return;
    }
    const ratio = curl.canvas.width / current.width;
    const u = rolled(current, t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, curl.canvas.width, curl.canvas.height);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    paintRibbons(ctx, curl.ribbons, curl.ref, curl.C, u, curl.shape, {
      alpha: smooth01(u / 0.6),
      dark: document.documentElement.classList.contains('dark'),
    });
    const view = { width: curl.canvas.width / ratio, height: curl.canvas.height / ratio };
    const base = ctx.getTransform();
    const drawPhoto =
      (getImage: typeof thumb) => (dot: SwarmDot, x: number, y: number, size: number, angle: number) => {
        const image = dot.id ? getImage(dot.id, dot.thumbhash ?? null) : undefined;
        if (dot.arcWidth !== undefined && dot.radius && u > 0.36) {
          paintFrame(
            ctx,
            base,
            image,
            dot.color,
            x,
            y,
            angle,
            dot.radius,
            lerp(size, dot.arcWidth, smooth01((u - 0.36) / 0.63)),
            size,
          );
        } else {
          paintPhoto(ctx, base, image, dot.color, x, y, size, angle);
        }
      };
    // the further photos first, under the slots they come out from behind: their size on the rings all the way (a
    // slot's size, their thumbhashes were large blurs), in by the time they are out (drawn whole from the start,
    // their edges showed round the slots)
    paintSwarms(
      ctx,
      curl.more,
      curl.ref,
      curl.C,
      u,
      { slot: curl.sizes.dot, dot: curl.sizes.dot },
      smooth01(u / 0.35),
      drawPhoto(hashThumb),
      view,
    );
    paintSwarms(ctx, curl.slots, curl.ref, curl.C, u, curl.sizes, 1, drawPhoto(thumb), view);
    ctx.setTransform(base);
    for (const text of current.texts) {
      const p = placeText(current, text, t, { dx: 0, dy: 0 });
      text.el.style.transform = textTransform(text, p);
      text.el.style.opacity = p.op.toFixed(3);
    }
    ringsView?.reveal(0, marksAt(current, t));
  };

  // one frame of the pinch: the level left follows the fingers, the level to come is where it will be
  const draw = () => {
    const current = session;
    if (!current) {
      return;
    }
    if (current.curl) {
      drawRoll(current, progress);
      return;
    }
    const shift = { dx: mid.x - current.start.x, dy: mid.y - current.start.y };
    for (const tile of current.tiles) {
      if (!tile.el) {
        continue;
      }

      const p = place(current, tile, progress, shift);
      Object.assign(tile.el.style, tileFrame(tile, p));
      tile.el.style.opacity = p.op.toFixed(3);
    }
    for (const text of current.texts) {
      const p = placeText(current, text, progress, shift);
      text.el.style.transform = textTransform(text, p);
      text.el.style.opacity = p.op.toFixed(3);
    }
    if (current.top?.el) {
      current.top.el.style.transform = topTransform(current, progress, shift.dy);
    }
  };

  let frame = 0;
  const schedule = () => {
    if (!frame) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        draw();
      });
    }
  };

  // the photos a level shows on screen, decoded (so the hand-over does not show a blank grid for a frame)
  const drawn = async (of: LensLevel) => {
    const root = viewOf(of) === 'year' ? yearGrid : gridOf();
    const bounds = root?.getBoundingClientRect();
    if (!bounds) return;
    const images = [...(root?.querySelectorAll<HTMLImageElement>('img') ?? [])].filter((image) => {
      return !image.complete && onScreen(image.getBoundingClientRect(), bounds);
    });
    // most are already in the browser's cache: only wait on the ones that are not, and never for long
    if (images.length > 0) {
      await Promise.race([Promise.all(images.map((image) => image.decode().catch(() => {}))), delay(80)]);
    }
  };

  // at the year level, the month of the photo in the middle is the one "month" goes into: have it ready
  const prefetchMiddle = () => {
    if (level !== 'year' || session) {
      return;
    }
    const found = yearAnchor(middle());
    if (found?.month && !found.month.isLoaded) {
      void timelineManager?.loadTimelineMonth(found.month.yearMonth, { cancelable: false });
    }
  };
  $effect(() => {
    const grid = yearGrid;
    if (!grid) {
      return;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onScroll = () => {
      clearTimeout(timer);
      timer = setTimeout(prefetchMiddle, 200);
    };
    grid.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      clearTimeout(timer);
      grid.removeEventListener('scroll', onScroll);
    };
  });

  // ---- the timeline and the rings in one take ----

  // The design's ring jump: no stop at the year. The camera pulls back around a fixed point, logarithmically, until the
  // photo in the middle of the screen is its dot on its ring: the photos on the screen shrink towards it and go, the
  // rings come in from far too big to their size. `of`: the timeline's level (as it lies under the rings, for the way
  // back).
  const beginJump = (
    of: 'all' | 'month',
    toRings: boolean,
    at: { x: number; y: number },
    spot?: Spot,
  ): Session | undefined => {
    const grid = gridOf();
    if (!grid || !ringsBox || !overview) {
      return;
    }
    const { width, height } = box;
    const rings = ringLayout(overview.rings, width, height, inset, desktop ? amberOptions.size : undefined);
    // the photos the take is about: the timeline's as it lies; or, back from the rings to the level it was not left
    // at, as it will lie there (where that level was, else its first photo now kept where it is)
    let photos: { asset: TimelineAsset; a: Rect }[] = timelineNow(timelineManager!, grid, height);
    let land: (() => Promise<void>) | undefined;
    if (!toRings && of !== timelineLevel) {
      const where = spot?.id ? spot : spotOf(timelineLevel);
      const kept = where?.id ? locate(where.id) : undefined;
      if (!where?.id || !kept) {
        return;
      }
      const id = where.id;
      const plan = planTimeline(timelineManager!, of, width, desktop);
      const r = plan.runOf(kept.m).rect(0, kept.d, kept.i);
      const scroll = clamp(r.y + plan.tops[kept.m] - (where.top ?? 0), Math.max(0, plan.total - height));
      photos = plan.timelineThen(scroll, height).map(({ asset, b }) => ({ asset, a: b }));
      land = () => landTimeline(of, id, r.y + plan.tops[kept.m] - scroll);
    }
    const relaid = land !== undefined;
    const seen = photos.filter(
      (item) => item.a.y + item.a.h > 0 && item.a.y < height && rings.years.includes(item.asset.localDateTime.year),
    );
    if (seen.length === 0) {
      return;
    }
    const anchor = pickNear(seen, at);
    const point =
      ringsView?.pointOf(anchor.asset.id, localIso(anchor.asset.localDateTime)) ??
      ringPoint(
        rings,
        rings.years.indexOf(anchor.asset.localDateTime.year),
        tauOf(localIso(anchor.asset.localDateTime)),
      );
    const k = Math.max(1.05, Math.max(anchor.a.w, anchor.a.h) / rings.photo);
    const ax = anchor.a.x + anchor.a.w / 2;
    const ay = anchor.a.y + anchor.a.h / 2;
    const reach = 0.6 * Math.hypot(width, height);
    const list: Tile[] = seen.map((item) => ({
      id: item.asset.id,
      thumbhash: item.asset.thumbhash,
      a: item.a,
      b: item.a,
      opA: toRings ? 1 : 0,
      opB: 1,
      far:
        item === anchor
          ? undefined
          : clamp(Math.hypot(item.a.x + item.a.w / 2 - ax, item.a.y + item.a.h / 2 - ay) / reach, 1),
    }));
    return {
      from: toRings ? of : 'rings',
      to: toRings ? 'rings' : of,
      tiles: list,
      start: at,
      // the point that stays put: where the photo is now and where its dot will be, k apart in size
      zoom: { x: (ax - k * point.x) / (1 - k), y: (ay - k * point.y) / (1 - k), k },
      grow: toRings ? 1 / k : k,
      width,
      height,
      fromRoot: toRings ? grid : ringsBox,
      toRoot: toRings ? ringsBox : grid,
      commit:
        land ??
        (async () => {
          level = toRings ? 'rings' : of;
          await tick();
        }),
      release: toRings ? freeze(grid) : () => {},
      texts: [],
      jump: { toRings, relaid },
    };
  };

  // one frame of the take, u from the timeline (0) to the rings (1)
  const drawJump = (current: Session, u: number) => {
    const { x: zx, y: zy, k } = current.zoom;
    // the rings' size against their own (k → 1), and the timeline's against its own (1 → 1 / k)
    const S = k ** (1 - u);
    const m = S / k;
    if (scene) scene.style.transform = `translate3d(${zx * (1 - m)}px,${zy * (1 - m)}px,0) scale(${m})`;
    for (const tile of current.tiles) {
      if (!tile.el) continue;
      const opacity =
        tile.far === undefined ? 1 - smooth01((u - 0.9) / 0.1) : 1 - smooth01((u - 0.18) / (0.62 - 0.2 * tile.far));
      tile.el.style.opacity = opacity.toFixed(3);
    }
    const opacity = (1 - smooth01((u - 0.18) / 0.44)).toFixed(3);
    for (const item of current.texts) item.el.style.opacity = opacity;
    ringsView?.view({ s: S, x: zx, y: zy });
    // the rings come in later: their ribbons from a quarter of the way, their lettering (the years, the total)
    // only near their own size, not several times too big
    if (ringsBox) {
      ringsBox.style.opacity = smooth01((u - 0.24) / 0.62).toFixed(3);
    }
    ringsView?.reveal(1, smooth01((u - 0.62) / 0.38));
  };

  // the take, frame by frame along the spring (nothing is laid out meanwhile: the timeline lies as it was)
  const runJump = async (current: Session, duration: number) => {
    const { toRings, relaid } = current.jump!;
    let committing: Promise<void> | undefined;
    const began = performance.now();
    mark('start');
    await new Promise<void>((resolve) => {
      const step = () => {
        const x = clamp((performance.now() - began) / duration, 1);
        const t = springAt(x, duration);
        follow(current, t);
        drawJump(current, toRings ? t : 1 - t);
        if (relaid && !committing && t >= 0.95) committing = current.commit();
        if (x < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
    await (committing ?? current.commit());
    const late = current.jump!.relaid
      ? [...current.toRoot.querySelectorAll<HTMLElement>('[data-n5-chrome="title"], [data-n5-top]')]
      : [];
    for (const element of late) {
      element.style.transition = 'none';
      element.style.opacity = '0';
    }
    await finish(current, 1);
    for (const element of late) {
      element.style.transition = 'opacity 200ms ease-out';
      element.style.opacity = '';
    }
    setTimeout(() => {
      for (const element of late) {
        element.style.transition = '';
      }
    }, 280);
  };

  // the hand-over at the end of a change, made (1) or not (0)
  const finish = async (current: Session, target: 0 | 1) => {
    // the photos the layer never carried (a month holds far more than the year's slots): they have nowhere to come
    // from, so they fade in instead of appearing in one frame
    const carried = new Set([
      ...current.tiles.map((tile) => tile.id),
      ...(current.curl?.slots.flatMap((slot) => slot.dots.map((dot) => dot.id ?? '')) ?? []),
    ]);
    const root = current.to === 'year' ? yearGrid : gridOf();
    const bounds = target && current.to !== 'rings' && root?.getBoundingClientRect();
    const fresh = bounds
      ? [...(root?.querySelectorAll<HTMLElement>('[data-asset-id], [data-lens-id]') ?? [])].filter((element) => {
          const id = element.dataset.assetId ?? element.dataset.lensId;
          if (!id || carried.has(id)) {
            return false;
          }
          const r = element.getBoundingClientRect();
          return onScreen(r, bounds);
        })
      : [];
    for (const element of fresh) {
      element.style.transition = 'none';
      element.style.opacity = '0';
    }

    // the hand-over, in one frame: the level's own photos for the layer's (the same photos in the same places), its
    // titles already there
    current.release(target === 1);
    // (the rings' own picture back, under the roll's last frame, which it is)
    ringsView?.reveal(1, 1);
    moving = false;
    textIn = true;
    transit = undefined;
    session = undefined;
    tiles = [];
    layered = false;
    progress = 0;
    await tick();
    ringsView?.view();
    if (ringsBox) {
      ringsBox.style.opacity = '';
    }
    if (target === 1) {
      const spot = spotOf(current.to);
      arrived = spot ? { level: current.to, spot } : undefined;
    }
    mark('done');
    await nextFrame();
    textIn = false;
    for (const element of fresh) {
      element.style.transition = 'opacity 220ms ease-out';
      element.style.opacity = '';
    }
    setTimeout(() => {
      for (const element of fresh) {
        element.style.transition = '';
      }
    }, 300);
    quietTimer = setTimeout(() => (quiet = false), 1200);
    if (level === 'year' || level === 'rings') {
      prefetchMiddle();
      // what the year and the rings show, brought up to date for the next time (never awaited on a tap)
      void lensOverview.load();
    }
  };

  // let go (or the switch, or a tap): to the level to come (1) or back (0), on the compositor.
  // In order: the move starts and is on the screen; only then is the level to come laid out underneath (hidden), its
  // work no longer holding the first frame back; its titles join the move from wherever it has got to; and when the
  // move ends everything is already in place, so the layer just goes.
  const settle = async (target: 0 | 1, duration: number) => {
    const current = session;
    if (!current) {
      return;
    }
    if (current.curl) {
      return runRoll(current, target, duration);
    }
    const from = progress;
    // the aperture along (the photos move on the compositor; it is drawn, a frame at a time)
    const began = performance.now();
    const steer = () => {
      const x = clamp((performance.now() - began) / duration, 1);
      follow(current, lerp(from, target, springAt(x, duration)));
      if (x < 1 && session === current) {
        requestAnimationFrame(steer);
      }
    };
    requestAnimationFrame(steer);
    const shift = { dx: mid.x - current.start.x, dy: mid.y - current.start.y };
    // where the change is at k of the way (the fingers' shift goes as the change does)
    const at = (k: number) => ({ t: lerp(from, target, k), shift: { dx: shift.dx * (1 - k), dy: shift.dy * (1 - k) } });
    // the design's spring (motion.ts): at x of the time
    const sample = (x: number) => at(springAt(x, duration));
    // the moves run the spring on the compositor as its two bézier pieces (springFrames; never linear(), which Safari
    // runs on the main thread, stalling with the level laid out meanwhile); the fades are sampled from it, linearly
    const timed: KeyframeAnimationOptions = { duration, easing: 'linear', fill: 'forwards' };
    const ends = [sample(0), sample(1)];
    const animations: Animation[] = [];
    for (const tile of current.tiles) {
      if (!tile.el) {
        continue;
      }
      // every other photo runs straight between its ends (morph.spec.ts): the spring's keyframes, the curve between
      // them left to the browser
      const [a, b] = ends.map(({ t, shift }) => place(current, tile, t, shift));
      animations.push(
        tile.el.animate(
          springFrames((k) => {
            const { t, shift } = at(k);
            return tileFrame(tile, place(current, tile, t, shift));
          }, duration),
          timed,
        ),
      );
      // a photo that fades needs its curve; one that does not keeps the opacity it is drawn with
      if (a.op === b.op) continue;
      const frames = Array.from({ length: 5 }, (_, i) => {
        const { t, shift } = sample(i / 4);
        return { opacity: place(current, tile, t, shift).op };
      });
      animations.push(tile.el.animate(frames, timed));
    }
    if (current.top?.el) {
      const top = current.top.el;
      animations.push(
        top.animate(
          springFrames((k) => {
            const { t, shift } = at(k);
            return { transform: topTransform(current, t, shift.dy) };
          }, duration),
          timed,
        ),
      );
    }
    const animateText = (text: Text) => {
      text.animations.push(
        text.el.animate(
          springFrames((k) => {
            const { t, shift } = at(k);
            return { transform: textTransform(text, placeText(current, text, t, shift)) };
          }, duration),
          timed,
        ),
        text.el.animate(
          Array.from({ length: 7 }, (_, i) => {
            const { t, shift } = sample(i / 6);
            return { opacity: placeText(current, text, t, shift).op };
          }),
          timed,
        ),
      );
      animations.push(...text.animations);
    };
    for (const text of current.texts) {
      animateText(text);
    }
    mark('start');
    if (target === 1) {
      await nextFrame();
      await nextFrame();
      mark('moving');
      // a photo not loaded yet shows what its thumbnail will show meanwhile (its thumbhash), not a flat colour
      for (const tile of current.tiles) {
        if (tile.el && !tile.el.complete && tile.thumbhash) {
          tile.el.style.backgroundImage = `url(${placeholder(tile.thumbhash)})`;
        }
      }
      await current.commit();
      mark('committed');
      if (layer) {
        const base = animations[0]?.startTime ?? null;
        for (const text of copyTitles(current, 'in')) {
          animateText(text);
          if (base !== null) {
            for (const animation of text.animations) {
              animation.startTime = base;
            }
          }
        }
      }
      await drawn(current.to);
    }
    await Promise.all(animations.map((animation) => animation.finished.catch(() => {})));

    await finish(current, target);
  };

  // The roll between the year and the rings, as the design has it: one loop draws every frame from one t (spring
  // timed), the photos, the ribbons, the titles and the marks together. Nothing of it runs on another clock.
  const runRoll = async (current: Session, target: 0 | 1, duration: number) => {
    const from = progress;
    const began = performance.now();
    let committing: Promise<void> | undefined;
    mark('start');
    await new Promise<void>((resolve) => {
      const step = () => {
        if (session !== current) {
          resolve();
          return;
        }
        const x = clamp((performance.now() - began) / duration, 1);
        progress = lerp(from, target, springAt(x, duration));
        follow(current, progress);
        drawRoll(current, progress);
        if (target === 1 && !committing) {
          // the level come to, set under the roll (cheap: a scroll, or the rings shown), its titles then joining it
          mark('moving');
          committing = current.commit().then(() => {
            mark('committed');
            if (!layer || current.curl?.toRings) {
              return;
            }
            for (const text of copyTitles(current, 'in')) text.el.style.opacity = '0';
          });
        }
        if (x < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
    await committing;
    if (target === 1 && !current.curl?.toRings) {
      await drawn(current.to);
    }
    await finish(current, target);
  };

  const jumpTo = async (to: LensLevel) => {
    const toRings = to === 'rings';
    if (busy) {
      return false;
    }
    busy = true;
    try {
      mark('tap');
      ringsWanted = true;
      // Wait for a changed width or filter, but let the idle refresh handle age.
      await lensOverview.load(Infinity);
      await tick();
      if (!ringsView || years.length === 0) {
        return false;
      }
      measure();
      const of = toRings ? (level as 'all' | 'month') : (to as 'all' | 'month');
      const built = beginJump(of, toRings, middle(), depart(to, false));
      if (!built) {
        return false;
      }
      install(built);
      mark('begun');
      await tick();
      mark('rendered');
      carry(built);
      drawJump(built, toRings ? 0 : 1);
      mark('carried');
      // slower than the other changes: from a photo to its dot on its ring is some thirty times smaller
      await runJump(built, desktop && reduceDeskMotion() ? 1 : 780);
      return true;
    } finally {
      busy = false;
    }
  };

  // the level switch, a tap on a photo (month → all, year → month) or a ring (rings → year): the change without
  // fingers. A tap goes to what was tapped; the switch goes back to where that level was, or else keeps the photo in
  // the middle of the screen where it is.
  let switching: Promise<void> | undefined;
  let nextLevel: LensLevel | undefined;
  export const goTo = async (to: LensLevel, anchorId?: string, year?: number): Promise<void> => {
    if (switching) {
      if (anchorId === undefined && year === undefined) nextLevel = to;
      return switching;
    }
    const run = async () => {
      await change(to, anchorId, year);
      while (nextLevel && enabled && wrapper?.isConnected) {
        const next = nextLevel;
        nextLevel = undefined;
        await change(next);
      }
    };
    try {
      switching = run();
      await switching;
    } finally {
      switching = undefined;
      nextLevel = undefined;
      aperture = undefined;
    }
  };
  const change = async (to: LensLevel, anchorId?: string, year?: number): Promise<void> => {
    if (to === level || session || busy || !timelineManager) {
      return;
    }
    const vf = viewOf(level);
    const vt = viewOf(to);
    // the rings and the timeline: in one take (by way of the year only if that cannot be built)
    if ((vf === 'rings' && vt === 'timeline') || (vf === 'timeline' && vt === 'rings')) {
      if (anchorId === undefined && year === undefined && (await jumpTo(to))) {
        return;
      }
      await change('year', anchorId, year);
      if (level === 'year') {
        await change(to);
      }
      return;
    }
    busy = true;
    try {
      mark('tap');
      const jump = anchorId !== undefined || year !== undefined;
      if (vf !== 'timeline' || vt !== 'timeline') {
        if (vt === 'rings') ringsWanted = true;
        else if (vt === 'year') yearWanted = true;
        await lensOverview.load(Infinity);
        // (`years` is derived, and the views are laid out, a tick after)
        await tick();
        if (years.length === 0) {
          return;
        }
      }
      measure();
      let at = middle();
      const outer = wrapper?.getBoundingClientRect();
      const element = anchorId
        ? wrapper?.querySelector<HTMLElement>(
            vf === 'year' ? `[data-lens-id="${anchorId}"]` : `#asset-grid [data-asset-id="${anchorId}"]`,
          )
        : undefined;
      const r = element?.getBoundingClientRect();
      if (r && outer) {
        at = { x: r.left + r.width / 2 - outer.left - box.left, y: r.top + r.height / 2 - outer.top - box.top };
      }
      mark('ready');
      const spot = depart(to, jump);
      if (vf === 'year' && vt === 'timeline' && !(spot?.id && locate(spot.id))) {
        const found = yearAnchor(at, anchorId);
        if (found?.month && !found.month.isLoaded) {
          await timelineManager.loadTimelineMonth(found.month.yearMonth, { cancelable: false });
        }
        anchorId = found?.anchor.rep.id;
      }
      if (!begin(to, at, { anchorId, year, spot })) {
        if (vt === 'timeline') {
          timelineLevel = to as 'all' | 'month';
        }
        level = to;
        arrived = undefined;
        return;
      }
      mark('begun');
      await tick();
      mark('rendered');
      if (session) {
        carry(session);
      }
      mark('carried');
      await settle(1, desktop && reduceDeskMotion() ? 1 : SPRING_MS);
    } finally {
      busy = false;
    }
  };

  // two fingers on the photos: the pinch (the page itself does not zoom: touch-action pan-y). Which way it goes is
  // known once the fingers have closed or spread a little: closing goes out a level, spreading in.
  let pinch: { distance: number; at: { x: number; y: number } } | undefined;
  let last = { progress: 0, time: 0, speed: 0 };
  type PinchEvent = Event & { readonly touches: ArrayLike<{ clientX: number; clientY: number }> };
  const points = (event: PinchEvent) => {
    const [p, q] = [event.touches[0], event.touches[1]];
    const outer = wrapper!.getBoundingClientRect();
    return {
      x: (p.clientX + q.clientX) / 2 - outer.left - box.left,
      y: (p.clientY + q.clientY) / 2 - outer.top - box.top,
      distance: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY),
    };
  };
  const onTouchStart = (event: PinchEvent) => {
    if (!enabled || session || busy || event.touches.length !== 2) {
      return;
    }
    measure();
    const at = points(event);
    pinch = { distance: Math.max(1, at.distance), at };
    if (level !== 'all') {
      yearWanted = true;
      if (level === 'year') ringsWanted = true;
    }
    last = { progress: 0, time: event.timeStamp, speed: 0 };
    if (viewOf(level) === 'year') {
      // spreading at the year goes into the month of the photo under the fingers: have it ready
      const found = yearAnchor(at);
      if (found?.month && !found.month.isLoaded) {
        void timelineManager?.loadTimelineMonth(found.month.yearMonth, { cancelable: false });
      }
    }
  };
  const onTouchMove = (event: PinchEvent) => {
    if (!pinch || event.touches.length < 2) {
      return;
    }
    event.preventDefault();
    const at = points(event);
    const scale = at.distance / pinch.distance;
    if (!session) {
      const to = scale < 0.96 ? outerOf(level) : scale > 1.04 ? innerOf(level) : undefined;
      if (!to || (viewOf(to) !== 'timeline' && years.length === 0)) {
        return;
      }
      depart(to, true);
      if (!begin(to, pinch.at)) {
        return;
      }
      void tick().then(() => session && carry(session));
    }
    const current = session!;
    const raw = pinchProgress(scale, current.grow);
    // past either end it resists (a rubber band), as the timeline's scrolling does
    const over = (x: number) => (x / (1 + x * 3)) * 0.5;
    progress = raw < 0 ? -over(-raw) : raw > 1 ? 1 + over(raw - 1) : raw;
    follow(current, progress);
    mid = { x: at.x, y: at.y };
    const dt = Math.max(1, event.timeStamp - last.time);
    last = { progress, time: event.timeStamp, speed: (progress - last.progress) / dt };
    schedule();
  };
  const onTouchEnd = (event: PinchEvent) => {
    if (!pinch || event.touches.length >= 2) {
      return;
    }
    pinch = undefined;
    if (!session) {
      return;
    }
    cancelAnimationFrame(frame);
    frame = 0;
    draw();
    // a flick decides on its own; otherwise the nearer end
    const ahead = progress + last.speed * 160;
    void settle(ahead > 0.5 ? 1 : 0, RELEASE_MS).finally(() => (aperture = undefined));
  };

  onMount(() => {
    const element = wrapper;
    if (!element) {
      return;
    }
    measure();
    const observer = new ResizeObserver(() => measure());
    observer.observe(element);
    // and the photos' box itself, which changes on its own (the scrubber takes its side once the timeline has loaded):
    // else the year and the rings were laid out for the box as it first was, and again as the first change began
    const grid = gridOf();
    if (grid) {
      observer.observe(grid);
    }
    const options = { passive: false } as const;
    element.addEventListener('touchstart', onTouchStart, options);
    element.addEventListener('touchmove', onTouchMove, options);
    element.addEventListener('touchend', onTouchEnd);
    element.addEventListener('touchcancel', onTouchEnd);
    // Safari's own pinch zoom
    const stop = (event: Event) => enabled && event.preventDefault();
    element.addEventListener('gesturestart', stop, options);
    const locate = async (event: Event) => {
      const { asset } = (event as CustomEvent<{ asset: AssetResponseDto }>).detail;
      if (!enabled || element.getClientRects().length === 0 || !asset) return;
      await goTo('rings');
      await tick();
      if (level === 'rings') {
        if (assetMultiSelectManager.assets.length === 1 && assetMultiSelectManager.assets[0].id === asset.id) {
          assetMultiSelectManager.clear();
          await tick();
        }
        ringsView?.locate(asset);
      }
    };
    const onLocate = (e: Event) => void locate(e);
    addEventListener('n5-locate-ring', onLocate);
    return () => {
      observer.disconnect();
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchEnd);
      element.removeEventListener('gesturestart', stop);
      removeEventListener('n5-locate-ring', onLocate);
    };
  });
</script>

<div
  bind:this={wrapper}
  class="relative h-full"
  class:n5-lens-moving={moving}
  class:n5-lens-text-in={textIn}
  class:n5-lens-quiet={quiet}
  style:touch-action={enabled ? 'pan-y' : undefined}
  data-n5-lens={level}
>
  <div class="h-full" class:n5-lens-under={moving || !shows('timeline')} aria-hidden={!shows('timeline')}>
    {@render children()}
  </div>
  {#if enabled && (yearWanted || level === 'year') && years.length > 0 && box.width > 0}
    <div
      bind:this={yearBox}
      class="n5-lens-view"
      class:n5-lens-away={!shows('year')}
      class:n5-lens-under={moving}
      aria-hidden={!shows('year')}
      style:left={box.left + 'px'}
      style:top={box.top + 'px'}
      style:width={box.width + 'px'}
      style:height={box.height + 'px'}
      data-n5-lens-view="year"
    >
      <YearView
        {years}
        width={box.width}
        {inset}
        onPick={(id) => void goTo('month', id)}
        onPrepare={prepare}
        {onTopYear}
        bind:grid={yearGrid}
      />
    </div>
  {/if}
  {#if enabled && (ringsWanted || level === 'rings') && overview && overview.rings.length > 0 && box.width > 0}
    <div
      bind:this={ringsBox}
      class="n5-lens-view"
      class:n5-lens-away={!shows('rings')}
      aria-hidden={!shows('rings')}
      style:left={box.left + 'px'}
      style:top={box.top + 'px'}
      style:width={box.width + 'px'}
      style:height={box.height + 'px'}
      data-n5-lens-view="rings"
    >
      <RingsView
        bind:this={ringsView}
        onStartSaver={() => (screensaver = true)}
        covered={screensaver}
        active={enabled && level === 'rings' && !layered && !transit}
        rings={overview.rings}
        {years}
        width={box.width}
        height={box.height}
        {inset}
        {total}
        onPick={(picked) => void goTo('year', undefined, picked)}
      />
    </div>
  {/if}
  {#if screensaver && desktop && enabled && level === 'rings' && overview}
    <RingSaver onExit={() => (screensaver = false)} />
  {/if}
  {#if layered}
    <div
      bind:this={layer}
      class="n5-lens-layer"
      style:left={box.left + 'px'}
      style:top={box.top + 'px'}
      style:width={box.width + 'px'}
      style:height={box.height + 'px'}
      data-testid="lens-layer"
      aria-hidden="true"
    >
      <div bind:this={scene} class="n5-lens-scene">
        <div class="contents" data-lens-backdrop></div>
        {#each tiles as tile (tile.id)}
          <!-- (decoded at once where it takes over from a photo on the screen: no frame of bare colour) -->
          <img
            use:hold={tile}
            src={getAssetMediaUrl({ id: tile.id, size: AssetMediaSize.Thumbnail, cacheKey: tile.thumbhash })}
            alt=""
            draggable="false"
            decoding={tile.opA > 0 && tile.a.y > -1e4 ? 'sync' : 'async'}
            style:width={basis(tile).w + 'px'}
            style:height={basis(tile).h + 'px'}
            style:background-color={tile.color}
            style:opacity={tile.opA}
            style:transform={tileFrame(tile, tile.a).transform}
          />
        {/each}
        <div class="contents" data-lens-titles></div>
      </div>
    </div>
  {/if}
</div>

<style>
  .n5-lens-view {
    position: absolute;
    z-index: 2;
  }
  /* a view not shown: by opacity, not visibility (which the timeline's day boxes inherit and animate, staying seen
     for their 300ms), and not inert (flipping it restyles the whole timeline: 120-160ms before a change could start) */
  .n5-lens-away {
    opacity: 0;
    pointer-events: none;
  }
  /* the timeline under the year or the rings: only unseen (they lie over it and take the touches). pointer-events
     is inherited, and switching it here restyled every thumbnail: 120-180ms before leaving the year could start */
  .n5-lens-under {
    opacity: 0;
  }
  .n5-lens-layer {
    position: absolute;
    z-index: 5;
    overflow: hidden;
  }
  .n5-lens-scene {
    position: absolute;
    inset: 0;
    transform-origin: 0 0;
  }
  .n5-lens-layer img {
    position: absolute;
    left: 0;
    top: 0;
    object-fit: cover;
    background-size: cover;
    transform-origin: 50% 50%;
  }
  .n5-lens-layer :global(.n5-lens-top) {
    position: absolute;
    left: 0;
    top: 0;
  }
  .n5-lens-layer :global(.n5-lens-text) {
    position: absolute;
  }
  .n5-lens-layer :global(.n5-lens-ribbon) {
    position: absolute;
    left: 0;
    top: 0;
    width: 100%;
    height: 100%;
  }
  /* the camera badges come back a moment after their photos */
  .n5-lens-text-in :global([data-n5-chrome='badge']) {
    opacity: 0;
  }
  :global([data-n5-chrome='badge']) {
    transition: opacity 200ms ease-out;
  }
  .n5-lens-quiet :global(#time-label) {
    display: none;
  }
</style>
