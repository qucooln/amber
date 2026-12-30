import { linkLivePhoto } from '../import/live-photo.ts';
import {
  cancelUpload,
  clearFinishedUploads,
  enqueueImport,
  enqueueUploads,
  onUploadsFinished,
  uploads,
} from './upload-queue.svelte.ts';

vi.mock('../import/live-photo.ts', () => ({ linkLivePhoto: vi.fn() }));

// a stand-in for the browser's XMLHttpRequest that the test finishes by hand
class FakeXhr extends EventTarget {
  static all: FakeXhr[] = [];
  method = '';
  url = '';
  headers: Record<string, string> = {};
  body: unknown;
  status = 0;
  responseText = '';
  upload = new EventTarget();
  constructor() {
    super();
    FakeXhr.all.push(this);
  }
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: unknown) {
    this.body = body;
  }
  abort() {
    this.dispatchEvent(new Event('abort'));
  }
  finish(status: number, response: unknown) {
    this.status = status;
    this.responseText = JSON.stringify(response);
    this.dispatchEvent(new Event('load'));
  }
}

const file = (name: string) => new File(['clip'], name, { type: 'video/mp4' });

describe('upload queue', () => {
  beforeEach(() => {
    FakeXhr.all = [];
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
  });

  afterEach(() => {
    for (const item of uploads.items) {
      cancelUpload(item.id);
    }
    clearFinishedUploads();
    vi.unstubAllGlobals();
  });

  it('sends each file as the body, into the folder, four at a time', () => {
    enqueueUploads(
      'space-1',
      ['a', 'b', 'c', 'd', 'e'].map((name) => file(`${name}.MP4`)),
      '/footage/video/青岚',
    );

    expect(FakeXhr.all).toHaveLength(4);
    const [first] = FakeXhr.all;
    expect(first.method).toBe('POST');
    const url = new URL(first.url, 'http://localhost');
    expect(url.pathname).toBe('/api/n5/spaces/space-1/upload');
    expect(url.searchParams.get('folder')).toBe('/footage/video/青岚');
    expect(url.searchParams.get('name')).toBe('a.MP4');
    expect(first.headers['Content-Type']).toBe('application/octet-stream');
    expect(uploads.items.map(({ status }) => status)).toEqual([
      'uploading',
      'uploading',
      'uploading',
      'uploading',
      'waiting',
    ]);

    first.finish(201, { path: '/footage/video/青岚/a.MP4', name: 'a.MP4', size: 4 });

    expect(FakeXhr.all).toHaveLength(5);
    expect(uploads.items[0].status).toBe('done');
  });

  it('shows progress, and the name it was saved as when that was taken', () => {
    enqueueUploads('space-1', [file('a.MP4')]);
    const [xhr] = FakeXhr.all;

    xhr.upload.dispatchEvent(new ProgressEvent('progress', { loaded: 2, total: 4 }));
    expect(uploads.items[0].loaded).toBe(2);
    expect(new URL(xhr.url, 'http://localhost').searchParams.has('folder')).toBe(false);

    xhr.finish(201, { path: '/footage/video/上传/2015-11-05/a (2).MP4', name: 'a (2).MP4', size: 4 });
    expect(uploads.items[0]).toMatchObject({ status: 'done', savedAs: 'a (2).MP4' });
  });

  it('can be cancelled, waiting or under way', () => {
    enqueueUploads('space-1', [file('a.MP4'), file('b.MP4'), file('c.MP4')]);
    const [first, third] = [uploads.items[0], uploads.items[2]];

    cancelUpload(third.id);
    cancelUpload(first.id);

    expect(uploads.items.map(({ status }) => status)).toEqual(['cancelled', 'uploading', 'cancelled']);
  });

  it('tells when everything is through, and says why one failed', () => {
    const finished = vi.fn();
    const stop = onUploadsFinished(finished);
    enqueueUploads('space-1', [file('a.MP4'), file('b.MP4')]);

    FakeXhr.all[0].finish(201, { path: '/x/a.MP4', name: 'a.MP4', size: 4 });
    expect(finished).not.toHaveBeenCalled();
    FakeXhr.all[1].finish(400, { message: 'invalid-name' });

    expect(uploads.items[1]).toMatchObject({ status: 'error', error: 'invalid-name' });
    expect(finished).toHaveBeenCalledTimes(1);
    stop();
  });

  describe('importing a memory card', () => {
    const modified = new Date('2015-11-07T10:30:00Z').getTime();
    const clip = new File(['clip'], 'DJI_20151107103000_0001_D.MP4', { lastModified: modified });
    const photo = new File(['photo'], 'DJI_20151107104000_0002_D.JPG', { lastModified: modified });

    it('uploads a clip to the photo library the way upstream does', () => {
      const onDone = vi.fn();
      enqueueImport([{ file: clip, kind: 'video' }], onDone);

      const [xhr] = FakeXhr.all;
      expect(xhr.url).toBe('/api/assets');
      expect((xhr.body as FormData).get('assetData')).toBeInstanceOf(File);

      xhr.finish(201, { id: 'asset-1', status: 'created' });

      expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ file: clip, status: 'done' }));
    });

    it('uploads a photo to the photo library the way upstream does', () => {
      const onDone = vi.fn();
      enqueueImport([{ file: photo, kind: 'photo' }], onDone);

      const [xhr] = FakeXhr.all;
      expect(xhr.method).toBe('POST');
      expect(xhr.url).toBe('/api/assets');
      expect(xhr.headers['Content-Type']).toBeUndefined();
      const form = xhr.body as FormData;
      expect((form.get('assetData') as File).name).toBe(photo.name);
      expect(form.get('fileCreatedAt')).toBe('2015-11-07T10:30:00.000Z');
      expect(form.get('fileModifiedAt')).toBe('2015-11-07T10:30:00.000Z');

      xhr.finish(201, { id: 'asset-1', status: 'created' });

      expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ file: photo, status: 'done' }));
      expect(uploads.items[0].duplicate).toBeFalsy();
    });

    it('takes a photo the library already has as imported', () => {
      const onDone = vi.fn();
      enqueueImport([{ file: photo, kind: 'photo' }], onDone);

      FakeXhr.all[0].finish(200, { id: 'asset-1', status: 'duplicate' });

      expect(onDone).toHaveBeenCalled();
      expect(uploads.items[0]).toMatchObject({ status: 'done', duplicate: true });
    });

    it('releases slots on invalid acknowledgements and continues across a send failure', () => {
      const done = vi.fn();
      const send = vi.spyOn(FakeXhr.prototype, 'send').mockImplementationOnce(() => {
        throw new Error('unavailable');
      });
      try {
        enqueueImport(
          Array.from({ length: 7 }, (_, i) => ({ file: file(i + '.jpg'), kind: 'photo' })),
          done,
        );
        expect(FakeXhr.all).toHaveLength(5);
        const broken = FakeXhr.all[1];
        broken.status = 200;
        broken.responseText = '<html>Disconnected</html>';
        broken.dispatchEvent(new Event('load'));
        FakeXhr.all[2].finish(200, {});
        expect(FakeXhr.all).toHaveLength(7);
        FakeXhr.all[3].dispatchEvent(new Event('timeout'));
        for (const xhr of FakeXhr.all.slice(4)) {
          xhr.finish(201, { id: 'ok', status: 'created' });
        }
        expect(uploads.items.map(({ status }) => status)).toEqual([
          'error',
          'error',
          'error',
          'error',
          'done',
          'done',
          'done',
        ]);
        expect(done).toHaveBeenCalledTimes(3);
      } finally {
        send.mockRestore();
      }
    });

    it('does not count a failed or cancelled upload as imported', () => {
      const onDone = vi.fn();
      const ids = enqueueImport(
        [
          { file: clip, kind: 'video' },
          { file: photo, kind: 'photo' },
        ],
        onDone,
      );

      FakeXhr.all[0].finish(507, { message: 'disk full' });
      cancelUpload(ids[1]);

      expect(onDone).not.toHaveBeenCalled();
      expect(uploads.items.map(({ status }) => status)).toEqual(['error', 'cancelled']);
    });
  });

  describe('importing a live photo', () => {
    const clip = new File(['clip'], 'DJI_20151107122253_0009_D.MP4', { lastModified: 1 });
    const settle = async () => {
      for (let i = 0; i < 5; i++) {
        await Promise.resolve();
      }
    };

    it('puts the clip in the photo library, then makes the marked frame its photo', async () => {
      let linked!: () => void;
      vi.mocked(linkLivePhoto).mockReturnValue(new Promise((resolve) => (linked = () => resolve('still'))));
      const onDone = vi.fn();
      enqueueImport([{ file: clip, kind: 'live', frame: 47 }], onDone);

      expect(FakeXhr.all[0].url).toBe('/api/assets');
      expect(((FakeXhr.all[0].body as FormData).get('assetData') as File).name).toBe(clip.name);
      FakeXhr.all[0].finish(201, { id: 'video', status: 'created' });

      expect(linkLivePhoto).toHaveBeenCalledWith('video', clip, 47);
      expect(uploads.items[0]).toMatchObject({ status: 'uploading', linking: true });
      expect(onDone).not.toHaveBeenCalled();

      linked();
      await settle();
      expect(uploads.items[0]).toMatchObject({ status: 'done', linking: false });
      expect(onDone).toHaveBeenCalledTimes(1);
    });

    it('fails when it could not be made a live photo', async () => {
      vi.mocked(linkLivePhoto).mockRejectedValue(new Error('HTTP 500'));
      const onDone = vi.fn();
      enqueueImport([{ file: clip, kind: 'live', frame: 47 }], onDone);

      FakeXhr.all[0].finish(201, { id: 'video', status: 'created' });
      await settle();

      expect(uploads.items[0]).toMatchObject({ status: 'error', error: 'live' });
      expect(onDone).not.toHaveBeenCalled();
    });

    it('leaves a clip the library already had alone', () => {
      vi.mocked(linkLivePhoto).mockClear();
      const onDone = vi.fn();
      enqueueImport([{ file: clip, kind: 'live', frame: 47 }], onDone);

      FakeXhr.all[0].finish(200, { id: 'video', status: 'duplicate' });

      expect(linkLivePhoto).not.toHaveBeenCalled();
      expect(uploads.items[0]).toMatchObject({ status: 'done', duplicate: true });
    });
  });
});
