// n5: what a HEIC photo holds that showing it at full size takes, in a browser that has no HEIC decoder of its own
// (Chrome, Edge, Firefox; ISO/IEC 23008-12): its picture as tiles of HEVC, where each tile goes, how the whole is
// cropped, turned and mirrored, and its colour. The tiles are decoded elsewhere (heic-decode.ts).

export type HeifTransform =
  | { kind: 'clap'; x: number; y: number; width: number; height: number }
  // anticlockwise, in quarter turns
  | { kind: 'irot'; turns: number }
  // 0: about a vertical axis (left and right swap), 1: about a horizontal one
  | { kind: 'imir'; axis: number };

export type Nclx = { primaries: number; transfer: number; matrix: number; fullRange: boolean };

export type HeifImage = {
  // the picture before any transform (a grid's output size, which crops its last column and row of tiles)
  width: number;
  height: number;
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  // row by row, each its HEVC as stored (length-prefixed NAL units)
  tiles: Uint8Array[];
  // the tiles' HEVCDecoderConfigurationRecord (the payload of their hvcC)
  config: Uint8Array;
  // in the order they apply
  transforms: HeifTransform[];
  icc?: Uint8Array;
  nclx?: Nclx;
};

type Box = { type: string; start: number; end: number };

const fourcc = (bytes: Uint8Array, at: number) => String.fromCodePoint(...bytes.subarray(at, at + 4));

class Reader {
  readonly view: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  u8(at: number) {
    return this.view.getUint8(at);
  }
  u16(at: number) {
    return this.view.getUint16(at);
  }
  u32(at: number) {
    return this.view.getUint32(at);
  }
  i32(at: number) {
    return this.view.getInt32(at);
  }
  // an unsigned number of 0, 2, 4 or 8 bytes
  uint(at: number, size: number) {
    switch (size) {
      case 0: {
        return 0;
      }
      case 2: {
        return this.u16(at);
      }
      case 4: {
        return this.u32(at);
      }
      case 8: {
        return Number(this.view.getBigUint64(at));
      }
      default: {
        throw new Error(`HEIF: a field of ${size} bytes`);
      }
    }
  }
  boxes(start: number, end: number): Box[] {
    const list: Box[] = [];
    let at = start;
    while (at + 8 <= end) {
      let size = this.u32(at);
      const type = fourcc(this.bytes, at + 4);
      let header = 8;
      if (size === 1) {
        size = this.uint(at + 8, 8);
        header = 16;
      } else if (size === 0) {
        size = end - at;
      }
      if (size < header || at + size > end) {
        throw new Error(`HEIF: box ${type} runs past its parent`);
      }
      list.push({ type, start: at + header, end: at + size });
      at += size;
    }
    return list;
  }
}

const find = (boxes: Box[], type: string) => boxes.find((box) => box.type === type);
const need = (boxes: Box[], type: string) => {
  const box = find(boxes, type);
  if (!box) {
    throw new Error(`HEIF: no ${type}`);
  }
  return box;
};

type Property = { type: string; start: number; end: number };
type Item = { id: number; type: string; properties: Property[] };
type Extent = { offset: number; length: number };
type Location = { method: number; baseOffset: number; extents: Extent[] };

export const parseHeif = (bytes: Uint8Array): HeifImage => {
  const r = new Reader(bytes);
  const top = r.boxes(0, bytes.length);
  const metaBox = need(top, 'meta');
  // a full box: version and flags first
  const meta = r.boxes(metaBox.start + 4, metaBox.end);

  const pitmBox = need(meta, 'pitm');
  const primary = r.u8(pitmBox.start) === 0 ? r.u16(pitmBox.start + 4) : r.u32(pitmBox.start + 4);

  // the items: their type
  const items = new Map<number, Item>();
  const iinf = need(meta, 'iinf');
  const iinfVersion = r.u8(iinf.start);
  for (const infe of r.boxes(iinf.start + 4 + (iinfVersion === 0 ? 2 : 4), iinf.end)) {
    if (infe.type !== 'infe') {
      continue;
    }
    const version = r.u8(infe.start);
    if (version < 2) {
      continue;
    }
    const id = version === 2 ? r.u16(infe.start + 4) : r.u32(infe.start + 4);
    const typeAt = infe.start + 4 + (version === 2 ? 2 : 4) + 2;
    items.set(id, { id, type: fourcc(bytes, typeAt), properties: [] });
  }

  // their properties
  const iprpBox = need(meta, 'iprp');
  const iprp = r.boxes(iprpBox.start, iprpBox.end);
  const ipco = need(iprp, 'ipco');
  const properties = r.boxes(ipco.start, ipco.end);
  for (const ipma of iprp) {
    if (ipma.type !== 'ipma') {
      continue;
    }
    const version = r.u8(ipma.start);
    const wide = (r.u32(ipma.start) & 1) === 1;
    let at = ipma.start + 4;
    const count = r.u32(at);
    at += 4;
    for (let n = 0; n < count; n++) {
      const id = version < 1 ? r.u16(at) : r.u32(at);
      at += version < 1 ? 2 : 4;
      const associations = r.u8(at++);
      for (let a = 0; a < associations; a++) {
        const index = wide ? r.u16(at) & 0x7f_ff : r.u8(at) & 0x7f;
        at += wide ? 2 : 1;
        const property = properties[index - 1];
        if (index > 0 && property) {
          items.get(id)?.properties.push(property);
        }
      }
    }
  }

  // where each item's data is
  const locations = new Map<number, Location>();
  const iloc = need(meta, 'iloc');
  {
    const version = r.u8(iloc.start);
    let at = iloc.start + 4;
    const sizes = r.u16(at);
    at += 2;
    const offsetSize = sizes >> 12;
    const lengthSize = (sizes >> 8) & 15;
    const baseOffsetSize = (sizes >> 4) & 15;
    const indexSize = version === 1 || version === 2 ? sizes & 15 : 0;
    const count = version < 2 ? r.u16(at) : r.u32(at);
    at += version < 2 ? 2 : 4;
    for (let n = 0; n < count; n++) {
      const id = version < 2 ? r.u16(at) : r.u32(at);
      at += version < 2 ? 2 : 4;
      let method = 0;
      if (version === 1 || version === 2) {
        method = r.u16(at) & 15;
        at += 2;
      }
      // data_reference_index
      at += 2;
      const baseOffset = r.uint(at, baseOffsetSize);
      at += baseOffsetSize;
      const extentCount = r.u16(at);
      at += 2;
      const extents: Extent[] = [];
      for (let e = 0; e < extentCount; e++) {
        at += indexSize;
        const offset = r.uint(at, offsetSize);
        at += offsetSize;
        const length = r.uint(at, lengthSize);
        at += lengthSize;
        extents.push({ offset, length });
      }
      locations.set(id, { method, baseOffset, extents });
    }
  }
  const idat = find(meta, 'idat');
  const dataOf = (id: number): Uint8Array => {
    const location = locations.get(id);
    if (!location) {
      throw new Error(`HEIF: item ${id} has no location`);
    }
    if (location.method !== 0 && location.method !== 1) {
      throw new Error(`HEIF: item ${id} is built from other items`);
    }
    const origin = location.method === 1 ? (idat?.start ?? NaN) : 0;
    const parts = location.extents.map(({ offset, length }) => {
      const start = origin + location.baseOffset + offset;
      // a length of 0: to the end of the file
      const end = length === 0 ? bytes.length : start + length;
      if (!(start >= 0 && end <= bytes.length)) {
        throw new Error(`HEIF: item ${id} lies outside the file`);
      }
      return bytes.subarray(start, end);
    });
    if (parts.length === 1) {
      return parts[0];
    }
    const joined = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      joined.set(part, at);
      at += part.length;
    }
    return joined;
  };

  // the tiles a grid is made of
  const references = new Map<number, number[]>();
  const iref = find(meta, 'iref');
  if (iref) {
    const wide = r.u8(iref.start) !== 0;
    for (const reference of r.boxes(iref.start + 4, iref.end)) {
      if (reference.type !== 'dimg') {
        continue;
      }
      let at = reference.start;
      const from = wide ? r.u32(at) : r.u16(at);
      at += wide ? 4 : 2;
      const count = r.u16(at);
      at += 2;
      const to: number[] = [];
      for (let n = 0; n < count; n++) {
        to.push(wide ? r.u32(at) : r.u16(at));
        at += wide ? 4 : 2;
      }
      references.set(from, to);
    }
  }

  const item = items.get(primary);
  if (!item) {
    throw new Error('HEIF: no primary item');
  }
  const property = (of: Item, type: string) => of.properties.find((p) => p.type === type);
  const size = (of: Item) => {
    const ispe = property(of, 'ispe');
    if (!ispe) {
      throw new Error(`HEIF: item ${of.id} has no size`);
    }
    return { width: r.u32(ispe.start + 4), height: r.u32(ispe.start + 8) };
  };

  let tileItems: Item[];
  let columns = 1;
  let rows = 1;
  let { width, height } = size(item);
  if (item.type === 'grid') {
    const grid = dataOf(primary);
    const g = new Reader(grid);
    rows = g.u8(2) + 1;
    columns = g.u8(3) + 1;
    const long = (g.u8(1) & 1) === 1;
    width = long ? g.u32(4) : g.u16(4);
    height = long ? g.u32(8) : g.u16(6);
    tileItems = (references.get(primary) ?? []).map((id) => items.get(id)!);
    if (tileItems.length !== rows * columns || tileItems.some((tile) => tile?.type !== 'hvc1')) {
      throw new Error('HEIF: a grid whose tiles are not all HEVC');
    }
  } else if (item.type === 'hvc1') {
    tileItems = [item];
  } else {
    throw new Error(`HEIF: a primary item of type ${item.type}`);
  }
  const first = tileItems[0];
  const hvcC = property(first, 'hvcC');
  if (!hvcC) {
    throw new Error('HEIF: tiles without an hvcC');
  }
  const tileSize = size(first);
  if (tileSize.width * columns < width || tileSize.height * rows < height) {
    throw new Error('HEIF: tiles smaller than the picture');
  }

  // what the primary item says about its colour (or else its first tile)
  let icc: Uint8Array | undefined;
  let nclx: Nclx | undefined;
  for (const colr of [...item.properties, ...first.properties]) {
    if (colr.type !== 'colr') {
      continue;
    }
    const kind = fourcc(bytes, colr.start);
    if ((kind === 'prof' || kind === 'rICC') && !icc) {
      icc = bytes.subarray(colr.start + 4, colr.end);
    } else if (kind === 'nclx' && !nclx) {
      nclx = {
        primaries: r.u16(colr.start + 4),
        transfer: r.u16(colr.start + 6),
        matrix: r.u16(colr.start + 8),
        fullRange: (r.u8(colr.start + 10) & 0x80) !== 0,
      };
    }
  }

  const transforms: HeifTransform[] = [];
  let current = { width, height };
  for (const p of item.properties) {
    switch (p.type) {
      case 'clap': {
        const fraction = (at: number, signed: boolean) =>
          (signed ? r.i32(p.start + at) : r.u32(p.start + at)) / r.u32(p.start + at + 4);
        const w = Math.round(fraction(0, false));
        const h = Math.round(fraction(8, false));
        const cx = fraction(16, true) + (current.width - 1) / 2;
        const cy = fraction(24, true) + (current.height - 1) / 2;
        const x = Math.round(cx - (w - 1) / 2);
        const y = Math.round(cy - (h - 1) / 2);
        if (w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= current.width && y + h <= current.height) {
          transforms.push({ kind: 'clap', x, y, width: w, height: h });
          current = { width: w, height: h };
        }
        break;
      }
      case 'irot': {
        const turns = r.u8(p.start) & 3;
        if (turns) {
          transforms.push({ kind: 'irot', turns });
          if (turns % 2 === 1) {
            current = { width: current.height, height: current.width };
          }
        }
        break;
      }
      case 'imir': {
        transforms.push({ kind: 'imir', axis: r.u8(p.start) & 1 });
        break;
      }
    }
  }

  return {
    width,
    height,
    columns,
    rows,
    tileWidth: tileSize.width,
    tileHeight: tileSize.height,
    tiles: tileItems.map((tile) => dataOf(tile.id)),
    config: bytes.subarray(hvcC.start, hvcC.end),
    transforms,
    icc,
    nclx,
  };
};

// x' = a·x + c·y + e, y' = b·x + d·y + f (as a 2D canvas's setTransform takes it)
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

// t after m
const then = (t: Matrix, m: Matrix): Matrix => [
  t[0] * m[0] + t[2] * m[1],
  t[1] * m[0] + t[3] * m[1],
  t[0] * m[2] + t[2] * m[3],
  t[1] * m[2] + t[3] * m[3],
  t[0] * m[4] + t[2] * m[5] + t[4],
  t[1] * m[4] + t[3] * m[5] + t[5],
];

// the picture as shown: its size once every transform is applied, and the matrix from its own pixels to that (drawn
// through it onto a canvas of that size, what a grid's last tiles overhang and what a clean aperture leaves out falls
// off the canvas)
export const placement = (image: HeifImage) => {
  let width = image.width;
  let height = image.height;
  let matrix: Matrix = [1, 0, 0, 1, 0, 0];
  for (const transform of image.transforms) {
    switch (transform.kind) {
      case 'clap': {
        matrix = then([1, 0, 0, 1, -transform.x, -transform.y], matrix);
        width = transform.width;
        height = transform.height;
        break;
      }
      case 'irot': {
        const turn: Record<number, Matrix> = {
          1: [0, -1, 1, 0, 0, width],
          2: [-1, 0, 0, -1, width, height],
          3: [0, 1, -1, 0, height, 0],
        };
        matrix = then(turn[transform.turns] ?? [1, 0, 0, 1, 0, 0], matrix);
        if (transform.turns % 2 === 1) {
          [width, height] = [height, width];
        }
        break;
      }
      case 'imir': {
        matrix = then(transform.axis === 0 ? [-1, 0, 0, 1, width, 0] : [1, 0, 0, -1, 0, height], matrix);
        break;
      }
    }
  }
  return { width, height, matrix };
};
