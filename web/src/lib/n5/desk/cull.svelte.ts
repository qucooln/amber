// n5 (culling, «C»): going through a batch one photo at a time, keeping or rejecting
// each (the marks: server/src/n5/cull), giving it stars (the photo's own rating); CullView.svelte shows it
export type CullFlag = 'pick' | 'reject';

export const cull = $state<{ open: boolean; ids: string[] }>({ open: false, ids: [] });

export const startCull = (ids: string[]) => {
  if (ids.length > 0) {
    cull.ids = ids;
    cull.open = true;
  }
};

export const endCull = () => {
  cull.open = false;
};

// the photos on the screen, when nothing is chosen
export const shownAssetIds = () => {
  const ids: string[] = [];
  for (const element of document.querySelectorAll<HTMLElement>('#asset-grid [data-asset]')) {
    const rect = element.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < innerHeight && element.dataset.asset) {
      ids.push(element.dataset.asset);
    }
  }
  return ids;
};

export const loadCullFlags = async (ids: string[]): Promise<Record<string, CullFlag>> => {
  const response = await fetch(`/api/n5/me/cull?ids=${ids.join(',')}`);
  return response.ok ? ((await response.json()) as Record<string, CullFlag>) : {};
};

export const saveCullFlag = async (ids: string[], flag: CullFlag | null) => {
  const response = await fetch('/api/n5/me/cull', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, flag }),
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
};
