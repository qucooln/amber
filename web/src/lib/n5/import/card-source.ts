import { SYSTEM } from './card-files.ts';

// n5: getting the files of a memory card into the page. The folder picker of the File System Access API asks to "view"
// the folder (Chrome, Edge; https only); a card or folder dragged onto the page works everywhere; else the plain
// folder input (whose browser prompt says "upload", though nothing leaves the computer until "Import").

export type DirectoryHandle = {
  kind: 'directory';
  name: string;
  values: () => AsyncIterable<DirectoryHandle | FileHandle>;
};
type FileHandle = { kind: 'file'; name: string; getFile: () => Promise<File> };
declare global {
  // the File System Access API (Chrome, Edge), not in every TypeScript lib yet
  function showDirectoryPicker(options?: { id?: string; mode?: 'read' }): Promise<DirectoryHandle>;
}

const skipped = (name: string) => name.startsWith('.') || SYSTEM.has(name);

export const canViewFolder = () => globalThis.isSecureContext && typeof showDirectoryPicker === 'function';

const walk = async (directory: DirectoryHandle, files: File[]) => {
  for await (const entry of directory.values()) {
    if (skipped(entry.name)) {
      continue;
    }
    if (entry.kind === 'directory') {
      await walk(entry, files);
    } else {
      files.push(await entry.getFile());
    }
  }
  return files;
};

// the files of a folder picked before (a card put back in)
export const filesOf = (directory: DirectoryHandle) => walk(directory, []);

// undefined when cancelled
export const viewFolder = async () => {
  try {
    const directory = await showDirectoryPicker({ id: 'n5-card', mode: 'read' });
    return { directory, files: await walk(directory, []) };
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      return;
    }
    throw error;
  }
};

const readEntries = async (entry: FileSystemEntry, files: File[]): Promise<File[]> => {
  if (skipped(entry.name)) {
    return files;
  }
  if (entry.isFile) {
    files.push(await new Promise<File>((resolve, reject) => (entry as FileSystemFileEntry).file(resolve, reject)));
    return files;
  }
  if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // a reader hands over at most 100 entries at a time
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
      if (batch.length === 0) {
        break;
      }
      for (const child of batch) {
        await readEntries(child, files);
      }
    }
  }
  return files;
};

// a card, folders or files dropped onto the page
export const droppedFiles = async (transfer: DataTransfer) => {
  const entries = [...transfer.items]
    .map((item) => item.webkitGetAsEntry())
    .filter((entry): entry is FileSystemEntry => entry !== null);
  if (entries.length === 0) {
    return [...transfer.files];
  }
  const files: File[] = [];
  for (const entry of entries) {
    await readEntries(entry, files);
  }
  return files;
};
