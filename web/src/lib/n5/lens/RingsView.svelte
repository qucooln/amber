<script lang="ts">
  import { mediaQueryManager } from '#lib/stores/media-query-manager.svelte.ts';
  import { navigate } from '#lib/utils/navigation.ts';
  import { getAssetInfo, type AssetResponseDto } from '@immich/sdk';
  import { Icon, themeManager } from '@immich/ui';
  import { mdiCalendarMonthOutline, mdiFullscreen, mdiPause, mdiPlay } from '@mdi/js';
  import { untrack } from 'svelte';
  import { locale } from 'svelte-i18n';
  import { devicePixelRatio } from 'svelte/reactivity/window';
  import { amberOptions, setAmberOption } from '../desk/amber-options.svelte.ts';
  import { n5t } from '../i18n.ts';
  import PhoneRingPreview from './PhoneRingPreview.svelte';
  import RingCaption from './RingCaption.svelte';
  import { averageColor } from './color.ts';
  import { frameAt, makeFilm, paintFrame, parts, wrap, type Frame } from './film.ts';
  import { paintRibbons, ringRibbons } from './ribbon.ts';
  import type { RingTile } from './ring-cache.ts';
  import { ringAt, ringLayout, ringPhotos, ringPoint, type RingPhoto } from './ring-layout.ts';
  import { PREVIEW_MS, playRings } from './ring-playback.ts';
  import { fillRingTiles, hashThumb, onThumb, paintPhoto, sharpenStrip, thumb } from './thumbs.ts';
  import { NO_INSET, tauOf, type LensInset, type LensRing, type LensYear } from './year-layout.ts';

  // n5: the ring level of the new photos page (ring-layout.ts): every year at once, a ring each: its ribbon, coloured
  // month by month and as strong as the month has photos, and on it the year's own photos, shrunk (the ones its band
  // shows at the year level: the roll from the year brings them here and they stay), with as many of its further
  // photos as it has room for (ringPhotos). A tap on a ring goes to that year at the year level.
  // Two layers: the picture (ribbons and photos), which is the last frame of the roll from the year exactly, so the
  // roll hands over to it unseen; and the marks (hairlines, the focus ring, today, the lettering), which come in over
  // the end of the roll (reveal).
  interface Props {
    rings: LensRing[];
    years: LensYear[];
    width: number;
    height: number;
    active?: boolean;
    total: number;
    onPick?: (year: number) => void;
    onStartSaver?: () => void;
    covered?: boolean;
    saver?: boolean;
    // room kept clear at the top and the bottom (the page's floating title, the tab bar): the rings centre in the rest
    inset?: LensInset;
  }

  let {
    rings,
    years,
    width,
    height,
    total,
    active = false,
    onPick,
    onStartSaver,
    covered = false,
    saver = false,
    inset = NO_INSET,
  }: Props = $props();

  // seen through a camera during a change of level: everything s times its size around (x, y)
  type Camera = { s: number; x: number; y: number };

  let phone = $state<PhoneRingPreview>();
  let canvas = $state<HTMLCanvasElement>();
  let marksCanvas = $state<HTMLCanvasElement>();
  let chrome = $state<HTMLDivElement>();
  // the size on its own: the page hands it over as a new box at every change of level, the same size mostly, and
  // laying the rings out again for it drew them all again as the change began (~25 ms on a phone)
  const w = $derived(width);
  const h = $derived(height);
  const desktop = $derived(!mediaQueryManager.maxMd);
  const computed = $derived(ringLayout(rings, w, h, inset, desktop ? amberOptions.size : undefined));

  const film = $derived(desktop ? makeFilm(computed, years, amberOptions.calendar) : undefined);
  const details = $derived({
    extras: film?.frames.flat().filter((photo) => photo.more) ?? [],
    tiles: new Map<string, RingTile>(),
  });
  const phases: number[] = [];
  const velocity: number[] = [];
  let labelPhase = $state(0);
  let background = $state(document.hidden);
  let held = $state(false);
  const showing = $derived(active && !background && !covered && !held);
  let focus = $state.raw<Frame>();
  let preview = $state.raw<Frame>();
  let locked = $state(false);
  let info = $state.raw<AssetResponseDto>();
  const reduced = $derived(mediaQueryManager.reducedMotion || amberOptions.reduced);
  let drag: { id: number; ring: number; x: number; y: number; moved: boolean } | undefined;
  let lastPointer: { clientX: number; clientY: number } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let request: AbortController | undefined;
  const phase = (ring: number) => phases[ring] ?? 0;
  const point = (p: Frame) => ringPoint(computed, p.ring, wrap(p.tau + phase(p.ring)));
  const dispatch = (asset?: AssetResponseDto) =>
    dispatchEvent(new CustomEvent('n5-ring-focus', { detail: { asset, id: asset?.id } }));
  function select(photo?: Frame, known?: AssetResponseDto) {
    if (photo === focus && !known) return;
    clearTimeout(timer);
    request?.abort();
    focus = photo;
    if (!photo) {
      preview = undefined;
      info = undefined;
      locked = false;
      dispatch();
      return;
    }
    const show = (asset?: AssetResponseDto) => {
      if (focus !== photo) return;
      info = asset;
      preview = photo;
      if (amberOptions.hover || locked) dispatch(asset);
    };
    if (known) {
      show(known);
      return;
    }
    if (preview?.ring !== photo.ring) preview = undefined;
    info = undefined;
    timer = setTimeout(() => {
      if (focus !== photo) return;
      preview = photo;
      const controller = new AbortController();
      request = controller;
      void getAssetInfo({ id: photo.id }, { signal: controller.signal })
        .then((a) => {
          if (!controller.signal.aborted) show(a);
        })
        .catch(() => {
          if (!controller.signal.aborted) show();
        });
    }, 75);
  }
  function clear() {
    drag = undefined;
    locked = false;
    select();
  }
  function nearest(id: string, atTime: string) {
    if (!film) return;
    const ring = computed.years.indexOf(+atTime.slice(0, 4));
    const rows = film.frames[ring];
    if (!rows?.length) return;
    const at = tauOf(atTime);
    let closest = rows[0];
    for (const row of rows) {
      if (row.id === id) return row;
      if (Math.abs(row.time - at) < Math.abs(closest.time - at)) closest = row;
    }
    return closest;
  }
  export function pointOf(id: string, atTime: string) {
    const sample = nearest(id, atTime);
    if (sample) return point(sample);
  }
  export function locate(asset: AssetResponseDto) {
    if (!desktop) {
      phone?.locate(asset);
      return;
    }
    const p = nearest(asset.id, asset.localDateTime);
    if (!p) return;
    locked = true;
    select(p.id === asset.id ? p : { ...p, id: asset.id, thumbhash: asset.thumbhash ?? null }, asset);
    canvas?.focus({ preventScroll: true });
  }
  function hit(event: { clientX: number; clientY: number }, fixed?: number) {
    if (!canvas || !film) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left,
      y = event.clientY - rect.top;
    const b = fixed ?? ringAt(computed, x, y);
    if (b === undefined) return;
    const a = Math.atan2(x - computed.C.x, computed.C.y - y);
    if (fixed === undefined && Math.abs(a) > computed.span) return;
    const u = Math.min(0.9999999, Math.max(0, 0.5 + a / (computed.span * 2)));
    return frameAt(film.frames[b] ?? [], wrap(u - phase(b)));
  }
  function move(event: PointerEvent) {
    if (!desktop || event.pointerType === 'touch' || locked) return;
    lastPointer = { clientX: event.clientX, clientY: event.clientY };
    if (!active) return;
    if (drag) {
      if (drag.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 4) drag.moved = true;
    }
    select(hit(event, drag?.ring));
  }
  function down(event: PointerEvent) {
    if (!desktop || !active || !canvas || event.pointerType === 'touch' || event.button !== 0) return;
    const p = hit(event);
    if (!p || locked) return;
    event.stopPropagation();
    canvas.focus({ preventScroll: true });
    drag = { id: event.pointerId, ring: p.ring, x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
    select(p);
  }
  let dragged = false;
  function release(event: PointerEvent) {
    if (drag?.id === event.pointerId) {
      dragged = drag.moved;
      drag = undefined;
    }
  }
  function pin() {
    if (locked) {
      clear();
      return;
    }
    if (focus) {
      locked = true;
      canvas?.focus({ preventScroll: true });
      if (info) dispatch(info);
    }
  }
  const open = (id: string) => void navigate({ targetRoute: 'current', assetId: id });
  function keys(e: KeyboardEvent) {
    if (
      !desktop ||
      !active ||
      !film ||
      e.defaultPrevented ||
      e.isComposing ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      (e.target instanceof Element &&
        e.target.closest('input,textarea,select,[contenteditable=true],dialog,[role=dialog]')) ||
      document.querySelector('dialog[open],[data-dialog-content],[data-n5-cull],[aria-modal=true],.asset-viewer-open')
    )
      return;
    if (!focus && document.activeElement !== canvas) return;
    if (e.key === 'Escape' && !focus) return;
    const list = film.frames.flat(),
      current = focus ?? list.at(-1);
    if (!current) return;
    const idx = list.findIndex((x) => x.id === current.id);
    let next: Frame | undefined;
    switch (e.key.toLowerCase()) {
      case 'l': {
        pin();
        break;
      }
      case 'escape': {
        clear();
        break;
      }
      case 'home': {
        next = list[0];
        break;
      }
      case 'end': {
        next = list.at(-1);
        break;
      }
      case 'arrowright':
      case 'arrowleft': {
        next = list[idx + (e.key === 'ArrowRight' ? 1 : -1)];
        break;
      }
      case 'arrowup':
      case 'arrowdown': {
        const b = current.ring + (e.key === 'ArrowUp' ? -1 : 1);
        next = frameAt(film.frames[b] ?? [], wrap(current.tau + phase(current.ring) - phase(b)));
        break;
      }
      case ' ': {
        open(current.id);
        break;
      }
      case 'enter': {
        if (e.shiftKey) open(current.id);
        else onPick?.(computed.years[current.ring]);
        break;
      }
      default: {
        return;
      }
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    if (next) select(next);
  }
  function align() {
    clear();
    phases.fill(0);
    labelPhase = 0;
    velocity.fill(0);
    setAmberOption('motion', false);
    setAmberOption('calendar', !amberOptions.calendar);
  }
  const frameWidth = (length: number, radius: number, span: number) => {
    const w = length * radius * 2 * span;
    return w - Math.min(0.65, w * 0.1);
  };
  export function rollPhotos() {
    if (!film) return;
    const rows: (RingPhoto & { arcWidth: number })[] = [];
    for (const band of film.frames)
      for (const p of band) {
        parts(p, phase(p.ring), (tau, len) => {
          const width = frameWidth(len, computed.R[p.ring], computed.span);
          if (width > 0) rows.push({ ...p, tau, arcWidth: width });
        });
      }
    return rows;
  }
  let started = 0;
  $effect(() => {
    if (!saver || !film || !active || background) return;
    return playRings(film, (frame, asset) => {
      started = performance.now();
      focus = frame;
      preview = frame;
      info = asset;
    });
  });
  $effect(() => {
    const frame = preview;
    if (saver || !active || covered || background || !frame || !film) return;
    const { ring, tau } = frame;
    const rows = film.frames[ring]
      .filter((p) => p.more && !details.tiles.has(p.id))
      .sort((a, b) => Math.abs(a.tau - tau) - Math.abs(b.tau - tau))
      .slice(0, 11);
    if (rows.length === 0) return;
    const controller = new AbortController();
    const delay = setTimeout(() => void sharpenStrip(rows, controller.signal), 350);
    return () => {
      clearTimeout(delay);
      controller.abort();
    };
  });
  $effect(() => {
    const visible = () => (background = document.hidden);
    document.addEventListener('visibilitychange', visible);
    if (!saver) addEventListener('keydown', keys, { capture: true });
    return () => {
      removeEventListener('keydown', keys, { capture: true });
      document.removeEventListener('visibilitychange', visible);
      if (!saver) clear();
    };
  });
  $effect(() => {
    if (saver) return;
    const shown = active && desktop;
    const current = film;
    untrack(() => {
      if (!shown || !current) {
        clear();
        return;
      }
      if (focus && !current.frames[focus.ring]?.includes(focus)) {
        const match = current.frames.flat().find((row) => row.id === focus?.id);
        if (match) select(match, info);
        else if (locked && info) locate(info);
        else clear();
      } else if (lastPointer && !locked && canvas?.matches(':hover')) select(hit(lastPointer));
    });
  });
  $effect(() => {
    if (!desktop || !showing || !film || !amberOptions.motion || reduced) return;
    const speed = amberOptions.speed;
    let last = 0,
      frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 30) return;
      const dt = last ? Math.min(80, now - last) : 0;
      last = now;
      if (
        document.body.classList.contains('asset-viewer-open') ||
        (!saver && document.querySelector('dialog[open],[data-dialog-content],[data-n5-cull]'))
      )
        return;
      for (let b = 0; b < computed.R.length; b++) {
        velocity[b] = focus?.ring === b ? 0 : 1 - (1 - (velocity[b] ?? 0)) * Math.exp(-dt / 260);
        phases[b] = wrap(phase(b) + ((b % 2 === 0 ? 1 : -1) * velocity[b] * speed * dt) / 245_000);
      }
      if (!focus) labelPhase = phase(computed.R.length - 1);
      draw();
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  });

  const photos = $derived(
    (desktop ? [] : ringPhotos(computed, years)).map((photo) => ({
      ...photo,
      color: averageColor(photo.thumbhash) ?? 'rgb(128,128,128)',
    })),
  );

  const monthName = $derived(new Intl.DateTimeFormat($locale ?? undefined, { month: 'short', timeZone: 'UTC' }));
  // the year at the gap of each ring (every other one when they are close, the first and last always): in the middle
  // of the gap, straight down from the centre, a column (at a ring's start they leaned)
  const yearLabels = $derived(
    computed.years
      .map((year, b) => ({
        year,
        b,
        point: { x: computed.C.x, y: computed.C.y + computed.R[b] },
        empty: (rings[b]?.days.length ?? 0) === 0,
      }))
      .filter(({ b }) => computed.spacing >= 11 || b % 2 === (computed.years.length - 1) % 2 || b === 0),
  );
  const monthLabels = $derived.by(() => {
    const outer = computed.R.length - 1;
    if (!film)
      return [0, 3, 6, 9].map((month) => {
        const p = ringPoint(computed, outer, (month + 0.5) / 12, computed.lanes + 5);
        return { month, x: p.x, y: p.y };
      });
    // Read off the hovered year. Otherwise the scale turns with the outer ring.
    const band = focus?.ring ?? outer;
    const offset = focus ? phase(band) : labelPhase;
    const ticks = [...(film.ticks[band] ?? [])].sort(
      (a, b) => Number(b.month === focus?.month) - Number(a.month === focus?.month) || b.length - a.length,
    );
    const visible: { month: number; x: number; y: number }[] = [];
    for (const { month, middle } of ticks) {
      const { x, y } = ringPoint(computed, outer, wrap(middle + offset), 7.65);
      if (visible.every((p) => Math.abs(p.x - x) >= 32 || Math.abs(p.y - y) >= 17)) visible.push({ month, x, y });
    }
    return visible;
  });

  const prepare = (target: HTMLCanvasElement | undefined) => {
    if (!target) {
      return;
    }
    const ratio = devicePixelRatio.current ?? 1;
    if (target.width !== Math.round(width * ratio) || target.height !== Math.round(height * ratio)) {
      target.width = Math.round(width * ratio);
      target.height = Math.round(height * ratio);
    }
    const ctx = target.getContext('2d');
    if (!ctx) {
      return;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, target.width, target.height);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    return ctx;
  };

  const dial = $derived.by(() => {
    const { C, R, span, thickness } = computed;
    const half = thickness / 2;
    const rim = R.at(-1)! + half + 3;
    const spokes = new Path2D();
    const weeks = new Path2D();
    const months = new Path2D();
    const tick = (path: Path2D, fraction: number, from: number, to: number) => {
      const angle = (fraction - 0.5) * 2 * span;
      const dx = Math.sin(angle);
      const dy = -Math.cos(angle);
      path.moveTo(C.x + from * dx, C.y + from * dy);
      path.lineTo(C.x + to * dx, C.y + to * dy);
    };
    for (let m = 0; !desktop && m <= 12; m++) {
      tick(spokes, m / 12, R[0] - half - 2, rim - 1);
    }
    for (let w = 0; w <= 52; w++) {
      const fraction = w / 52;
      const major = Math.abs(fraction * 12 - Math.round(fraction * 12)) < 0.02;
      tick(major ? months : weeks, fraction, rim, rim + (major ? 7 : 3));
    }
    return { spokes, weeks, months, tick, rim };
  });

  let dirty = true;
  const draw = () => {
    if (!canvas || computed.R.length === 0) {
      return;
    }
    const { C, R, span, thickness } = computed;
    const half = thickness / 2;
    // the picture: the ribbons (each year's band, rolled up), then the photos on them
    const ctx = prepare(canvas);
    if (ctx) {
      dirty = false;
      if (film) {
        const base = ctx.getTransform();
        const elapsed = performance.now() - started;
        const emphasis =
          saver && amberOptions.motion && !reduced
            ? Math.max(0, Math.min(1, elapsed / 500, (PREVIEW_MS - elapsed) / 650))
            : 1;
        for (const [b, rows] of film.frames.entries()) {
          const radius = R[b];
          if (radius <= 0) continue;
          ctx.globalAlpha = focus && focus.ring !== b ? 1 - 0.36 * emphasis : 1;
          const tileHeight = computed.photo * (focus?.ring === b ? 1 + 0.085 * emphasis : 1);
          for (const photo of rows) {
            parts(photo, phase(b), (tau, len) => {
              const length = frameWidth(len, radius, span);
              if (length <= 0) return;
              const { x, y, th } = ringPoint(computed, b, tau);
              const image = photo.more
                ? (details.tiles.get(photo.id) ?? hashThumb(photo.id, photo.thumbhash))
                : thumb(photo.id, photo.thumbhash);
              paintFrame(ctx, base, image, photo.color, x, y, th, radius, length, tileHeight);
            });
          }
          if (focus?.ring !== b) continue;
          ctx.setTransform(base);
          ctx.globalAlpha = emphasis;
          ctx.lineWidth = 1;
          ctx.strokeStyle = getComputedStyle(canvas).getPropertyValue('--n5-accent').trim() || '#d4963f';
          for (const rad of [radius - half, radius + half]) {
            ctx.beginPath();
            ctx.arc(C.x, C.y, Math.max(0.1, rad), -Math.PI / 2 - span, -Math.PI / 2 + span);
            ctx.stroke();
          }
        }
        ctx.setTransform(base);
        ctx.globalAlpha = 1;
      } else {
        const dark = document.documentElement.classList.contains('dark');
        const ribbons = ringRibbons(R, computed.ribbons);
        paintRibbons(ctx, ribbons, ribbons[0].band, C, 1, { bandHeight: 0, thickness, span }, { alpha: 1, dark });
        const base = ctx.getTransform();
        for (const photo of photos) {
          const image = photo.more ? hashThumb(photo.id, photo.thumbhash) : thumb(photo.id, photo.thumbhash);
          paintPhoto(ctx, base, image, photo.color, photo.x, photo.y, computed.photo, photo.angle);
        }
        ctx.setTransform(base);
      }
    }
  };

  let marksDirty = true;
  const drawMarks = () => {
    if (!marksDirty || computed.R.length === 0) return;
    const { R } = computed;
    // the marks
    const marks = prepare(marksCanvas);
    if (!marks || !marksCanvas) {
      return;
    }
    marksDirty = false;
    const style = getComputedStyle(marksCanvas);
    const fg = style.color;
    const accent = style.getPropertyValue('--n5-accent').trim() || '#d4963f';
    // the months: hairlines across every ring
    marks.strokeStyle = fg;
    marks.globalAlpha = 0.08;
    marks.lineWidth = 0.5;
    if (!desktop) marks.stroke(dial.spokes);
    marks.globalAlpha = 0.22;
    marks.lineWidth = 0.6;
    marks.stroke(dial.weeks);
    marks.globalAlpha = 0.5;
    marks.lineWidth = 1;
    marks.stroke(dial.months);
    // today, on the newest ring
    const now = new Date();
    const year = now.getFullYear();
    if (!desktop && computed.years.at(-1) === year) {
      const tau =
        (Date.UTC(year, now.getMonth(), now.getDate()) - Date.UTC(year, 0, 1)) /
        (Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1));
      const today = new Path2D();
      dial.tick(today, tau, R.at(-1)! - computed.thickness / 2 - 1, dial.rim + 9);
      marks.globalAlpha = 1;
      marks.strokeStyle = accent;
      marks.lineWidth = 1.6;
      marks.stroke(today);
    }
    marks.globalAlpha = 1;
  };

  let rolling = false;
  // how much of each layer shows: the picture (0 while the roll draws it itself) and the marks
  export const reveal = (picture: number, marks: number) => {
    rolling = picture === 0;
    if (marks > 0 && (rolling || held)) drawMarks();
    if (canvas) {
      canvas.style.opacity = picture >= 1 ? '' : String(picture);
    }
    for (const element of [marksCanvas, chrome]) {
      if (element) {
        element.style.opacity = marks >= 1 ? '' : marks.toFixed(3);
      }
    }
  };

  // the rings through a camera (a change of level pulling back to them, or pushing in from them); none: at rest
  let refreshOnApproach = false;
  export const view = (camera?: Camera) => {
    if (!camera && !held) return;
    if (camera && !held) {
      refreshOnApproach = camera.s > 1.15;
      if (dirty) draw();
    } else if (camera && refreshOnApproach && camera.s <= 1.15) {
      refreshOnApproach = false;
      if (dirty) draw();
    }
    held = camera !== undefined;
    const transform = camera
      ? `translate3d(${camera.x * (1 - camera.s)}px,${camera.y * (1 - camera.s)}px,0) scale(${camera.s})`
      : '';
    for (const element of [canvas, marksCanvas, chrome]) {
      if (element) element.style.transform = transform;
    }
  };

  $effect(() => {
    void computed;
    void marksCanvas;
    void themeManager.value;
    void devicePixelRatio.current;
    marksDirty = true;
    untrack(() => {
      if (showing) drawMarks();
    });
  });
  $effect(() => {
    void computed;
    void focus;
    void film;
    void photos;
    void canvas;
    void themeManager.value;
    void devicePixelRatio.current;
    // on these alone: drawing reads the size too, which the page hands over anew at every change of level (the same
    // size mostly: then the layout above stays, and so should the picture)
    dirty = true;
    untrack(() => {
      if (showing) draw();
    });
  });
  $effect(() => {
    const samples = film?.frames.flat() ?? photos;
    let index = 0;
    const warm = () => {
      if (active || background || covered || held || rolling) return;
      const end = Math.min(index + 32, samples.length);
      while (index < end) {
        const photo = samples[index++];
        if (photo.more) hashThumb(photo.id, photo.thumbhash);
        else thumb(photo.id, photo.thumbhash);
      }
      if (index < samples.length) warmTimer = setTimeout(warm, 32);
    };
    let warmTimer = setTimeout(warm, 150);
    return () => clearTimeout(warmTimer);
  });
  // drawn again as the photos arrive (once a frame at most)
  $effect(() => {
    const shown = showing;
    if (shown) {
      untrack(() => {
        drawMarks();
        if (dirty) draw();
      });
    }
    let frame = 0;
    const schedule = () => {
      dirty = true;
      if (!shown) return;
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        if (dirty) draw();
      });
    };
    const off = onThumb(schedule);
    const controller = new AbortController();
    const { extras, tiles } = details;
    if (shown && extras.length > 0) {
      void fillRingTiles('browse', extras, tiles, controller.signal, schedule);
    }
    return () => {
      controller.abort();
      off();
      cancelAnimationFrame(frame);
    };
  });

  const pointOnRing = $derived(preview ? point(preview) : undefined);
  const onclick = (event: MouseEvent) => {
    if (dragged) {
      dragged = false;
      return;
    }
    if (desktop) {
      if (locked) {
        clear();
        return;
      }
      const p = hit(event);
      if (p && event.shiftKey) {
        open(p.id);
        return;
      }
    }
    const rect = canvas!.getBoundingClientRect();
    const b = ringAt(computed, event.clientX - rect.left, event.clientY - rect.top);
    if (b !== undefined) {
      onPick?.(computed.years[b]);
    }
  };
</script>

<div
  class="n5-rings"
  class:desktop
  class:zooming={held}
  class:hot={!!focus}
  style:width={width + 'px'}
  style:height={height + 'px'}
  data-n5-rings
  data-n5-ring-auto={saver && preview ? preview.id : undefined}
>
  <canvas
    bind:this={canvas}
    style:width={width + 'px'}
    style:height={height + 'px'}
    {onclick}
    role="button"
    aria-label={$n5t('n5_lens_rings')}
    tabindex={desktop && active ? 0 : -1}
    onpointermove={move}
    onpointerdown={down}
    onpointerup={release}
    onpointercancel={clear}
    onpointerleave={() => {
      lastPointer = undefined;
      if (!locked && !drag) select();
    }}
    oncontextmenu={(e) => {
      if (focus) {
        e.preventDefault();
        pin();
      }
    }}
  ></canvas>
  <canvas class="n5-ring-marks" bind:this={marksCanvas} style:width={width + 'px'} style:height={height + 'px'}
  ></canvas>
  <div bind:this={chrome} data-n5-rings-chrome>
    {#each yearLabels as label (label.year)}
      <span
        class="n5-ring-year"
        class:accent={focus?.ring === label.b}
        class:empty={label.empty}
        style:left={label.point.x + 'px'}
        style:top={label.point.y + 'px'}
        data-n5-ring-year
      >
        {desktop && computed.spacing >= 13 && computed.R[label.b] > 125 ? label.year : String(label.year).slice(2)}
      </span>
    {/each}
    {#each monthLabels as label (label.month)}
      <span
        class="n5-ring-month"
        class:accent={focus?.month === label.month}
        style:left={label.x + 'px'}
        style:top={label.y + 'px'}
      >
        {monthName.format(new Date(Date.UTC(2001, label.month, 1)))}
      </span>
    {/each}
    <div
      class="n5-ring-total"
      class:invisible={!!focus && !saver}
      class:fade={saver && !reduced}
      style:--number={Math.max(16, Math.min(43, (computed.R[0] - computed.spacing / 2) * 0.23)) + 'px'}
      style:left={computed.C.x + 'px'}
      style:top={computed.C.y + 'px'}
    >
      <b>{total.toLocaleString($locale ?? undefined)}</b>
      {#if desktop && computed.years.length > 1 && computed.R[0] > 84}
        <span>{computed.years[0]} – {computed.years.at(-1)}</span>
      {:else}<span>{$n5t('n5_lens_items')}</span>{/if}
    </div>
  </div>

  {#if !desktop && active && canvas}
    <PhoneRingPreview bind:this={phone} {canvas} layout={computed} {photos} {open} insetBottom={inset.bottom} />
  {/if}

  {#if desktop && active}
    {#if preview && pointOnRing}
      <RingCaption
        layout={computed}
        id={preview.id}
        hash={preview.thumbhash}
        x={pointOnRing.x}
        y={pointOnRing.y}
        asset={info}
        reduce={reduced}
        duration={saver ? PREVIEW_MS : undefined}
      />
    {/if}
    {#if !saver}
      <div class="ring-tools" data-n5-ring-tools>
        <button
          type="button"
          disabled={reduced}
          onclick={() => setAmberOption('motion', !amberOptions.motion)}
          title={$n5t(amberOptions.motion && !reduced ? 'n5_ring_pause' : 'n5_ring_start')}
        >
          <Icon icon={amberOptions.motion && !reduced ? mdiPause : mdiPlay} size="16" aria-hidden />
          {#if width >= 620}{$n5t(amberOptions.motion && !reduced ? 'n5_ring_pause' : 'n5_ring_start')}{/if}
        </button>
        <button type="button" onclick={align} title={$n5t(amberOptions.calendar ? 'n5_ring_fill' : 'n5_ring_align')}>
          <Icon icon={mdiCalendarMonthOutline} size="15" aria-hidden />
          {#if width >= 620}{$n5t(amberOptions.calendar ? 'n5_ring_fill' : 'n5_ring_align')}{/if}
        </button>
        <button
          type="button"
          onclick={onStartSaver}
          title={$n5t('n5_ring_saver')}
          aria-label={$n5t('n5_ring_saver')}
          data-n5-ring-saver-start
        >
          <Icon icon={mdiFullscreen} size="17" aria-hidden />
          {#if width >= 620}{$n5t('n5_ring_saver')}{/if}
        </button>
      </div>
      {#if focus && width > 655}<span class="ring-hint">{$n5t(locked ? 'n5_ring_pinned' : 'n5_ring_hint')}</span>{/if}
    {/if}
  {/if}
</div>

<style>
  .n5-rings:not(.desktop) canvas {
    touch-action: none;
    -webkit-touch-callout: none;
  }
  .n5-ring-total.fade {
    transition: opacity 420ms ease;
  }
  .n5-rings[data-n5-ring-auto] .n5-ring-total {
    opacity: 0;
    transition-duration: 160ms;
  }
  .n5-rings:not(.desktop):has(:global([data-n5-ring-preview])) .n5-ring-total {
    visibility: hidden;
  }
  .desktop canvas {
    outline-offset: -2px;
  }
  .desktop .accent {
    color: var(--n5-accent-text);
    font-weight: 700;
  }
  .desktop.hot canvas {
    cursor: pointer;
  }
  .desktop .n5-ring-total b {
    font-size: var(--number);
    font-weight: 650;
    letter-spacing: -0.035em;
    line-height: 1.15;
  }
  .desktop .n5-ring-total::before {
    content: '';
    width: 22px;
    height: 2px;
    background: var(--n5-accent);
    margin-bottom: 8px;
  }
  .desktop .n5-ring-total span,
  .desktop .n5-ring-month {
    font-size: 12px;
  }
  .ring-tools,
  .ring-hint {
    position: absolute;
    bottom: 15px;
    font-size: 11.5px;
    color: var(--n5-muted);
  }
  .ring-tools {
    left: 12px;
    display: flex;
    gap: 6px;
  }
  .ring-tools button {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 6px;
    border-radius: 6px;
  }
  .ring-tools button:hover {
    background: var(--n5-surface-2);
    color: var(--n5-fg);
  }
  .ring-hint {
    right: 16px;
    pointer-events: none;
    max-width: 27%;
    text-align: end;
  }

  .n5-rings {
    position: absolute;
    left: 0;
    top: 0;
    color: var(--n5-fg);
  }
  .n5-rings.zooming {
    overflow: clip;
    pointer-events: none;
  }
  canvas,
  [data-n5-rings-chrome] {
    transform-origin: 0 0;
  }
  canvas {
    position: absolute;
    left: 0;
    top: 0;
    color: var(--n5-fg);
  }
  .n5-ring-marks {
    pointer-events: none;
  }
  [data-n5-rings-chrome] {
    position: absolute;
    left: 0;
    top: 0;
    pointer-events: none;
  }
  .n5-ring-year,
  .n5-ring-month,
  .n5-ring-total {
    position: absolute;
    translate: -50% -50%;
    white-space: nowrap;
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }
  /* in the gap, no ground under it */
  .n5-ring-year {
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: rgb(from var(--n5-fg) r g b / 0.64);
    line-height: 1;
  }
  .n5-ring-year.empty {
    color: rgb(from var(--n5-fg) r g b / 0.16);
  }
  .n5-ring-month {
    font-size: 10px;
    color: var(--n5-muted);
  }
  .n5-ring-total {
    display: flex;
    flex-direction: column;
    align-items: center;
  }
  .n5-ring-total b {
    font-size: 15px;
    font-weight: 700;
  }
  .n5-ring-total span {
    font-size: 10px;
    color: var(--n5-muted);
  }
</style>
