import type { Album, Draft, Facets, Mode, Preview, Profile } from '#lib/n5/viewer-admin/policy.ts';

const path = '/api/n5/viewer/admin';

export class ViewerError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(suffix: string, signal?: AbortSignal, body?: object): Promise<T> {
  const response = await fetch(path + suffix, {
    signal,
    cache: 'no-store',
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => undefined);
    throw new ViewerError(response.status, error?.message);
  }
  return response.json();
}

export const viewerAdmin = {
  list: (signal: AbortSignal) => request<{ accounts: Profile[]; albums: Album[]; facets?: Facets }>('', signal),
  preview: (
    draft: Draft,
    query: { mode: Mode; limit: number; offset: number; approve: boolean; albumId?: string },
    signal: AbortSignal,
  ) => request<Preview>('/preview', signal, { ...draft, ...query }),
  save: (draft: Draft, opts: { approve: boolean; digest: string; password?: string }) =>
    request<Profile>('/save', undefined, { ...draft, ...opts }),
};
