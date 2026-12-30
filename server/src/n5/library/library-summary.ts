import { cameraLabel, type CameraSource } from 'src/n5/library/camera-label.js';

// n5 (the inspector, «this screen»): what a span of the photos page holds: how many,
// how big, from when to when, and the cameras, places and kinds most of it is (four of each at most)
export type SummaryRows = {
  totals: {
    count: number;
    bytes: string | number | null;
    first: string | null;
    last: string | null;
    videos: number;
    live: number;
  };
  cameras: (CameraSource & { count: number })[];
  places: { place: string; count: number }[];
};
export type LibrarySummary = {
  count: number;
  bytes: number;
  from: string | null;
  to: string | null;
  // label: the full name; key: what the photos page's filter calls it (camera-label.ts, short)
  cameras: { label: string; key: string; count: number }[];
  places: { label: string; count: number }[];
  types: { type: 'photo' | 'live' | 'video'; count: number }[];
};

const TOP = 4;
const top = (counts: Map<string, number>) =>
  [...counts]
    .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, TOP)
    .map(([label, count]) => ({ label, count }));

export const summarize = ({ totals, cameras, places }: SummaryRows): LibrarySummary => {
  const byCamera = new Map<string, number>();
  const fullName = new Map<string, string>();
  for (const row of cameras) {
    const key = cameraLabel(row);
    if (!key) {
      continue;
    }
    byCamera.set(key, (byCamera.get(key) ?? 0) + row.count);
    fullName.set(key, cameraLabel(row, { short: false }) ?? key);
  }
  const photos = totals.count - totals.videos - totals.live;
  return {
    count: totals.count,
    bytes: Number(totals.bytes ?? 0),
    from: totals.first,
    to: totals.last,
    cameras: top(byCamera).map(({ label: key, count }) => ({ label: fullName.get(key) ?? key, key, count })),
    places: top(new Map(places.map(({ place, count }) => [place, count]))),
    types: (
      [
        { type: 'photo', count: photos },
        { type: 'live', count: totals.live },
        { type: 'video', count: totals.videos },
      ] as const
    ).filter(({ count }) => count > 0),
  };
};
