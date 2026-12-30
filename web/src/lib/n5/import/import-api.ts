// n5: which files on a card were imported before, and remembering the ones that were (server/src/n5/import)
const BATCH = 5000;

const cardFile = (file: File) => ({ name: file.name, size: file.size, modifiedAt: file.lastModified });

const post = async (url: string, body: unknown) => {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  return response;
};

// kind: what it is (a live photo counts as imported only when it is in your photo library)
export const checkImported = async (items: { file: File; kind: 'video' | 'photo' | 'live' }[]) => {
  const imported: boolean[] = [];
  for (let start = 0; start < items.length; start += BATCH) {
    const batch = items.slice(start, start + BATCH).map(({ file, kind }) => ({ ...cardFile(file), kind }));
    const response = await post('/api/n5/import/check', { files: batch });
    const result = (await response.json()) as { imported: boolean[] };
    imported.push(...result.imported);
  }
  return imported;
};

// best effort: a file that is on the NAS is also found by its name and size next time
export const recordImported = async (files: File[]) => {
  await post('/api/n5/import/records', { files: files.map((file) => cardFile(file)) }).catch(() => {});
};
