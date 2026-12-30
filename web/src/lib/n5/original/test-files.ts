// n5: HEIF and DNG files made up for the tests of lib/n5/original (no real photo in the repository): only the
// structure is real; a tile's "HEVC" is whatever bytes are given, a DNG's raw is none.

const bytes = (...values: number[]) => new Uint8Array(values);
export const u16 = (n: number) => bytes(n >> 8, n & 255);
export const u32 = (n: number) => bytes(n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255);
const text = (s: string) => new TextEncoder().encode(s);

export const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const box = (type: string, ...parts: Uint8Array[]) => {
  const body = concat(...parts);
  return concat(u32(body.length + 8), text(type), body);
};
const fullBox = (type: string, version: number, ...parts: Uint8Array[]) => box(type, bytes(version, 0, 0, 0), ...parts);

// the hvcC of an iPhone 7 photo's tiles (its parameter sets: no picture in them)
export const IPHONE_7_HVCC = Uint8Array.from(
  '010370000000b000000000005af000fcfdf8f800000b03a00001001740010c01ffff037000000300b0000003000003005a7024a100010022420101037000000300b0000003000003005aa0040200805887b91655370202020080a2000100094401c06172c8405324'
    .match(/../g)!
    .map((pair) => Number.parseInt(pair, 16)),
);
// an iPad mini's (its stream signals Display P3, BT.601, full range)
export const IPAD_HVCC = Uint8Array.from(
  '010370000000b000000000005af000fcfdf8f800000b03a00001001740010c01ffff037000000300b0000003000003005a7024a100010022420101037000000300b0000003000003005aa0040200805887b91655370c01060080a2000100094401c06172c8405324'
    .match(/../g)!
    .map((pair) => Number.parseInt(pair, 16)),
);

export type Property =
  | { type: 'irot'; turns: number }
  | { type: 'imir'; axis: number }
  | { type: 'clap'; width: number; height: number; x: number; y: number }
  | { type: 'nclx'; primaries: number; transfer: number; matrix: number; fullRange: boolean }
  | { type: 'icc'; profile: Uint8Array };

const propertyBox = (property: Property) => {
  switch (property.type) {
    case 'irot': {
      return box('irot', bytes(property.turns));
    }
    case 'imir': {
      return box('imir', bytes(property.axis));
    }
    case 'clap': {
      return box(
        'clap',
        u32(property.width),
        u32(1),
        u32(property.height),
        u32(1),
        u32(property.x),
        u32(1),
        u32(property.y),
        u32(1),
      );
    }
    case 'nclx': {
      return box(
        'colr',
        text('nclx'),
        u16(property.primaries),
        u16(property.transfer),
        u16(property.matrix),
        bytes(property.fullRange ? 0x80 : 0),
      );
    }
    case 'icc': {
      return box('colr', text('prof'), property.profile);
    }
  }
};

// a HEIC of columns × rows tiles (a single coded image when there is one tile and no size is given), its tiles'
// bytes as given; width × height: the grid's output size
export const makeHeic = (options: {
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  width?: number;
  height?: number;
  tiles: Uint8Array[];
  properties?: Property[];
  hvcC?: Uint8Array;
}) => {
  const { columns, rows, tileWidth, tileHeight, tiles, properties = [], hvcC = IPAD_HVCC } = options;
  const grid = options.width !== undefined;
  const tileIds = tiles.map((_, i) => (grid ? i + 2 : 1));
  const primary = 1;

  // ipco: 1 the picture's size, 2 a tile's size, 3 hvcC, then the picture's properties
  const ipco = box(
    'ipco',
    fullBox('ispe', 0, u32(options.width ?? tileWidth), u32(options.height ?? tileHeight)),
    fullBox('ispe', 0, u32(tileWidth), u32(tileHeight)),
    box('hvcC', hvcC),
    ...properties.map((property) => propertyBox(property)),
  );
  const own = properties.map((_, i) => 0x80 | (4 + i));
  const entries = grid
    ? [{ id: primary, associations: [1, ...own] }, ...tileIds.map((id) => ({ id, associations: [2, 0x80 | 3] }))]
    : [{ id: primary, associations: [1, 0x80 | 3, ...own] }];
  const ipma = fullBox(
    'ipma',
    0,
    u32(entries.length),
    ...entries.map(({ id, associations }) => concat(u16(id), bytes(associations.length, ...associations))),
  );
  const infes = grid
    ? [
        fullBox('infe', 2, u16(primary), u16(0), text('grid'), bytes(0)),
        ...tileIds.map((id) => fullBox('infe', 2, u16(id), u16(0), text('hvc1'), bytes(0))),
      ]
    : [fullBox('infe', 2, u16(primary), u16(0), text('hvc1'), bytes(0))];
  const gridDescriptor = bytes(0, 0, rows - 1, columns - 1, ...u16(options.width ?? 0), ...u16(options.height ?? 0));

  const meta = (mdatStart: number) => {
    let offset = mdatStart + 8;
    const located = tiles.map((tile, i) => {
      const entry = concat(u16(tileIds[i]), u16(0), u16(0), u16(1), u32(offset), u32(tile.length));
      offset += tile.length;
      return entry;
    });
    const ilocEntries = grid
      ? [concat(u16(primary), u16(1), u16(0), u16(1), u32(0), u32(gridDescriptor.length)), ...located]
      : located;
    return fullBox(
      'meta',
      0,
      fullBox('hdlr', 0, u32(0), text('pict'), u32(0), u32(0), u32(0), bytes(0)),
      fullBox('pitm', 0, u16(primary)),
      fullBox('iinf', 0, u16(infes.length), ...infes),
      ...(grid
        ? [fullBox('iref', 0, box('dimg', u16(primary), u16(tileIds.length), ...tileIds.map((id) => u16(id))))]
        : []),
      box('iprp', ipco, ipma),
      fullBox('iloc', 1, u16(0x44_00), u16(ilocEntries.length), ...ilocEntries),
      ...(grid ? [box('idat', gridDescriptor)] : []),
    );
  };
  const ftyp = box('ftyp', text('heic'), u32(0), text('mif1'), text('heic'));
  const mdatStart = ftyp.length + meta(0).length;
  return concat(ftyp, meta(mdatStart), box('mdat', ...tiles));
};

// an ICC profile with only a name: version 2 (desc, ASCII) or version 4 (mluc, UTF-16)
export const makeIcc = (name: string, version: 2 | 4) => {
  const tag =
    version === 2
      ? concat(text('desc'), u32(0), u32(name.length + 1), text(name), bytes(0))
      : concat(
          text('mluc'),
          u32(0),
          u32(1),
          u32(12),
          text('enUS'),
          u32(name.length * 2),
          u32(28),
          ...[...name].map((c) => u16(c.codePointAt(0)!)),
        );
  return concat(new Uint8Array(128), u32(1), text('desc'), u32(144), u32(tag.length), tag);
};

// a little-endian DNG: IFD0 a small preview (with the orientation of the whole), then two sub-IFDs, the raw (lossless
// JPEG, CFA) and a preview as large as the raw; both previews are the JPEG given, after the directories
export const makeDng = (jpeg: Uint8Array, orientation = 1) => {
  const buffer = new ArrayBuffer(4096 + 3 * jpeg.length);
  const view = new DataView(buffer);
  view.setUint16(0, 0x49_49);
  view.setUint16(2, 42, true);
  view.setUint32(4, 8, true);
  const ifd = (at: number, entries: Array<[tag: number, type: number, count: number, value: number]>) => {
    view.setUint16(at, entries.length, true);
    for (const [n, [tag, type, count, value]] of entries.entries()) {
      const entry = at + 2 + n * 12;
      view.setUint16(entry, tag, true);
      view.setUint16(entry + 2, type, true);
      view.setUint32(entry + 4, count, true);
      if (type === 3 && count === 1) {
        view.setUint16(entry + 8, value, true);
      } else {
        view.setUint32(entry + 8, value, true);
      }
    }
    view.setUint32(at + 2 + entries.length * 12, 0, true);
  };
  const image = (width: number, height: number, reduced: number, photometric: number, strip: number) =>
    [
      [254, 4, 1, reduced],
      [256, 4, 1, width],
      [257, 4, 1, height],
      [259, 3, 1, 7],
      [262, 3, 1, photometric],
      [273, 4, 1, strip],
      [279, 4, 1, jpeg.length],
    ] as Array<[number, number, number, number]>;
  const [small, raw, large] = [4096, 4096 + jpeg.length, 4096 + 2 * jpeg.length];
  ifd(8, [...image(256, 192, 1, 6, small), [274, 3, 1, orientation], [330, 4, 2, 1000]]);
  view.setUint32(1000, 1100, true);
  view.setUint32(1004, 1400, true);
  ifd(1100, image(4032, 3024, 0, 32_803, raw));
  ifd(1400, image(4032, 3024, 1, 6, large));
  const bytes = new Uint8Array(buffer);
  for (const at of [small, raw, large]) {
    bytes.set(jpeg, at);
  }
  return bytes;
};
