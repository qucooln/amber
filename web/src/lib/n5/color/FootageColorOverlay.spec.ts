import FootageColorOverlay from '#lib/n5/color/FootageColorOverlay.svelte';
import { createLutRenderer } from '#lib/n5/color/lut-renderer.ts';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { tick } from 'svelte';

vi.mock('#lib/n5/color/lut-renderer.ts', () => ({ createLutRenderer: vi.fn() }));

const V1 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube';
const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';
const CUBE = ['LUT_3D_SIZE 2', '0 0 0', '1 0 0', '0 1 0', '1 1 0', '0 0 1', '1 0 1', '0 1 1', '1 1 1'].join('\n');
const restored = {
  assetId: 'clip-1',
  profile: 'dji-dlog',
  camera: 'Pocket 4P',
  restorable: true,
  restore: null,
  lut: null,
  effectiveLut: V2,
  luts: [V1, V2],
};

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
    await Promise.resolve();
  }
};

describe('FootageColorOverlay', () => {
  const fetchMock = vi.fn();
  const renderer = { setLut: vi.fn(), draw: vi.fn(), destroy: vi.fn() };
  let video: HTMLVideoElement;

  const respond = (color: unknown) =>
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url.startsWith('/api/n5/luts/')) {
        return Promise.resolve({ ok: true, text: () => Promise.resolve(CUBE) });
      }
      if (init?.method === 'PUT') {
        return Promise.resolve({ ok: true, json: () => Promise.resolve({ updated: 1 }) });
      }
      return Promise.resolve({ ok: true, json: () => Promise.resolve(color) });
    });

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.mocked(createLutRenderer).mockReset().mockReturnValue(renderer);
    renderer.setLut.mockReset();
    renderer.draw.mockReset();
    renderer.destroy.mockReset();
    video = document.createElement('video');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('stays out of the way for clips that are not restored', async () => {
    respond({ ...restored, profile: null, restorable: false, effectiveLut: null, luts: [] });

    await renderWithTooltips(FootageColorOverlay, { assetId: 'photo', video });
    await settle();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/assets/photo/color');
    expect(screen.queryByRole('button', { name: /Original/ })).not.toBeInTheDocument();
    expect(createLutRenderer).not.toHaveBeenCalled();
  });

  it('plays a log clip restored with its LUT', async () => {
    respond(restored);

    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    expect(screen.getByRole('button', { name: 'Restored · V2.0' })).toHaveAttribute('aria-pressed', 'true');
    expect(fetchMock).toHaveBeenCalledWith(`/api/n5/luts/dji-dlog/${encodeURIComponent(V2)}`);
    expect(renderer.setLut).toHaveBeenCalledWith(expect.objectContaining({ size: 2 }));
    expect(renderer.draw).toHaveBeenLastCalledWith(video, 0);
  });

  it('keeps the restored picture when the player hides its controls, only the toolbar hides', async () => {
    // media-chrome fades out everything over the video when the user is inactive, unless it has noautohide
    respond(restored);
    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    const picture = screen.getByTestId('n5-color-canvas').parentElement!;
    const toolbar = screen.getByRole('button', { name: 'Original' }).closest('[data-n5-color-toolbar]')!;
    expect(picture).toHaveAttribute('noautohide');
    expect(toolbar).not.toHaveAttribute('noautohide');
    expect(picture.contains(toolbar)).toBe(false);
  });

  it('draws the picture in the player gesture layer, under the controls and the toolbar', async () => {
    // media-chrome paints its gesture layer above the video and below its control layer; anything positioned in the
    // control layer covers the control bar, which is how the restored picture hid the controls and the toolbar on
    // desktops. That replaces media-chrome's click-to-play receiver, so it comes back; it only acts on
    // clicks that land on the video, so neither it nor the picture may catch clicks.
    respond(restored);
    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    const picture = screen.getByTestId('n5-color-canvas').parentElement!;
    expect(picture).toHaveAttribute('slot', 'gestures-chrome');
    expect(picture.className).not.toMatch(/\bz-/);
    expect(picture).toHaveClass('pointer-events-none');
    expect(document.querySelector('media-gesture-receiver[slot="gestures-chrome"]')).toHaveClass('pointer-events-none');
    expect(screen.getByRole('button', { name: 'Original' }).closest('[data-n5-color-toolbar]')).not.toHaveAttribute(
      'slot',
    );
  });

  it('keeps restoring after moving to the previous or next clip', async () => {
    // the viewer keeps this component and the <video> when you move to another clip; only assetId changes
    respond(restored);
    const { rerender } = await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    await rerender({ componentProps: { assetId: 'clip-2', video } });
    await settle();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/assets/clip-2/color');

    const canvas = screen.getByTestId('n5-color-canvas');
    expect(vi.mocked(createLutRenderer).mock.calls.at(-1)?.[0]).toBe(canvas);
    expect(renderer.setLut).toHaveBeenCalledTimes(2);
    expect(renderer.destroy).toHaveBeenCalled();
    expect(renderer.draw).toHaveBeenLastCalledWith(video, 0);
  });

  it('switches to the original look and to a side by side comparison', async () => {
    respond(restored);
    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Original' }));
    expect(screen.getByRole('button', { name: 'Original' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('n5-color-canvas')).not.toBeVisible();

    await fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await settle();
    expect(renderer.draw).toHaveBeenLastCalledWith(video, 0.5);
    expect(screen.getByRole('slider', { name: 'Drag to compare' })).toBeInTheDocument();
  });

  it('tries another LUT and saves it for the clip', async () => {
    respond(restored);
    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    await fireEvent.click(screen.getByRole('button', { name: 'Choose LUT' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'V1.0' }));
    await settle();
    expect(fetchMock).toHaveBeenCalledWith(`/api/n5/luts/dji-dlog/${encodeURIComponent(V1)}`);
    expect(screen.getByRole('button', { name: 'Restored · V1.0' })).toBeInTheDocument();

    await fireEvent.click(screen.getByRole('button', { name: 'Choose LUT' }));
    await fireEvent.click(screen.getByRole('menuitem', { name: 'Use for this clip' }));
    await settle();

    const put = fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT');
    expect(put?.[0]).toBe('/api/n5/assets/color');
    expect(JSON.parse(put?.[1].body)).toEqual({ assetIds: ['clip-1'], restore: true, lut: V1 });
  });

  it('shows the clip as shot when the browser has no WebGL2', async () => {
    respond(restored);
    vi.mocked(createLutRenderer).mockReturnValue(null);

    await renderWithTooltips(FootageColorOverlay, { assetId: 'clip-1', video });
    await settle();

    expect(screen.getByText('This browser cannot restore colors live')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Restored · V2.0' })).not.toBeInTheDocument();
  });
});
