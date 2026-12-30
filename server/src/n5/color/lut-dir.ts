import path from 'node:path';
import { ColorProfile, isColorProfile } from 'src/n5/color/color-profile.js';
import { StorageRepository } from 'src/repositories/storage.repository.js';

// n5: LUT files are not part of the code (they belong to the camera makers). One sub folder per color profile,
// e.g. <LUT_DIR>/dji-dlog/*.cube, so a profile can only use the LUTs put there for it.
export const LUT_DIR = path.resolve(process.env.IMMICH_N5_LUT_DIR || '/data/n5/luts');

export const isSafeLutName = (name: string) =>
  name.endsWith('.cube') && !name.startsWith('.') && !/[/\\]/.test(name) && path.basename(name) === name;

export const lutPath = (profile: ColorProfile, name: string) =>
  isColorProfile(profile) && isSafeLutName(name) ? path.join(LUT_DIR, profile, name) : null;

export const listLutNames = async (storage: StorageRepository, profile: ColorProfile) => {
  const names = await storage.readdir(path.join(LUT_DIR, profile)).catch(() => []);
  return names.filter((name) => isSafeLutName(name)).toSorted();
};
