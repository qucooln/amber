import path from 'node:path';

// n5: footage folders are mounted under this root inside the container (writable, so uploads and reorganising work).
// Nothing under it may ever be deleted or moved away by Immich: the storage repository refuses to.
export const FOOTAGE_ROOT = path.resolve(process.env.IMMICH_FOOTAGE_ROOT || '/footage');

export const isInFootageRoot = (target: string) => {
  if (!path.isAbsolute(target)) {
    return false;
  }
  const resolved = path.resolve(target);
  return resolved === FOOTAGE_ROOT || resolved.startsWith(`${FOOTAGE_ROOT}${path.sep}`);
};
