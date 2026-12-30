// n5: tiny MP4 files for tests: a box is a 32-bit size, a 4-letter type and the contents
const box = (type: string, ...parts: Uint8Array[]) => {
  const body = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(8 + body);
  new DataView(out.buffer).setUint32(0, 8 + body);
  out.set(new TextEncoder().encode(type), 4);
  let at = 8;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

const u32 = (value: number) => {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value);
  return out;
};

const ftyp = () => box('ftyp', new TextEncoder().encode('isom'), u32(0));
// the movie header after the media data, as a DJI Pocket writes it
const clip = (name: string, udta: Uint8Array, lastModified?: number) =>
  new File([ftyp(), box('free'), box('mdat', new Uint8Array(64)), box('moov', box('udta', udta))] as BlobPart[], name, {
    lastModified,
  });

// a DJI Pocket live photo: the number of the frame that is the photo in udta/lthm, the cover picture in udta/meta/ilst
export const liveClip = (name: string, frame: number, lastModified?: number, cover?: Uint8Array) => {
  const lthm = box('lthm', u32(frame));
  if (!cover) {
    return clip(name, lthm, lastModified);
  }
  const ilst = box('ilst', box('covr', box('data', u32(13), u32(0), cover)));
  return clip(
    name,
    new Uint8Array([...lthm, ...box('meta', u32(0), box('hdlr', new Uint8Array(17)), ilst)]),
    lastModified,
  );
};

export const normalClip = (name: string, lastModified?: number) =>
  clip(name, box('dbcm', new Uint8Array(5)), lastModified);
