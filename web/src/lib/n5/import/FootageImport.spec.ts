import { cancelUpload, clearFinishedUploads, uploads } from '#lib/n5/upload/upload-queue.svelte.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { FakeXhr } from '#test/unit/n5/fake-xhr.ts';
import { liveClip } from '#test/unit/n5/mp4.ts';
import { toastManager } from '@immich/ui';
import { render } from 'vitest-browser-svelte';
import FootageImport from './FootageImport.svelte';
import { isPresent, permissionOf, rememberedCardFolder, type CardFolder } from './card-handle.ts';
import { filesOf } from './card-source.ts';
import { resetImportSession } from './import-session.svelte.ts';
import { linkLivePhoto } from './live-photo.ts';

vi.mock('./live-photo.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./live-photo.ts')>()),
  linkLivePhoto: vi.fn().mockResolvedValue('still'),
}));
// previews are made from real pictures and clips in the browser; here only their place matters
vi.mock('./card-preview.ts', () => ({
  imagePreview: vi.fn(() => Promise.resolve({})),
  videoPreview: vi.fn(() => Promise.resolve({ duration: 42 })),
}));

// the card picked last, as the browser keeps it
vi.mock('./card-handle.ts', () => ({
  rememberCardFolder: vi.fn(() => Promise.resolve()),
  rememberedCardFolder: vi.fn(() => Promise.resolve()),
  permissionOf: vi.fn(() => Promise.resolve('granted')),
  askPermission: vi.fn(() => Promise.resolve('granted')),
  isPresent: vi.fn(() => Promise.resolve(true)),
}));
vi.mock('./card-source.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./card-source.ts')>()),
  canViewFolder: vi.fn(() => true),
  filesOf: vi.fn(() => Promise.resolve([])),
}));

vi.mock('$app/state', () => ({ page: { url: new URL('http://localhost/import'), params: {} } }));

const at = new Date('2015-11-07T10:30:00').getTime();
const card = (name: string) => new File(['xxxx'], name, { lastModified: at });
const OLD_CLIP = 'DJI_20151107093000_0001_D.MP4';
const NEW_CLIP = 'DJI_20151107110000_0003_D.MP4';
const PHOTO = 'DJI_20151107104000_0002_D.JPG';
const OLDER_PHOTO = 'DJI_20151106090000_0001_D.JPG';

const tile = (name: string) =>
  document.querySelector<HTMLButtonElement>(`[data-n5-card-tile][aria-label="${CSS.escape(name)}"]`)!;
const nameOf = (xhr: FakeXhr) => ((xhr.body as FormData).get('assetData') as File).name;

describe('FootageImport', () => {
  const fetchMock = vi.fn();
  let importedBefore: Set<string>;
  const posted = (path: string) =>
    fetchMock.mock.calls
      .filter(([url]) => url === `/api/n5/import/${path}`)
      .map(([, init]) => JSON.parse(init.body).files);

  const choose = async (files: File[]) => {
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new DataTransfer();
    for (const file of files) {
      transfer.items.add(file);
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => expect(document.querySelector('[data-n5-import-toolbar]')).not.toBeNull());
  };
  const startButton = () => document.querySelector<HTMLButtonElement>('[data-n5-import-start]')!;

  beforeEach(async () => {
    importedBefore = new Set([OLD_CLIP]);
    FakeXhr.all = [];
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    fetchMock.mockReset().mockImplementation((url: string, init: RequestInit) => {
      if (url.endsWith('/import/check')) {
        const { files } = JSON.parse(init.body as string) as { files: { name: string }[] };
        return Promise.resolve(Response.json({ imported: files.map(({ name }) => importedBefore.has(name)) }));
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    vi.stubGlobal('fetch', fetchMock);
    await renderWithTooltips(FootageImport, {});
  });

  afterEach(() => {
    for (const item of uploads.items) {
      cancelUpload(item.id);
    }
    clearFinishedUploads();
    resetImportSession();
    vi.mocked(rememberedCardFolder).mockResolvedValue(undefined);
    vi.mocked(isPresent).mockResolvedValue(true);
    vi.unstubAllGlobals();
  });

  it('shows everything on the card by day, marks what was imported before and picks the new ones', async () => {
    await choose([
      card(OLD_CLIP),
      card(NEW_CLIP),
      card('DJI_20151107110000_0003_D.LRF'),
      card(PHOTO),
      card(OLDER_PHOTO),
    ]);

    expect(posted('check')[0]).toEqual(
      expect.arrayContaining([
        { name: OLD_CLIP, size: 4, modifiedAt: at, kind: 'video' },
        { name: NEW_CLIP, size: 4, modifiedAt: at, kind: 'video' },
        { name: PHOTO, size: 4, modifiedAt: at, kind: 'photo' },
      ]),
    );
    expect(document.querySelector('[data-n5-import-counts]')!.textContent).toContain(
      '4 on the card · 3 new · 1 imported before',
    );
    expect(document.querySelector('[data-n5-import-skipped]')!.textContent).toContain('1 LRF proxy files skipped');
    // newest day first
    expect(
      [...document.querySelectorAll('[data-n5-import-day]')].map((day) => (day as HTMLElement).dataset.n5ImportDay),
    ).toEqual(['2015-11-07', '2015-11-06']);
    expect(tile(OLD_CLIP).dataset.n5CardTile).toBe('imported');
    expect(tile(OLD_CLIP).querySelector('[data-n5-card-imported]')).not.toBeNull();
    expect(tile(OLD_CLIP).getAttribute('aria-pressed')).toBe('false');
    expect(tile(NEW_CLIP).getAttribute('aria-pressed')).toBe('true');
    expect(startButton().textContent).toContain('Import 3 picked (12 B)');
  });

  it('imports only what is picked, and the tiles turn imported', async () => {
    await choose([card(NEW_CLIP), card(PHOTO), card(OLDER_PHOTO)]);
    await fireEvent.click(tile(OLDER_PHOTO));
    expect(tile(OLDER_PHOTO).getAttribute('aria-pressed')).toBe('false');

    await fireEvent.click(startButton());

    expect(FakeXhr.all.map((xhr) => nameOf(xhr)).toSorted()).toEqual([NEW_CLIP, PHOTO].toSorted());
    await vi.waitFor(() => expect(tile(NEW_CLIP).querySelector('[data-n5-card-progress]')).not.toBeNull());
    for (const xhr of FakeXhr.all) {
      xhr.finish(201, { id: `id-${nameOf(xhr)}`, status: 'created' });
    }

    await vi.waitFor(() => expect(posted('records')).toHaveLength(2));
    await vi.waitFor(() => expect(tile(NEW_CLIP).dataset.n5CardTile).toBe('imported'));
    expect(tile(PHOTO).dataset.n5CardTile).toBe('imported');
    expect(tile(OLDER_PHOTO).dataset.n5CardTile).toBe('new');
    expect(document.querySelector('[data-n5-import-counts]')!.textContent).toContain(
      '3 on the card · 1 new · 2 imported before',
    );
  });

  it('picks or unpicks the new ones of a day, and picks all new or none', async () => {
    await choose([card(NEW_CLIP), card(PHOTO), card(OLDER_PHOTO)]);
    const day = document.querySelector('[data-n5-import-day="2015-11-07"]')!;

    await fireEvent.click(screen.getByRole('button', { name: 'Pick none' }));
    expect(startButton().disabled).toBe(true);

    await fireEvent.click(
      [...day.querySelectorAll('button')].find((button) => button.textContent?.includes('Pick the new ones'))!,
    );
    expect(tile(NEW_CLIP).getAttribute('aria-pressed')).toBe('true');
    expect(tile(PHOTO).getAttribute('aria-pressed')).toBe('true');
    expect(tile(OLDER_PHOTO).getAttribute('aria-pressed')).toBe('false');

    await fireEvent.click(screen.getByRole('button', { name: 'Pick all new' }));
    expect(tile(OLDER_PHOTO).getAttribute('aria-pressed')).toBe('true');
  });

  it('tracks separate files with matching names, timestamps and sizes independently', async () => {
    await choose([card(PHOTO), card(PHOTO)]);
    const rows = document.querySelectorAll('[data-n5-card-tile]');
    expect(rows).toHaveLength(2);
    await fireEvent.click(startButton());
    FakeXhr.all[0].finish(201, { id: 'first', status: 'created' });
    await vi.waitFor(() => expect(rows[0].querySelector('[data-n5-card-imported]')).not.toBeNull());
    expect(rows[1].querySelector('[data-n5-card-progress]')).not.toBeNull();
  });

  it('shows the new or the imported ones only', async () => {
    await choose([card(OLD_CLIP), card(NEW_CLIP)]);

    await fireEvent.click(screen.getByRole('tab', { name: 'Imported' }));
    expect(
      [...document.querySelectorAll('[data-n5-card-tile]')].map((node) => node.getAttribute('aria-label')),
    ).toEqual([OLD_CLIP]);

    await fireEvent.click(screen.getByRole('tab', { name: 'New' }));
    expect(
      [...document.querySelectorAll('[data-n5-card-tile]')].map((node) => node.getAttribute('aria-label')),
    ).toEqual([NEW_CLIP]);
  });

  it('says when everything on the card is in the photo library', async () => {
    importedBefore = new Set([OLD_CLIP, NEW_CLIP]);

    await choose([card(OLD_CLIP), card(NEW_CLIP)]);

    expect(document.querySelector('[data-n5-import-skipped]')!.textContent).toContain(
      'Everything on this card is in the photo library',
    );
    expect(startButton().disabled).toBe(true);
  });

  it('marks what did not make it, still picked, and imports it again', async () => {
    await choose([card(NEW_CLIP), card(PHOTO)]);
    await fireEvent.click(startButton());

    FakeXhr.all.find((xhr) => nameOf(xhr) === PHOTO)!.finish(201, { id: 'asset-1', status: 'created' });
    FakeXhr.all.find((xhr) => nameOf(xhr) === NEW_CLIP)!.finish(507, { message: 'disk full' });

    await vi.waitFor(() => expect(tile(NEW_CLIP).textContent).toContain('Failed'));
    expect(tile(NEW_CLIP).getAttribute('aria-pressed')).toBe('true');
    await fireEvent.click(startButton());

    expect(FakeXhr.all).toHaveLength(3);
    expect(nameOf(FakeXhr.all[2])).toBe(NEW_CLIP);
    expect(posted('records')).toHaveLength(1);
  });

  it('says it could not check the card, and lets you choose again', async () => {
    const danger = vi.spyOn(toastManager, 'danger').mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));
    const input = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const transfer = new DataTransfer();
    transfer.items.add(card(NEW_CLIP));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await vi.waitFor(() =>
      expect(danger).toHaveBeenCalledWith(expect.stringContaining('Could not check which files were imported before')),
    );
    expect(screen.getByRole('button', { name: 'Choose the memory card' })).toBeInTheDocument();
    danger.mockRestore();
  });

  it('puts live photos in the photo library as live photos', async () => {
    const live = liveClip('DJI_20151107122253_0009_D.MP4', 47, at);
    await choose([live, card(NEW_CLIP)]);

    // asked as a live photo: footage with the same name and size does not count as imported
    expect(posted('check')[0]).toContainEqual({ name: live.name, size: live.size, modifiedAt: at, kind: 'live' });
    expect(tile(live.name).textContent).toContain('LIVE');

    await fireEvent.click(startButton());
    const liveRequest = FakeXhr.all.find((xhr) => nameOf(xhr) === live.name)!;
    liveRequest.finish(201, { id: 'video', status: 'created' });

    await vi.waitFor(() => expect(linkLivePhoto).toHaveBeenCalledWith('video', live, 47));
    await vi.waitFor(() =>
      expect(posted('records').flat()).toContainEqual({ name: live.name, size: live.size, modifiedAt: at }),
    );
  });

  describe('the card stays until it is taken out', () => {
    it('keeps the pictures, picks and progress when you go to another page and come back', async () => {
      await choose([card(NEW_CLIP), card(PHOTO), card(OLDER_PHOTO)]);
      await fireEvent.click(tile(OLDER_PHOTO));
      await fireEvent.click(startButton());
      FakeXhr.all.find((xhr) => nameOf(xhr) === PHOTO)!.finish(201, { id: 'asset-1', status: 'created' });
      await vi.waitFor(() => expect(tile(PHOTO).dataset.n5CardTile).toBe('imported'));

      // another page, then back
      document.body.replaceChildren();
      await renderWithTooltips(FootageImport, {});

      expect(document.querySelector('[data-n5-import-toolbar]')).not.toBeNull();
      expect(tile(PHOTO).dataset.n5CardTile).toBe('imported');
      expect(tile(OLDER_PHOTO).getAttribute('aria-pressed')).toBe('false');
      expect(tile(NEW_CLIP).querySelector('[data-n5-card-progress]')).not.toBeNull();
    });

    it('reads the card picked last by itself when the page opens and it is in', async () => {
      const folder = { kind: 'directory', name: 'DJI_001', values: vi.fn() } as unknown as CardFolder;
      vi.mocked(rememberedCardFolder).mockResolvedValue(folder);
      vi.mocked(filesOf).mockResolvedValue([card(NEW_CLIP), card(OLD_CLIP)]);
      document.body.replaceChildren();

      await render(FootageImport, {});

      await vi.waitFor(() => expect(document.querySelector('[data-n5-import-toolbar]')).not.toBeNull());
      expect(tile(OLD_CLIP).dataset.n5CardTile).toBe('imported');
      expect(tile(NEW_CLIP).getAttribute('aria-pressed')).toBe('true');
    });

    it('waits for the card when it is not in, and reads it once it is put in', async () => {
      vi.useFakeTimers({ toFake: ['setInterval'] });
      const folder = { kind: 'directory', name: 'DJI_001', values: vi.fn() } as unknown as CardFolder;
      vi.mocked(rememberedCardFolder).mockResolvedValue(folder);
      vi.mocked(isPresent).mockResolvedValue(false);
      vi.mocked(filesOf).mockResolvedValue([card(NEW_CLIP)]);
      document.body.replaceChildren();
      await render(FootageImport, {});

      await vi.waitFor(() => expect(document.querySelector('[data-n5-import-waiting]')).not.toBeNull());
      vi.mocked(isPresent).mockResolvedValue(true);
      vi.advanceTimersByTime(3000);

      await vi.waitFor(() => expect(document.querySelector('[data-n5-import-toolbar]')).not.toBeNull());
      expect(tile(NEW_CLIP)).not.toBeNull();
      vi.useRealTimers();
    });

    it('says when the card was taken out, keeping the list', async () => {
      vi.useFakeTimers({ toFake: ['setInterval'] });
      const folder = { kind: 'directory', name: 'DJI_001', values: vi.fn() } as unknown as CardFolder;
      vi.mocked(rememberedCardFolder).mockResolvedValue(folder);
      vi.mocked(filesOf).mockResolvedValue([card(NEW_CLIP)]);
      vi.mocked(permissionOf).mockResolvedValue('granted');
      document.body.replaceChildren();
      await render(FootageImport, {});
      await vi.waitFor(() => expect(document.querySelector('[data-n5-import-toolbar]')).not.toBeNull());

      vi.mocked(isPresent).mockResolvedValue(false);
      vi.advanceTimersByTime(3000);

      await vi.waitFor(() => expect(document.querySelector('[data-n5-import-gone]')).not.toBeNull());
      expect(tile(NEW_CLIP)).not.toBeNull();
      vi.useRealTimers();
    });
  });
});
