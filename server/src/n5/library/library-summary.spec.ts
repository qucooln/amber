import { summarize } from 'src/n5/library/library-summary.js';

describe('summarize', () => {
  it('sums up a span: how many, how big, from when to when; the cameras, places and kinds most of it is', () => {
    const summary = summarize({
      totals: {
        count: 21,
        bytes: '322122547',
        first: '2020-01-04T10:00:00.000Z',
        last: '2020-12-30T08:00:00.000Z',
        videos: 2,
        live: 3,
      },
      cameras: [
        { type: 'IMAGE', make: 'FUJIFILM', model: 'X100V', camera: null, djiName: false, count: 9 },
        { type: 'IMAGE', make: 'Apple', model: 'iPhone 15 Pro Max', camera: null, djiName: false, count: 3 },
        { type: 'VIDEO', make: 'Apple', model: 'iPhone 15 Pro Max', camera: null, djiName: false, count: 2 },
        { type: 'IMAGE', make: null, model: null, camera: null, djiName: false, count: 7 },
      ],
      places: [
        { place: '合肥市', count: 9 },
        { place: '北岸', count: 5 },
      ],
    });
    expect(summary).toEqual({
      count: 21,
      bytes: 322_122_547,
      from: '2020-01-04T10:00:00.000Z',
      to: '2020-12-30T08:00:00.000Z',
      cameras: [
        { label: 'X100V', key: 'X100V', count: 9 },
        { label: 'iPhone 15 Pro Max', key: 'iPhone 15PM', count: 5 },
      ],
      places: [
        { label: '合肥市', count: 9 },
        { label: '北岸', count: 5 },
      ],
      types: [
        { type: 'photo', count: 16 },
        { type: 'live', count: 3 },
        { type: 'video', count: 2 },
      ],
    });
  });

  it('is empty for an empty span', () => {
    expect(
      summarize({
        totals: { count: 0, bytes: null, first: null, last: null, videos: 0, live: 0 },
        cameras: [],
        places: [],
      }),
    ).toEqual({ count: 0, bytes: 0, from: null, to: null, cameras: [], places: [], types: [] });
  });
});
