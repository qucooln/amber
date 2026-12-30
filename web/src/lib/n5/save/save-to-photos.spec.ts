import { factory } from '#test/unit/factories.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { AssetTypeEnum } from '@immich/sdk';
import SaveToPhotosSheet from './SaveToPhotosSheet.svelte';
import { BIG_VIDEO, canSaveToPhotos, close, saveToPhotos, saving } from './save-to-photos.svelte.ts';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

const photo = factory.asset({ type: AssetTypeEnum.Image, originalFileName: 'DJI_0001_D.JPG' });
const clip = (bytes: number) =>
  factory.asset({
    type: AssetTypeEnum.Video,
    originalFileName: 'DJI_0002_D.MP4',
    exifInfo: { ...factory.asset().exifInfo, fileSizeInByte: bytes },
  });

describe('saving to the photo library', () => {
  const share = vi.fn();
  const userAgent = (value: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value);
  const fetchMock = vi.fn();

  beforeEach(() => {
    userAgent(IPHONE);
    Object.defineProperties(navigator, {
      canShare: { value: () => true, configurable: true },
      share: { value: share, configurable: true },
    });
    share.mockReset().mockResolvedValue(undefined);
    fetchMock.mockReset().mockImplementation((url: string) =>
      Promise.resolve(
        new Response(new Uint8Array(1000), {
          headers: { 'content-type': url.includes('playback') ? 'video/mp4' : 'image/jpeg', 'content-length': '1000' },
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    close();
    Reflect.deleteProperty(navigator, 'canShare');
    Reflect.deleteProperty(navigator, 'share');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is only for iPhones and iPads that can share files; computers keep downloading', () => {
    expect(canSaveToPhotos()).toBe(true);

    userAgent('Mozilla/5.0 (Windows NT 10.0)');
    expect(canSaveToPhotos()).toBe(false);
  });

  it('fetches the original and opens the share sheet with it, then is done', async () => {
    await saveToPhotos([photo]);

    expect(fetchMock.mock.calls[0][0]).toContain(`/assets/${photo.id}/original`);
    const [{ files }] = share.mock.calls[0] as [{ files: File[] }];
    expect(files.map(({ name, type, size }) => [name, type, size])).toEqual([['DJI_0001_D.JPG', 'image/jpeg', 1000]]);
    expect(saving.phase).toBe('idle');
  });

  it('asks for one tap when the browser no longer allows the sheet by itself', async () => {
    share.mockRejectedValueOnce(new DOMException('needs a tap', 'NotAllowedError'));
    await renderWithTooltips(SaveToPhotosSheet, {});

    await saveToPhotos([photo]);
    expect(saving.phase).toBe('ready');
    await vi.waitFor(() => expect(document.querySelector('[data-n5-save-share]')).not.toBeNull());

    await fireEvent.click(document.querySelector('[data-n5-save-share]')!);

    await vi.waitFor(() => expect(share).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(document.querySelector('[data-n5-save]')).toBeNull());
  });

  it('offers the smaller playback version of a big video first', async () => {
    await renderWithTooltips(SaveToPhotosSheet, {});

    await saveToPhotos([clip(BIG_VIDEO + 1)]);
    expect(saving.phase).toBe('choose');
    expect(fetchMock).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('button', { name: 'Save the smaller version' }));

    await vi.waitFor(() => expect(share).toHaveBeenCalled());
    expect(fetchMock.mock.calls[0][0]).toContain('/video/playback');
    const [{ files }] = share.mock.calls[0] as [{ files: File[] }];
    expect(files[0].name).toBe('DJI_0002_D.mp4');
  });

  it('saves several in one share sheet', async () => {
    await saveToPhotos([photo, clip(5000)]);

    const [{ files }] = share.mock.calls[0] as [{ files: File[] }];
    expect(files).toHaveLength(2);
  });
});
