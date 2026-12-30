import type { Rect } from '#lib/n5/lens/geometry.ts';
import type { SaverPhoto } from '#lib/n5/lens/saver-types.ts';

export type WallTile = { photo: SaverPhoto; rect: Rect; from?: Rect; copy?: boolean };
type Cell = WallTile & {
  visible: boolean;
  column: number;
  rows: number;
  dx: number;
  dy: number;
  span: number;
  period: number;
};
export type WallLayout = {
  width: number;
  height: number;
  radius: number;
  padding: number;
  centers: number[];
  focus: Cell;
  cells: Cell[];
  visible: Cell[];
};

const tilt = [0, -0.011, 0.09, 0.043, -0.054, 0.08, -0.062, 0.095, -0.032];
const heights = [0.232, 0.292, 0.247, 0.335, 0.22, 0.3, 0.258, 0.248];
const widths = [0.344, 0.351, 0.363, 0.39, 0.353, 0.363, 0.375, 0.35, 0.357];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
const wrap = (index: number, count: number) => ((index % count) + count) % count;
const distance = (index: number, center: number, count: number) =>
  wrap(index - center + Math.floor(count / 2), count) - Math.floor(count / 2);

export function wallLayout(
  photos: SaverPhoto[],
  current: string,
  width: number,
  height: number,
  previous?: WallLayout,
): WallLayout | undefined {
  const index = photos.findIndex((photo) => photo.id === current);
  if (index === -1 || !width || !height) {
    return;
  }
  const count = photos.length;
  const columns = count < 5 ? 1 : count < 14 ? 3 : count < 31 ? 5 : count < 47 ? 7 : 9;
  const column = index % columns;
  const centers =
    previous && previous.cells.length === count && photos.every((photo, i) => photo.id === previous.cells[i].photo.id)
      ? [...previous.centers]
      : Array.from({ length: columns }, () => 0);
  centers[column] = Math.floor(index / columns);
  const tall = width / height < 0.88;
  const portrait = photos[index].width < photos[index].height;
  const gap = clamp(Math.min(width, height) * 0.0068, 3, 9);
  const cells: Cell[] = [];
  let span = width;

  function put(i: number, left: number, top: number, w: number, h: number, dy = 0, period = height) {
    const x = left + gap / 2;
    const y = top + gap / 2;
    const c = i % columns;
    cells[i] = {
      photo: photos[i],
      rect: { x, y, w: w - gap, h: h - gap },
      visible: x + w > gap && x < width && y + h > gap && y < height,
      column: c,
      rows: Math.ceil((count - c) / columns),
      dx: distance(c, column, columns),
      dy,
      span,
      period,
    };
  }

  if (count <= 4) {
    const others = photos.map((_, i) => i).filter((i) => i !== index);
    if (count === 1) {
      put(index, -gap / 2, -gap / 2, width + gap, height + gap);
    } else if (count === 2) {
      if (tall) {
        put(index, 0, 0, width, height * 0.63);
        put(others[0], 0, height * 0.63, width, height * 0.37);
      } else {
        const cut = width * (portrait ? 0.46 : 0.63);
        put(index, 0, 0, cut, height);
        put(others[0], cut, 0, width - cut, height);
      }
    } else if (tall) {
      put(index, 0, height * 0.245, width, height * 0.51);
      put(others[0], 0, 0, width, height * 0.245);
      const w = width / (count - 2);
      for (const [j, i] of others.slice(1).entries()) {
        put(i, j * w, height * 0.755, w, height * 0.245);
      }
    } else {
      const side = width * (portrait ? 0.29 : 0.216);
      put(others[0], 0, 0, side, height);
      put(index, side, 0, width - side * 2, height);
      const h = height / (count - 2);
      for (const [j, i] of others.slice(1).entries()) {
        put(i, width - side, j * h, side, h);
      }
    }
  } else {
    const mainWidth = tall
      ? width * 0.68
      : portrait
        ? Math.min(width * 0.39, height * 0.43)
        : clamp(width * (columns === 3 ? 0.49 : 0.456), height * 0.53, height * 0.955);
    const mainHeight = tall
      ? clamp(mainWidth / (portrait ? 0.77 : 1.19), 0.264 * height, 0.52 * height)
      : portrait
        ? height * 0.61
        : clamp(mainWidth / 1.49, height * 0.435, height * 0.574);
    const sizes = Array.from({ length: columns }, (_, c) =>
      c === column
        ? mainWidth
        : columns === 3
          ? (width - mainWidth) / 2
          : tall
            ? width * 0.202
            : (width - mainWidth) * widths[c],
    );
    span = sizes.reduce((sum, w) => sum + w, 0);
    const left: number[] = [];
    left[column] = (width - mainWidth) / 2;
    for (const sign of [-1, 1]) {
      let x = (width + sign * mainWidth) / 2;
      for (let step = 1; step <= Math.floor(columns / 2); step++) {
        const c = wrap(column + step * sign, columns);
        if (sign < 0) {
          x -= sizes[c];
        }
        left[c] = x;
        if (sign > 0) {
          x += sizes[c];
        }
      }
    }
    for (let c = 0; c < columns; c++) {
      const rows = Math.ceil((count - c) / columns);
      const center = centers[c];
      const middle = c === column;
      const x = left[c];
      const w = sizes[c];
      if (rows < 3) {
        const y = rows === 1 ? height : height * (middle ? (center === 0 ? 0.615 : 0.385) : 0.5 + tilt[c]);
        put(c, x, 0, w, y);
        if (rows === 2) {
          put(c + columns, x, y, w, height - y);
        }
        continue;
      }
      const stack = Array.from({ length: rows }, (_, r) => {
        const i = r * columns + c;
        const dy = distance(r, center, rows);
        let h: number;
        if (middle && dy === 0) {
          h = mainHeight;
        } else if (middle && Math.abs(dy) === 1) {
          h = (height - mainHeight + gap) / 2;
          if (tall && rows >= 5) {
            h = Math.min(0.21 * height, h);
          }
        } else if (photos[i].width < photos[i].height) {
          h = height * (tall ? 0.276 : 0.397);
        } else {
          const ratio = heights[(3 * c + r * 5) % heights.length];
          h = height * (tall ? 0.175 + (ratio - 0.2) * 0.6 : ratio);
        }
        return { i, dy, h };
      });
      let top = height * (middle ? 0.5 : 0.5 + tilt[c]) - stack[center].h / 2;
      stack.sort((a, b) => a.dy - b.dy);
      const totalHeight = () => stack.reduce((sum, row) => sum + row.h, 0);
      if (!middle && rows <= 4) {
        const scale = height / totalHeight();
        for (const row of stack) {
          row.h *= scale;
        }
        top = 0;
      } else {
        for (const row of stack) {
          if (row.dy < 0) {
            top -= row.h;
          }
        }
        if (top > 0) {
          stack[0].h += top;
          top = 0;
        }
        stack[rows - 1].h += Math.max(0, height - top - totalHeight());
      }
      const period = totalHeight();
      for (const row of stack) {
        put(row.i, x, top, w, row.h, row.dy, period);
        top += row.h;
      }
    }
  }

  const focus = cells[index];
  return {
    width,
    height,
    radius: clamp(gap * 1.12, 4, 10),
    padding: clamp(Math.min(focus.rect.w * 0.047, focus.rect.h * 0.069), 14, 38),
    centers,
    focus,
    cells,
    visible: cells.filter((cell) => cell.visible),
  };
}

function shifted(cell: Cell, dx: number, dy: number): Rect {
  const { rect, span, period } = cell;
  return { ...rect, x: rect.x + dx * span, y: rect.y + dy * period };
}

export function wallSlide(previous: WallLayout, next: WallLayout): WallTile[] | undefined {
  const { cells, width, height, focus, centers } = next;
  const columns = centers.length;
  const dx = distance(focus.column, previous.focus.column, columns);
  const dy = previous.cells.find((cell) => cell.photo.id === focus.photo.id)?.dy;
  if (
    columns === 1 ||
    Math.abs(dx) > 2 ||
    dy === undefined ||
    Math.abs(dy) > 2 ||
    previous.cells.length !== cells.length ||
    cells.some((cell, i) => cell.photo.id !== previous.cells[i].photo.id)
  ) {
    return;
  }
  const moves: WallTile[] = [];
  for (const [i, end] of cells.entries()) {
    const start = previous.cells[i];
    const a = start.rect;
    const b = end.rect;
    if (
      !start.visible &&
      !end.visible &&
      ((a.x + a.w <= 0 && b.x + b.w <= 0) ||
        (a.y + a.h <= 0 && b.y + b.h <= 0) ||
        (a.x >= width && b.x >= width) ||
        (a.y >= height && b.y >= height))
    ) {
      continue;
    }
    const across = Math.round((end.dx - start.dx + dx) / columns);
    const down = end.rows < 3 ? 0 : Math.round((end.dy - start.dy + (end.column === focus.column ? dy : 0)) / end.rows);
    const wraps = across !== 0 || down !== 0;
    if (wraps && start.visible) {
      moves.push({ photo: start.photo, from: a, rect: shifted(end, -across, -down), copy: true });
    }
    if (!wraps || end.visible) {
      moves.push({ photo: end.photo, from: wraps ? shifted(start, across, down) : a, rect: b });
    }
  }
  return moves;
}
