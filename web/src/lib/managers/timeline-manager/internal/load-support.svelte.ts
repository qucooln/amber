import { authManager } from '#lib/managers/auth-manager.svelte.ts';
import { fetchInSet } from '#lib/n5/library/library-set.svelte.ts';
import { queryClient } from '#lib/queries/client.ts';
import { getTimeBucketQuery } from '#lib/queries/timeline.query.ts';
import { toISOYearMonthUTC } from '#lib/utils/timeline-util.ts';
import type { TimeBucketAssetResponseDto } from '@immich/sdk';
import { TimelineManager } from '../timeline-manager.svelte';
import type { TimelineMonth } from '../timeline-month.svelte';
import type { TimelineManagerOptions } from '../types';

export async function loadFromTimeBuckets(
  timelineManager: TimelineManager,
  timelineMonth: TimelineMonth,
  options: TimelineManagerOptions,
  signal: AbortSignal,
  hidden: ReadonlySet<string>,
): Promise<void> {
  // An upload can populate a day before its full month is fetched.
  if (timelineMonth.isLoaded) {
    return;
  }

  const timeBucket = toISOYearMonthUTC(timelineMonth.yearMonth);
  const params = { ...authManager.params, ...options, timeBucket };
  // n5: a filtered or searched photos page: only its photos (lib/n5/library/library-set.svelte.ts)
  const bucketResponse = options.n5Set
    ? await fetchInSet<TimeBucketAssetResponseDto>('/api/n5/timeline/bucket', params, options.n5Set, { signal })
    : await queryTimeBucket(params, signal);

  if (!bucketResponse || signal.aborted) {
    return;
  }

  if (options.timelineAlbumId) {
    const albumAssets = await queryTimeBucket(
      { ...authManager.params, albumId: options.timelineAlbumId, timeBucket },
      signal,
    );
    if (!albumAssets || signal.aborted) {
      return;
    }
    for (const id of albumAssets.id) {
      if (!hidden.has(id)) {
        timelineManager.albumAssets.add(id);
      }
    }
  }

  const unprocessedAssets = timelineMonth.addAssets(bucketResponse, true, hidden);
  if (unprocessedAssets.length > 0) {
    console.error(
      `Warning: getTimeBucket API returning assets not in requested month: ${timelineMonth.yearMonth.month}, ${JSON.stringify(
        unprocessedAssets.map((unprocessed) => ({
          id: unprocessed.id,
          localDateTime: unprocessed.localDateTime,
        })),
      )}`,
    );
  }
}

async function queryTimeBucket(params: Parameters<typeof getTimeBucketQuery>[0], signal: AbortSignal) {
  const query = getTimeBucketQuery(params);
  const cancel = () => void queryClient.cancelQueries({ queryKey: query.queryKey, exact: true });
  signal.addEventListener('abort', cancel);
  try {
    return await queryClient.query(query);
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
