import { cameraDateTime, linkLivePhoto, readLiveInfo, withOffset } from './live-photo.ts';

// a minimal MP4: boxes are a 32-bit size, a 4-letter type and the contents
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
const bytes = (...values: number[]) => new Uint8Array(values);
const JPEG = bytes(0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9);
const cover = box('covr', box('data', u32(13), u32(0), JPEG));
const udta = (...children: Uint8Array[]) => box('udta', ...children);
const meta = box('meta', u32(0), box('hdlr', new Uint8Array(17)), box('ilst', cover));
const mp4 = (...boxes: Uint8Array[]) => new File(boxes as BlobPart[], 'DJI_20151107122253_0009_D.MP4');
const ftyp = box('ftyp', new TextEncoder().encode('isom'), u32(0));
const mdat = box('mdat', new Uint8Array(1000));

describe('readLiveInfo', () => {
  it('reads the frame a DJI Pocket marked as the photo, and its cover', async () => {
    const info = await readLiveInfo(
      mp4(
        ftyp,
        box('moov', box('mvhd', new Uint8Array(20)), udta(box('lthm', u32(47)), box('dbpm', u32(0)), meta)),
        mdat,
      ),
    );

    expect(info?.frame).toBe(47);
    expect(new Uint8Array(await info!.cover!.arrayBuffer())).toEqual(JPEG);
  });

  it('finds it when the movie header is at the end', async () => {
    const info = await readLiveInfo(mp4(ftyp, mdat, box('moov', udta(box('lthm', u32(45))))));

    expect(info).toEqual({ frame: 45, cover: undefined });
  });

  it('says a normal clip is not a live photo', async () => {
    await expect(
      readLiveInfo(mp4(ftyp, box('moov', udta(box('dbcm', bytes(0, 0, 0, 0, 1)), meta)), mdat)),
    ).resolves.toBeUndefined();
  });

  it('does not trip over a file that is not an MP4', async () => {
    await expect(readLiveInfo(new File(['not a movie at all'], 'x.MP4'))).resolves.toBeUndefined();
  });
});

describe('linkLivePhoto', () => {
  const fetchMock = vi.fn();
  const file = new File(['clip'], 'DJI_20151107122253_0009_D.MP4', {
    lastModified: Date.parse('2015-11-07T04:22:56Z'),
  });
  let video: Record<string, unknown>;
  const calls = (method: string, url: string) =>
    fetchMock.mock.calls.filter(([u, init]) => u === url && (init?.method ?? 'GET') === method);

  beforeEach(() => {
    video = {
      id: 'video',
      localDateTime: '2015-11-07T12:22:53.000Z',
      fileCreatedAt: '2015-11-07T04:22:53.000Z',
      exifInfo: { dateTimeOriginal: '2015-11-07T04:22:53.000Z', latitude: 48.9, longitude: 2.3 },
    };
    fetchMock.mockReset().mockImplementation((url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/n5/assets/video/frame?index=47') {
        return Promise.resolve(new Response(new Blob([JPEG], { type: 'image/jpeg' })));
      }
      if (url === '/api/assets' && method === 'POST') {
        return Promise.resolve(Response.json({ id: 'still', status: 'created' }, { status: 201 }));
      }
      if (url === '/api/assets/video') {
        return Promise.resolve(Response.json(video));
      }
      return Promise.resolve(Response.json({}));
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('makes the marked frame the photo of an upstream live photo, at the time and place of the clip', async () => {
    await linkLivePhoto('video', file, 47, { pollMs: 1 });

    const [[, upload]] = calls('POST', '/api/assets');
    const form = upload.body as FormData;
    expect((form.get('assetData') as File).name).toBe('DJI_20151107122253_0009_D.JPG');
    expect(form.get('fileCreatedAt')).toBe('2015-11-07T04:22:56.000Z');

    const updates = calls('PATCH', '/api/assets/still').map(([, init]) => JSON.parse(init.body));
    // a DJI clip says the moment in UTC; the camera's wall clock is in its name, with the offset between the two
    // (without one, upstream would fill in the server's zone)
    expect(updates).toEqual([
      { livePhotoVideoId: 'video' },
      { dateTimeOriginal: '2015-11-07T12:22:53.000+08:00', latitude: 48.9, longitude: 2.3 },
    ]);
  });

  it('takes the time of the clip when its name does not say it', async () => {
    const other = new File(['clip'], 'LIVE_0001.MP4', { lastModified: file.lastModified });

    await linkLivePhoto('video', other, 47, { pollMs: 1 });

    expect(JSON.parse(calls('PATCH', '/api/assets/still')[1][1].body).dateTimeOriginal).toBe(
      '2015-11-07T12:22:53.000+08:00',
    );
  });

  it('waits for the clip to be read before taking its time', async () => {
    const exif = video.exifInfo;
    video.exifInfo = { dateTimeOriginal: null };
    setTimeout(() => (video.exifInfo = exif), 20);

    await linkLivePhoto('video', file, 47, { pollMs: 5 });

    // the place comes from the clip once it was read
    expect(calls('GET', '/api/assets/video').length).toBeGreaterThan(1);
    expect(JSON.parse(calls('PATCH', '/api/assets/still')[1][1].body)).toEqual({
      dateTimeOriginal: '2015-11-07T12:22:53.000+08:00',
      latitude: 48.9,
      longitude: 2.3,
    });
  });

  it('leaves out the place when the clip has none', async () => {
    video.exifInfo = { dateTimeOriginal: '2015-11-07T04:22:53.000Z', latitude: null, longitude: null };

    await linkLivePhoto('video', file, 47, { pollMs: 1 });

    expect(JSON.parse(calls('PATCH', '/api/assets/still')[1][1].body)).toEqual({
      dateTimeOriginal: '2015-11-07T12:22:53.000+08:00',
    });
  });

  it('takes the offset of a camera set to another zone from its clip', async () => {
    // the wall clock is 5 hours ahead of UTC
    video.exifInfo = { dateTimeOriginal: '2015-11-07T07:22:53.000Z', latitude: null, longitude: null };

    await linkLivePhoto('video', file, 47, { pollMs: 1 });

    expect(JSON.parse(calls('PATCH', '/api/assets/still')[1][1].body).dateTimeOriginal).toBe(
      '2015-11-07T12:22:53.000+05:00',
    );
  });

  it('fails when the frame cannot be taken', async () => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(url.includes('/frame') ? new Response(null, { status: 500 }) : Response.json({})),
    );

    await expect(linkLivePhoto('video', file, 47, { pollMs: 1 })).rejects.toThrow('500');
    expect(calls('POST', '/api/assets')).toEqual([]);
  });

  describe('the capture time of a DJI clip', () => {
    const here = (time: string) => -new Date(time).getTimezoneOffset();

    it("is its name in this computer's zone when the camera kept its clock without a zone", () => {
      const offset = here('2015-10-17T11:20:28');
      expect(cameraDateTime('DJI_20151017112028_0152_D.MP4', '2015-10-17T11:20:28.000Z')).toBe(
        withOffset('2015-10-17T11:20:28.000', offset),
      );
    });

    it('is the moment of the clip when the clock of the name was off', () => {
      // DJI_20151018210622: the clip says 08:14Z
      const moment = new Date('2015-10-18T08:26:16.000Z');
      const offset = -moment.getTimezoneOffset();
      const local = new Date(moment.getTime() + offset * 60_000).toISOString().slice(0, 23);
      expect(cameraDateTime('DJI_20151018210622_0318_D.MP4', moment.toISOString())).toBe(withOffset(local, offset));
    });
  });
});
