import { parseCube, type Cube } from './cube.ts';

// n5: the color restore endpoints (server/src/n5/color)
export type AssetColor = {
  assetId: string;
  profile: string | null;
  camera: string | null;
  restorable: boolean;
  restore: boolean | null;
  lut: string | null;
  effectiveLut: string | null;
  luts: string[];
};

export const getAssetColor = async (assetId: string, signal?: AbortSignal): Promise<AssetColor | null> => {
  try {
    const url = `/api/n5/assets/${assetId}/color`;
    const response = await (signal ? fetch(url, { signal }) : fetch(url));
    return response.ok ? ((await response.json()) as AssetColor) : null;
  } catch {
    return null;
  }
};

const put = async (url: string, body: unknown) => {
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response.json() as Promise<unknown>;
};

// restore / lut null = follow the owner's setting again (the space, or yours for your photo library)
export const setAssetsColor = (body: { assetIds: string[]; restore: boolean | null; lut: string | null }) =>
  put('/api/n5/assets/color', body) as Promise<{ updated: number }>;

const luts = new Map<string, Promise<Cube>>();

export const loadLut = (profile: string, name: string) => {
  const key = `${profile}/${name}`;
  let loading = luts.get(key);
  if (!loading) {
    loading = fetch(`/api/n5/luts/${profile}/${encodeURIComponent(name)}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.text();
      })
      .then((text) => parseCube(text));
    loading.catch(() => luts.delete(key));
    luts.set(key, loading);
  }
  return loading;
};

export const PROFILE_NAMES: Record<string, string> = {
  'dji-dlog': 'D-Log',
  'dji-dlogm': 'D-Log M',
  'dji-dlog2': 'D-Log2',
  'apple-log': 'Apple Log',
  hlg: 'HLG',
  rec709: 'Rec.709',
};

export type ProfileSetting = {
  profile: string;
  restorable: boolean;
  count: number;
  cameras: string[];
  enabled: boolean;
  lut: string | null;
  luts: string[];
};

export const getSpaceColor = async (spaceId: string) => {
  const response = await fetch(`/api/n5/spaces/${spaceId}/color`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as { spaceId: string; profiles: ProfileSetting[] };
};

export const setSpaceColor = (spaceId: string, body: { profile: string; enabled: boolean; lut: string | null }) =>
  put(`/api/n5/spaces/${spaceId}/color`, body) as Promise<{ regenerated: number }>;

// the videos of your own photo library
export const getLibraryColor = async () => {
  const response = await fetch('/api/n5/library/color');
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return (await response.json()) as { profiles: ProfileSetting[] };
};

export const setLibraryColor = (body: { profile: string; enabled: boolean; lut: string | null }) =>
  put('/api/n5/library/color', body) as Promise<{ regenerated: number }>;
