import { createRawSnippet, tick } from 'svelte';
import { render } from 'vitest-browser-svelte';
import FootageUploads from './FootageUploads.svelte';
import UploadDropZone from './UploadDropZone.svelte';
import { clearFinishedUploads, uploads } from './upload-queue.svelte.ts';

const file = (name: string) => new File(['clip'], name, { type: 'video/mp4' });

const filesDrag = (type: string, files: File[]) => {
  const dataTransfer = new DataTransfer();
  for (const item of files) {
    dataTransfer.items.add(item);
  }
  return new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer });
};

describe('UploadDropZone', () => {
  it('takes the files dropped on it, and keeps upstream from seeing them', async () => {
    const onFiles = vi.fn();
    const bodyDrop = vi.fn();
    document.body.addEventListener('drop', bodyDrop);
    // `target` is also a render option: the props go in explicitly
    await render(UploadDropZone, {
      props: {
        target: '青岚',
        onFiles,
        children: createRawSnippet(() => ({ render: () => '<div style="height:200px">grid</div>' })),
      },
    });
    const zone = document.querySelector('[data-n5-drop-zone]')!;

    zone.dispatchEvent(filesDrag('dragenter', [file('a.MP4')]));
    await expect
      .poll(() => document.querySelector('[data-n5-drop-overlay]')?.textContent)
      .toContain('Drop to upload into "青岚"');
    zone.dispatchEvent(filesDrag('drop', [file('a.MP4'), file('b.MP4')]));

    expect(onFiles.mock.calls[0][0].map((dropped: File) => dropped.name)).toEqual(['a.MP4', 'b.MP4']);
    expect(bodyDrop).not.toHaveBeenCalled();
    document.body.removeEventListener('drop', bodyDrop);
  });
});

describe('FootageUploads', () => {
  afterEach(() => {
    clearFinishedUploads();
  });

  it('shows each upload with its progress, and where a taken name went', async () => {
    uploads.items.push(
      { id: '1', spaceId: 's', kind: 'footage', file: file('a.MP4'), status: 'uploading', loaded: 2, total: 4 },
      {
        id: '2',
        spaceId: 's',
        kind: 'footage',
        file: file('b.MP4'),
        status: 'done',
        loaded: 4,
        total: 4,
        savedAs: 'b (2).MP4',
      },
      {
        id: '3',
        spaceId: 's',
        kind: 'footage',
        file: file('c.MP4'),
        status: 'error',
        loaded: 0,
        total: 4,
        error: 'invalid-name',
      },
    );
    await render(FootageUploads, {});

    const panel = document.querySelector('[data-n5-uploads]')!.textContent!;
    expect(panel).toContain('Uploads 1/3');
    expect(panel).toContain('50%');
    expect(panel).toContain('Saved as b (2).MP4');
    expect(panel).toContain('Failed: names cannot be empty');
    uploads.items[0].status = 'cancelled';
  });

  it('says when the photo library already had a photo', async () => {
    uploads.items.push({
      id: '4',
      spaceId: 's',
      kind: 'photo',
      file: file('DJI_0002.JPG'),
      status: 'done',
      loaded: 4,
      total: 4,
      savedAs: 'DJI_0002.JPG',
      duplicate: true,
    });
    await render(FootageUploads, {});

    expect(document.querySelector('[data-n5-uploads]')!.textContent).toContain('Already in the photo library');
    uploads.items = [];
  });

  it('asks before the page is left while something is still uploading', async () => {
    uploads.items.push({
      id: '5',
      spaceId: 's',
      kind: 'footage',
      file: file('a.MP4'),
      status: 'uploading',
      loaded: 1,
      total: 4,
    });
    await render(FootageUploads, {});

    const leaving = new Event('beforeunload', { cancelable: true });
    dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(true);

    uploads.items[0].status = 'done';
    await tick();
    const leavingLater = new Event('beforeunload', { cancelable: true });
    dispatchEvent(leavingLater);
    expect(leavingLater.defaultPrevented).toBe(false);
    uploads.items = [];
  });

  it('says when a clip is being made a live photo, and when that failed', async () => {
    uploads.items.push(
      {
        id: '6',
        spaceId: 's',
        kind: 'live',
        file: file('a.MP4'),
        status: 'uploading',
        loaded: 4,
        total: 4,
        linking: true,
      },
      { id: '7', spaceId: 's', kind: 'live', file: file('b.MP4'), status: 'error', loaded: 0, total: 4, error: 'live' },
    );
    await render(FootageUploads, {});

    const panel = document.querySelector('[data-n5-uploads]')!.textContent!;
    expect(panel).toContain('Making it a Live photo…');
    expect(panel).toContain('Failed: could not make it a Live photo');
    uploads.items = [];
  });
});
