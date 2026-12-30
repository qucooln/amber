import FootageColorSettings from '#lib/n5/color/FootageColorSettings.svelte';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';

const V1 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube';
const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';
const summary = {
  spaceId: 'space-1',
  profiles: [
    {
      profile: 'dji-dlog',
      restorable: true,
      count: 210,
      cameras: ['Pocket 4P'],
      enabled: true,
      lut: V2,
      luts: [V1, V2],
    },
    {
      profile: 'apple-log',
      restorable: true,
      count: 77,
      cameras: ['iPhone 15 Pro Max 13mm'],
      enabled: false,
      lut: null,
      luts: [],
    },
    { profile: 'rec709', restorable: false, count: 6, cameras: ['Pocket 4P'], enabled: false, lut: null, luts: [] },
  ],
};
const spaces = [{ id: 'space-1', name: '素材', ownerUserId: 'internal', folders: [] }];

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
    await Promise.resolve();
  }
};

describe('FootageColorSettings', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset().mockImplementation((_: string, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve(init?.method === 'PUT' ? { regenerated: 210 } : summary),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(toastManager, 'success').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const lastPut = () => {
    const call = fetchMock.mock.calls.findLast(([, init]) => init?.method === 'PUT');
    return call && { url: call[0], body: JSON.parse(call[1].body) };
  };

  it('lists each color mode of the space with its clips', async () => {
    await renderWithTooltips(FootageColorSettings, { spaces });
    await settle();

    expect(fetchMock).toHaveBeenCalledWith('/api/n5/spaces/space-1/color');
    expect(screen.getByText('D-Log')).toBeInTheDocument();
    expect(screen.getByText('Pocket 4P · 210 clips')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'Restore D-Log' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('combobox', { name: 'LUT for D-Log' })).toHaveValue(V2);
    expect(screen.getByText('No LUT available')).toBeInTheDocument();
    expect(screen.getByText('No restoring needed')).toBeInTheDocument();
    expect(screen.queryByRole('switch', { name: 'Restore Rec.709' })).not.toBeInTheDocument();
  });

  it('turns restoring off and tells how many thumbnails are remade', async () => {
    await renderWithTooltips(FootageColorSettings, { spaces });
    await settle();

    await fireEvent.click(screen.getByRole('switch', { name: 'Restore D-Log' }));
    await settle();

    expect(lastPut()).toEqual({
      url: '/api/n5/spaces/space-1/color',
      body: { profile: 'dji-dlog', enabled: false, lut: V2 },
    });
    expect(toastManager.success).toHaveBeenCalledWith('Regenerating 210 thumbnails');
  });

  it('switches the default LUT', async () => {
    await renderWithTooltips(FootageColorSettings, { spaces });
    await settle();

    await fireEvent.change(screen.getByRole('combobox', { name: 'LUT for D-Log' }), { target: { value: V1 } });
    await settle();

    expect(lastPut()?.body).toEqual({ profile: 'dji-dlog', enabled: true, lut: V1 });
  });
});
