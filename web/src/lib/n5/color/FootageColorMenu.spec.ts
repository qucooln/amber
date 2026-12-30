import FootageColorMenu from '#lib/n5/color/FootageColorMenu.svelte';
import { renderWithTooltips } from '#test/unit/helpers.ts';
import { fireEvent, screen } from '#test/unit/n5/dom.ts';
import { toastManager } from '@immich/ui';
import { tick } from 'svelte';

const V1 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V1.0 size33.cube';
const V2 = 'DJI OSMO Pocket 4P D-Log to Rec.709 V2.0 size33.cube';

const settle = async () => {
  for (let i = 0; i < 6; i++) {
    await tick();
    await Promise.resolve();
  }
};

describe('FootageColorMenu', () => {
  const fetchMock = vi.fn();
  const onDone = vi.fn();

  beforeEach(() => {
    onDone.mockReset();
    fetchMock.mockReset().mockImplementation((_: string, init?: RequestInit) =>
      Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve(
            init?.method === 'PUT'
              ? { updated: 2 }
              : {
                  spaceId: 'space-1',
                  profiles: [
                    {
                      profile: 'dji-dlog',
                      restorable: true,
                      count: 2,
                      cameras: [],
                      enabled: true,
                      lut: V2,
                      luts: [V1, V2],
                    },
                  ],
                },
          ),
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(toastManager, 'success').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const open = async () => {
    await renderWithTooltips(FootageColorMenu, { spaceId: 'space-1', assetIds: () => ['a', 'b'], onDone });
    await settle();
    await fireEvent.click(screen.getByRole('button', { name: 'Color restore' }));
    await settle();
  };

  const putBody = () => JSON.parse(fetchMock.mock.calls.find(([, init]) => init?.method === 'PUT')?.[1].body);

  it.each([
    ['Show as shot', { restore: false, lut: null }],
    ['Restore colors', { restore: true, lut: null }],
    ['Follow the settings', { restore: null, lut: null }],
    ['Use V1.0', { restore: true, lut: V1 }],
  ])('%s for the selected clips', async (option, expected) => {
    await open();

    await fireEvent.click(screen.getByText(option));
    await settle();

    expect(putBody()).toEqual({ assetIds: ['a', 'b'], ...expected });
    expect(toastManager.success).toHaveBeenCalledWith('Updated 2 clips; thumbnails update in a moment');
    expect(onDone).toHaveBeenCalled();
  });
});
