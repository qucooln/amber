import { createLensOverview } from './overview.svelte.ts';
import { YEAR_LANES, YEAR_MARGIN, yearColumns, yearLayout } from './year-layout.ts';

const response = (year: number) => Response.json({ years: [{ year, count: 1, reps: [] }], rings: [] });
describe('year overview cache', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('waits for the latest width and set even if the initial load is still pending', async () => {
    const overview = createLensOverview();
    const first = Promise.withResolvers<Response>();
    const last = Promise.withResolvers<Response>();
    const fetchMock = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(last.promise);
    vi.stubGlobal('fetch', fetchMock);
    const loading = overview.load();
    await expect.poll(() => fetchMock.mock.calls.length).toBe(1);
    expect(fetchMock.mock.calls[0][0]).toContain('slots=21');
    overview.fit(720);
    overview.useSet('a'.repeat(32));
    overview.fit(1926);
    overview.useSet('b'.repeat(32));
    first.resolve(response(2024));
    await expect.poll(() => fetchMock.mock.calls.length).toBe(2);
    expect(overview.value).toBeUndefined();
    expect(fetchMock.mock.calls[1][0]).toBe('/api/n5/lens/overview?slots=60&ring=240&set=' + 'b'.repeat(32));
    last.resolve(response(2026));
    await loading;
    expect(overview.value?.years[0].year).toBe(2026);
    await overview.load();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('recovers from a superseded failure and retries a failed density change', async () => {
    const overview = createLensOverview();
    const first = Promise.withResolvers<Response>();
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(response(2026))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(response(2025));
    vi.stubGlobal('fetch', fetchMock);
    const loading = overview.load();
    await expect.poll(() => fetchMock.mock.calls.length).toBe(1);
    overview.fit(1930);
    first.reject(new Error('Network interrupted'));
    await loading;
    expect(overview.value?.years[0].year).toBe(2026);
    overview.fit(400);
    await overview.load();
    expect(overview.value?.years[0].year).toBe(2026);
    await overview.load();
    expect(overview.value?.years[0].year).toBe(2025);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});

describe('desktop year geometry', () => {
  const dense = {
    year: 2026,
    count: 22_000,
    reps: Array.from({ length: 60 }, (_, i) => ({
      id: String(i),
      thumbhash: null,
      from: '2026-02-01',
      to: '2026-02-01',
    })),
  };
  it.each([720, 912, 1240, 1926, 2400])(
    'fills %i pixels up to the right margin without stretching sparse years',
    (width) => {
      const n = yearColumns(width) * YEAR_LANES;
      const {
        bands: [year, sparse],
      } = yearLayout(
        [
          { ...dense, reps: dense.reps.slice(0, n) },
          { year: 2025, count: 1, reps: dense.reps.slice(0, 1) },
        ],
        width,
      );
      const last = year.rects.at(-1)!;
      expect(last.x + last.w).toBeCloseTo(width - YEAR_MARGIN);
      expect(sparse.rects).toHaveLength(1);
      expect(sparse.size).toBe(year.size);
    },
  );
  it('does not overflow on shrink while photos for the smaller viewport are in flight', () => {
    const {
      bands: [year],
    } = yearLayout([dense], 770);
    const last = year.rects.at(-1)!;
    expect(last.x + last.w).toBeCloseTo(770 - YEAR_MARGIN);
  });
});
