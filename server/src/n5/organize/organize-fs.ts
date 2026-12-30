import { link, lstat, rename, stat, unlink } from 'node:fs/promises';

// n5: the disk side of organizing footage. Nothing here ever deletes data: a file gets a second name first (a hard
// link, which fails if the name is taken), and an old name is only dropped once it is proven to be the same file.
// (StorageRepository refuses to touch the footage root at all; organizing goes through these checked steps.)

export type NamePair = { from: string; to: string };

const errorWithCode = (code: string, message: string) => Object.assign(new Error(message), { code });

export const pathExists = async (target: string) => {
  try {
    await lstat(target);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
};

const isSameFile = async (a: string, b: string) => {
  const [first, second] = await Promise.all([stat(a), stat(b)]);
  return first.dev === second.dev && first.ino === second.ino;
};

// drop `name` only if `other` is a second name of the very same file
const dropSecondName = async (name: string, other: string) => {
  if (!(await isSameFile(name, other))) {
    throw errorWithCode('ENOTSAME', `${name} and ${other} are not the same file`);
  }
  await unlink(name);
};

// step 2 of a file move: every file (the clip and its companions) gets its new name; on any failure the new names
// made so far are dropped again, so nothing changes
export const linkAll = async (pairs: NamePair[]) => {
  const linked: NamePair[] = [];
  try {
    for (const pair of pairs) {
      await link(pair.from, pair.to);
      linked.push(pair);
    }
  } catch (error) {
    for (const pair of linked.toReversed()) {
      await dropSecondName(pair.to, pair.from);
    }
    throw error;
  }
};

// step 3 of a file move (with the database update): drop the old names
export const dropOldNames = async (pairs: NamePair[]) => {
  for (const pair of pairs) {
    await dropSecondName(pair.from, pair.to);
  }
};

// a folder moves (or is renamed) in one step; a folder that is already there is never replaced, even an empty one
// (rename(2) would silently replace an empty folder)
export const moveFolder = async (from: string, to: string) => {
  if (await pathExists(to)) {
    throw errorWithCode('EEXIST', `${to} already exists`);
  }
  await rename(from, to);
};

// for the startup check of unfinished moves
export const sameFile = isSameFile;
export const dropName = dropSecondName;
