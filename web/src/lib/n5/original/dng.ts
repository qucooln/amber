// n5: the photo a DNG keeps next to its raw data (TIFF/EP, DNG 1.7): from an iPhone (ProRAW), a JPEG as large as the
// raw, as the phone rendered it. Showing it is showing the original as the phone showed it, with nothing converted.

export type DngPreview = {
  // where the JPEG lies in the file
  offset: number;
  length: number;
  width: number;
  height: number;
  // the DNG's EXIF orientation (1: upright), which its JPEG may not carry itself
  orientation: number;
};

const TYPE_SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
  13: 4,
};

type Tag = { type: number; count: number; at: number };

// the largest JPEG preview among the DNG's images, found from its first bytes (where an iPhone writes every IFD);
// none if they are not there, or the file is not a TIFF
export const findDngPreview = (head: Uint8Array): DngPreview | undefined => {
  if (head.length < 8) {
    return;
  }
  const view = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const order = String.fromCodePoint(head[0], head[1]);
  if (order !== 'II' && order !== 'MM') {
    return;
  }
  const little = order === 'II';
  const u16 = (at: number) => view.getUint16(at, little);
  const u32 = (at: number) => view.getUint32(at, little);
  if (u16(2) !== 42) {
    return;
  }

  const readIfd = (offset: number) => {
    if (offset < 8 || offset + 2 > head.length) {
      return;
    }
    const count = u16(offset);
    if (offset + 2 + count * 12 + 4 > head.length) {
      return;
    }
    const tags = new Map<number, Tag>();
    for (let n = 0; n < count; n++) {
      const entry = offset + 2 + n * 12;
      const type = u16(entry + 2);
      const valueCount = u32(entry + 4);
      const size = (TYPE_SIZES[type] ?? 1) * valueCount;
      tags.set(u16(entry), { type, count: valueCount, at: size <= 4 ? entry + 8 : u32(entry + 8) });
    }
    return { tags, next: u32(offset + 2 + count * 12) };
  };
  // the values of a tag (SHORT or LONG), as far as the bytes read reach
  const values = (tag: Tag | undefined) => {
    if (!tag) {
      return [];
    }
    const size = tag.type === 3 ? 2 : 4;
    const list: number[] = [];
    for (let i = 0; i < tag.count && tag.at + (i + 1) * size <= head.length; i++) {
      list.push(size === 2 ? u16(tag.at + i * size) : u32(tag.at + i * size));
    }
    return list;
  };

  let orientation = 1;
  let best: DngPreview | undefined;
  const seen = new Set<number>();
  const queue: Array<{ offset: number; chain: boolean }> = [{ offset: u32(4), chain: true }];
  let first = true;
  while (queue.length > 0 && seen.size < 32) {
    const { offset, chain } = queue.shift()!;
    if (seen.has(offset)) {
      continue;
    }
    seen.add(offset);
    const ifd = readIfd(offset);
    if (!ifd) {
      continue;
    }
    const { tags } = ifd;
    if (first) {
      orientation = values(tags.get(274))[0] ?? 1;
      first = false;
    }
    for (const sub of values(tags.get(330))) {
      queue.push({ offset: sub, chain: false });
    }
    if (chain && ifd.next) {
      queue.push({ offset: ifd.next, chain: true });
    }

    const width = values(tags.get(256))[0] ?? 0;
    const height = values(tags.get(257))[0] ?? 0;
    const compression = values(tags.get(259))[0];
    const photometric = values(tags.get(262))[0];
    // a reduced-resolution image (bit 0 of NewSubFileType): the raw itself is lossless JPEG too, which no browser reads
    const reduced = ((values(tags.get(254))[0] ?? 0) & 1) === 1;
    let at: number | undefined;
    let length: number | undefined;
    if (tags.has(513) && tags.has(514)) {
      at = values(tags.get(513))[0];
      length = values(tags.get(514))[0];
    } else if ((compression === 6 || compression === 7) && (photometric === 2 || photometric === 6)) {
      const offsets = values(tags.get(273));
      const counts = values(tags.get(279));
      if (offsets.length === 1 && counts.length === 1) {
        at = offsets[0];
        length = counts[0];
      }
    }
    if (!reduced || at === undefined || !length || width * height <= (best ? best.width * best.height : 0)) {
      continue;
    }
    best = { offset: at, length, width, height, orientation: 1 };
  }
  return best ? { ...best, orientation } : undefined;
};

// the EXIF orientation a JPEG carries itself (undefined: none)
export const jpegOrientation = (jpeg: Uint8Array) => {
  const view = new DataView(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
    return;
  }
  let at = 2;
  while (at + 4 <= jpeg.length && jpeg[at] === 0xff) {
    const marker = jpeg[at + 1];
    const size = view.getUint16(at + 2);
    // the image data begins: no EXIF before it
    if (marker === 0xda) {
      return;
    }
    const exif = at + 4;
    if (marker === 0xe1 && String.fromCodePoint(...jpeg.subarray(exif, exif + 4)) === 'Exif') {
      const tiff = exif + 6;
      const little = jpeg[tiff] === 0x49;
      const ifd = tiff + view.getUint32(tiff + 4, little);
      const count = view.getUint16(ifd, little);
      for (let n = 0; n < count; n++) {
        const entry = ifd + 2 + n * 12;
        if (view.getUint16(entry, little) === 274) {
          return view.getUint16(entry + 8, little);
        }
      }
      return;
    }
    at += 2 + size;
  }
};

// the JPEG with an EXIF orientation of its own (a small APP1 segment just after its start), so a browser turns it as
// the DNG says: its pixels are left as they are
export const withOrientation = (jpeg: Uint8Array, orientation: number) => {
  if (orientation === 1 || jpegOrientation(jpeg) !== undefined) {
    return jpeg;
  }
  // "Exif\0\0", then a big-endian TIFF holding one IFD with one entry: Orientation (SHORT, 1)
  const app1 = new Uint8Array([
    0xff,
    0xe1,
    0x00,
    0x22,
    0x45,
    0x78,
    0x69,
    0x66,
    0x00,
    0x00,
    0x4d,
    0x4d,
    0x00,
    0x2a,
    0x00,
    0x00,
    0x00,
    0x08,
    0x00,
    0x01,
    0x01,
    0x12,
    0x00,
    0x03,
    0x00,
    0x00,
    0x00,
    0x01,
    0x00,
    orientation,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
    0x00,
  ]);
  const out = new Uint8Array(jpeg.length + app1.length);
  out.set(jpeg.subarray(0, 2));
  out.set(app1, 2);
  out.set(jpeg.subarray(2), 2 + app1.length);
  return out;
};
