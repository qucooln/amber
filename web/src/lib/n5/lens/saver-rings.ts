import { averageColor } from '#lib/n5/lens/color.ts';
import { drawRingTile, type RingTile } from '#lib/n5/lens/ring-cache.ts';
import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';
import { fillRingTiles, hashThumb, onThumb } from '#lib/n5/lens/thumbs.ts';

const turn = Math.PI * 2;
const wrap = (angle: number) => ((angle % turn) + turn) % turn;
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

type Album = { year: number; photos: SaverPhoto[] };
type Box = { left: number; top: number; width: number; height: number; right: boolean };
type Layout = ReturnType<typeof ringScene>;
type Row = Layout['rows'][number];

export function albumsByYear(photos: SaverPhoto[]): Album[] {
  const albums = new Map<number, Album>();
  for (const photo of photos) {
    let album = albums.get(photo.year);
    if (!album) {
      album = { year: photo.year, photos: [] };
      albums.set(photo.year, album);
    }
    album.photos.push(photo);
  }
  return [...albums.values()].sort((a, b) => a.year - b.year);
}

export function arrangeWall(photos: SaverPhoto[], current: SaverPhoto, previous?: SaverPhoto, wall: SaverPhoto[] = []) {
  if (previous?.year === current.year && wall.includes(current)) {
    return wall.map((photo) => (photo === current ? previous : photo));
  }
  const year = photos.filter((photo) => photo.year === current.year);
  const start = Math.floor(year.indexOf(current) / 9) * 9;
  const order = [3, 1, 5, 6, 8, 2, 4, 7, 0];
  const others = order
    .map((index) => (year.length > 9 ? year[(start + index) % year.length] : year[index]))
    .filter((photo) => photo && photo !== current);
  if (others.length < 8) {
    for (const photo of photos) {
      if (photo.year === current.year) {
        continue;
      }

      others.push(photo);
      if (others.length === 8) break;
    }
  }
  return others;
}

export function wallBoxes(photos: Pick<SaverPhoto, 'width' | 'height'>[], bounds: ReturnType<typeof ringBounds>) {
  const { width, height, disk, mobile } = bounds;
  if (photos.length === 1) return [{ left: 0, top: 0, width, height, right: false }];
  const seam = mobile ? 4 : clamp(Math.min(width, height) * 0.0068, 4, 9);
  const depth = (mobile ? height : width) / 2;
  const length = mobile ? width : height;
  const clear = Math.max(1, depth - disk);
  const boxes: Box[] = [];
  const split = Math.ceil(photos.length / 2);
  const items = photos.map(({ width: w, height: h }, index) => ({
    index,
    aspect: w > 1 && h > 1 ? clamp(mobile ? h / w : w / h, 0.52, 2.1) : 1,
  }));
  for (const [side, group] of [items.slice(0, split), items.slice(split)].entries()) {
    if (group.length === 0) continue;
    const right = side === 1;
    const category = (item: (typeof group)[number]) => Math.round(item.aspect * 3);
    const pending = [...group].sort((a, b) => category(a) - category(b));
    const bands: (typeof group)[] = [];
    while (pending.length > 0) {
      const first = pending.shift()!;
      const next = pending[0];
      const pair = next && (first.aspect + next.aspect) * length < clear * (group.length + 0.5);
      bands.push(pair ? [first, pending.shift()!] : [first]);
    }
    const ratio = (band: typeof group) => band.reduce((sum, item) => sum + item.aspect, 0);
    bands.sort((a, b) => Math.round(ratio(a) * 2) - Math.round(ratio(b) * 2));
    const ordered: (typeof group)[] = [];
    for (const band of bands) {
      if (ordered.length % 2 === side) ordered.push(band);
      else ordered.unshift(band);
    }
    const weights = ordered.map((band, i) => {
      const edge = i === 0 || i === ordered.length - 1;
      return (edge ? 1.16 : 1) / ratio(band) ** 0.82;
    });
    const total = weights.reduce((sum, value) => sum + value, 0);
    let start = 0;
    for (const [row, band] of ordered.entries()) {
      const end = start + length * (0.32 / ordered.length + (0.68 * weights[row]) / total);
      const behind = (distance: number) => Math.sqrt(Math.max(0, disk ** 2 - distance ** 2));
      const midpoint = (start + end - length) / 2;
      const available = depth - behind(midpoint);
      const extent = Math.abs(midpoint) + (end - start) / 2;
      const reach = depth - behind(extent);
      let offset = 0;
      for (const item of band) {
        const visible = available - offset;
        const innerEdge = Math.min(reach, available + visible * (item.aspect < 1 ? 0.09 : 0.23));
        const outer =
          item === band.at(-1) ? innerEdge : Math.min((available * item.aspect) / ratio(band), clear * 0.62);
        const near = right ? depth * 2 - outer : offset;
        const w = Math.max(1, outer - offset - seam);
        const h = Math.max(1, end - start - seam);
        const x = near + seam / 2;
        const y = start + seam / 2;
        boxes[item.index] = mobile
          ? { left: y, top: x, width: h, height: w, right }
          : { left: x, top: y, width: w, height: h, right };
        offset = outer;
      }
      start = end;
    }
  }
  return boxes;
}

export function ringBounds(width: number, height: number) {
  const mobile = width / height < 0.89;
  const rim = clamp(Math.min(width, height) * 0.047, 26, 54);
  const top = height < 540 ? 57 : height < 820 ? 68 : Math.min(53 + width * 0.02, 90);
  const outer = Math.floor(
    Math.max(
      25,
      mobile
        ? Math.min(width / 2 - rim - 5, height * 0.343)
        : Math.min(width * 0.326, height * 0.394, height / 2 - Math.min(height * 0.192, top + rim * 0.55)),
    ),
  );
  const disk = outer + Math.round(rim);
  const capacity = clamp(Math.floor((outer * 0.45) / 5), 1, 32);
  return { width, height, mobile, outer, disk, capacity };
}

export function visibleAlbums(albums: Album[], capacity: number, year: number) {
  const active = albums.findIndex((album) => album.year === year);
  const first = clamp(active - Math.floor(capacity / 2), 0, albums.length - capacity);
  return albums.slice(first, first + capacity);
}

export function ringScene(bounds: ReturnType<typeof ringBounds>, albums: Album[], phases = new Map<number, number>()) {
  const { disk, outer } = bounds;
  const pitch = Math.max(5, Math.min((outer * 0.334) / albums.length, clamp(outer * 0.065, 12, 29)));
  const inner = outer - pitch * albums.length;
  const center = inner - clamp(pitch * 0.48, 4, 9);
  const gap = clamp(pitch * 0.76, 7, 13);
  const limit = gap + 0.05 * disk;
  const yearGap = `${disk - gap},${disk} ${disk + gap},${disk} ${disk + limit},${2 * disk} ${disk - limit},${2 * disk}`;
  const cut = (r: number) => Math.asin(Math.min(1, gap / r + 0.05));
  const span = turn - 2 * cut(outer);
  const ticks = Array.from({ length: 61 }, (_, i) => {
    const angle = cut(outer) + (span * i) / 60;
    const x = -Math.sin(angle),
      y = Math.cos(angle);
    const major = i % 5 === 0;
    const begin = outer + 2,
      end = outer + (major ? 8 : 4.5);
    return { x1: disk + x * begin, y1: disk + y * begin, x2: disk + x * end, y2: disk + y * end, major };
  });
  const months = Array.from({ length: 12 }, (_, i) => {
    const angle = cut(outer) + (span * (i + 0.5)) / 12;
    const r = outer + (disk - outer) * 0.55;
    return { x: disk - r * Math.sin(angle), y: disk + r * Math.cos(angle), size: clamp(outer * 0.033, 8, 15) };
  });
  const rows = albums.map(({ year, photos }, i) => {
    const radius = inner + pitch * (i + 0.5);
    const count = Math.max(Math.min(160, photos.length), Math.round((turn * radius) / (pitch * 1.48)));
    const stride = Math.max(1, photos.length / count);
    const cells = Array.from({ length: count }, (_, j) => photos[(Math.floor(j * stride) + i * 2) % photos.length]);
    const path = [-1, 1]
      .map((sign) => {
        const r = radius + sign * (pitch * 0.392 + 0.56);
        const x = r * Math.sin(cut(r)),
          y = r * Math.cos(cut(r));
        return `M${disk - x} ${disk + y}A${r} ${r} 0 1 1 ${disk + x} ${disk + y}`;
      })
      .join('');
    const period = 246_000 + i * 7000;
    const direction = i % 2 === 0 ? 1 : -1;
    return {
      year,
      radius,
      path,
      first: photos[0],
      cells,
      period,
      direction,
      single: photos.length === 1,
      angle: phases.get(year) ?? 0,
    };
  });
  return {
    ...bounds,
    pitch,
    inner,
    center,
    gap,
    yearGap,
    phases,
    ticks,
    months,
    rows,
    yearSize: clamp(pitch * 0.71, 7, 12),
  };
}

function prepareRow(row: Row, pitch: number, scale: number, schedule: () => void, signal: AbortSignal) {
  const { radius, cells } = row;
  const inner = radius - pitch * 0.392;
  const outer = radius + pitch * 0.392;
  const step = turn / cells.length;
  const half = Math.max(step * 0.1, step / 2 - 0.43 / radius);
  const offset = (outer - inner * Math.cos(half)) / 2;
  const w = Math.max(outer * Math.sin(half), (offset * 4) / 3) + 0.45;
  const h = w * 0.75;
  const sector = new Path2D();
  sector.arc(0, 0, outer, Math.PI / 2 - half, Math.PI / 2 + half);
  sector.arc(0, 0, inner, Math.PI / 2 + half, Math.PI / 2 - half, true);
  sector.closePath();

  const perArc = Math.max(1, Math.round(Math.sqrt(pitch / radius) / step));
  const arcCount = Math.ceil(cells.length / perArc);
  const extent = (step * perArc) / 2;
  const width = 2 * Math.ceil(outer * Math.sin(extent) * scale) + 4;
  const height = Math.ceil((outer - inner * Math.cos(extent)) * scale) + 4;
  const strip = document.createElement('canvas');
  strip.width = width;
  strip.height = height * arcCount;
  const brush = strip.getContext('2d');
  if (!brush) return;
  const base = outer * scale + 2 - height;
  const painted: (RingTile | undefined)[] = [];
  strip.addEventListener(
    'contextrestored',
    () => {
      painted.length = 0;
      schedule();
    },
    { signal },
  );
  signal.addEventListener(
    'abort',
    () => {
      strip.width = 0;
    },
    { once: true },
  );
  const update = (tiles: Map<string, RingTile>) => {
    for (const [i, photo] of cells.entries()) {
      const image = tiles.get(photo.id) ?? hashThumb(photo.id, photo.thumbhash);
      if (i < painted.length && image === painted[i]) continue;
      painted[i] = image;
      const arc = Math.floor(i / perArc);
      const angle = (i + 0.5) * step;
      brush.save();
      brush.setTransform(scale, 0, 0, scale, width / 2, arc * height - base);
      brush.rotate(angle - (arc + 0.5) * step * perArc);
      brush.clip(sector);
      brush.translate(0, outer - offset);
      if (Math.cos(angle) < 0) brush.rotate(Math.PI);
      if (image) {
        drawRingTile(brush, image, 0, image.height / 8, image.width, image.height * 0.75, -w, -h, w * 2, h * 2);
      } else {
        brush.fillStyle = averageColor(photo.thumbhash) ?? '#625c56';
        brush.fillRect(-w, -h, w * 2, h * 2);
      }
      brush.restore();
    }
  };
  function draw(ctx: CanvasRenderingContext2D, center: number, opacity: number) {
    ctx.globalAlpha = opacity;
    for (let arc = 0; arc < arcCount; arc++) {
      const angle = row.angle + (arc + 0.5) * step * perArc;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      ctx.setTransform(cos, sin, -sin, cos, center, center);
      ctx.drawImage(strip, 0, arc * height, width, height, -width / 2, base, width, height);
    }
  }
  return { row, update, draw };
}

export function paintRings(
  canvas: HTMLCanvasElement,
  { rows, pitch, outer, phases }: Layout,
  pixelRatio: number,
  activeYear?: number,
  session?: Map<string, RingTile>,
  afterDraw?: () => void,
) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const center = Math.ceil(outer * Math.min(pixelRatio, 2, 1536 / outer));
  if (canvas.width !== center * 2 || canvas.height !== center * 2) canvas.width = canvas.height = center * 2;
  const controller = new AbortController();
  const tiles = new Map<string, RingTile>();
  let frame = 0;
  let dirty = false;
  let ready = false;
  let paused = false;
  let still: number | undefined;
  let previous: number | undefined;
  let lastUpdate = -Infinity;
  const schedule = () => {
    dirty = true;
    frame ||= requestAnimationFrame(draw);
  };
  const painters = rows.map((row) => prepareRow(row, pitch, center / outer, schedule, controller.signal));
  const opacity = rows.map((row) => (row.year === activeYear ? 1 : 0.74));
  const draw = (now: number) => {
    frame = 0;
    if (!ready) return;
    const delta = Math.min(100, now - (previous ?? now));
    previous = now;
    if (dirty && now - lastUpdate >= 65) {
      dirty = false;
      lastUpdate = now;
      for (const painter of painters) painter?.update(tiles);
    }
    context.resetTransform();
    context.clearRect(0, 0, center * 2, center * 2);
    let moving = false;
    for (const [i, painter] of painters.entries()) {
      if (!painter) continue;
      const { row } = painter;
      const target = activeYear === row.year ? 1 : 0.74;
      if (!paused && !row.single && still !== row.year) {
        row.angle = (row.angle + (delta * row.direction * turn) / row.period) % turn;
        phases.set(row.year, row.angle);
        moving = true;
      }
      if (opacity[i] !== target) {
        const step = paused ? 1 : (delta * 0.26) / 550;
        opacity[i] += clamp(target - opacity[i], -step, step);
        moving ||= opacity[i] !== target;
      }
      painter.draw(context, center, opacity[i]);
    }
    afterDraw?.();
    if (moving || dirty) frame = requestAnimationFrame(draw);
    else previous = undefined;
  };
  canvas.addEventListener('contextrestored', schedule, { signal: controller.signal });
  const show = () => {
    ready = true;
    schedule();
  };
  const fallback = setTimeout(show, 150);
  const detach = onThumb(() => {
    if (ready) schedule();
  });
  const active = rows.find((row) => row.year === activeYear);
  const order = active ? [active, ...rows.filter((row) => row !== active)] : rows;
  const interleaved: SaverPhoto[] = [];
  const longest = Math.max(...rows.map((row) => row.cells.length));
  for (let i = 0; i < longest; i++) {
    for (const row of order) {
      if (i < row.cells.length) interleaved.push(row.cells[i]);
    }
  }
  void fillRingTiles(
    'saver',
    interleaved,
    tiles,
    controller.signal,
    () => {
      clearTimeout(fallback);
      show();
    },
    session,
  );
  return {
    playback(year: number, frozen: number | undefined, stopped: boolean) {
      activeYear = year;
      still = frozen;
      paused = stopped;
      if (ready) frame ||= requestAnimationFrame(draw);
    },
    destroy() {
      clearTimeout(fallback);
      controller.abort();
      cancelAnimationFrame(frame);
      detach();
      tiles.clear();
    },
  };
}

export function hitRing(layout: Layout, dx: number, dy: number) {
  const { inner, outer, pitch, rows, gap } = layout;
  const distance = Math.hypot(dx, dy);
  if (distance < inner || distance > outer + 2) return;
  const row = rows[clamp(Math.floor((distance - inner) / pitch), 0, rows.length - 1)];
  if (dy > 0 && Math.abs(dx) < gap + 0.05 * dy) {
    return { photo: row.first, index: undefined };
  }
  const angle = wrap(Math.atan2(-dx, dy) - row.angle);
  const index = Math.floor((angle / turn) * row.cells.length);
  return { photo: row.cells[index], index };
}

export function ringLeader(layout: Layout, photo: SaverPhoto, box?: Box, index?: number) {
  const { rows, width, height, pitch, outer, disk, gap } = layout;
  const row = rows.find(({ year }) => year === photo.year);
  if (!row) return;
  const goal = box
    ? wrap(Math.atan2(width / 2 - box.left - box.width / 2, box.top + box.height / 2 - height / 2))
    : (turn * (Number(photo.date.slice(5, 7)) - 0.5)) / 12;
  const spin = row.angle;
  const cellAngle = (i: number) => wrap((turn * (i + 0.5)) / row.cells.length + spin);
  if (index === undefined) {
    let best = Infinity;
    const excluded = Math.asin(Math.min(1, (gap + 0.05 * row.radius + pitch * 0.6) / row.radius));
    for (const [i, item] of row.cells.entries()) {
      if (item.id !== photo.id) continue;
      const angle = cellAngle(i);
      if (Math.min(angle, turn - angle) < excluded) continue;
      const delta = Math.abs(wrap(angle - goal + Math.PI) - Math.PI);
      if (delta >= best) continue;
      best = delta;
      index = i;
    }
  }
  const angle = index === undefined ? goal : cellAngle(index);
  const u = -Math.sin(angle),
    v = Math.cos(angle);
  const x = width / 2 + row.radius * u,
    y = height / 2 + row.radius * v;
  const size = clamp(pitch * 2.45, 20, disk - outer + 2);
  const offset = () => {
    const at = angle + (row.angle - spin);
    return { x: row.radius * (-Math.sin(at) - u), y: row.radius * (Math.cos(at) - v) };
  };
  return { photo, index, x, y, size, offset };
}
