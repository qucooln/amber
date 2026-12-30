// n5: the right-click menu, one at a time: where, and its rows ('-' a line)
export type ContextItem = '-' | { label: string; icon: string; onclick: () => void; danger?: boolean; hint?: string };

export const contextMenu = $state<{ open: boolean; x: number; y: number; items: ContextItem[] }>({
  open: false,
  x: 0,
  y: 0,
  items: [],
});

export const openContextMenu = (x: number, y: number, items: ContextItem[]) => {
  contextMenu.x = x;
  contextMenu.y = y;
  contextMenu.items = items;
  contextMenu.open = items.length > 0;
};

export const closeContextMenu = () => {
  contextMenu.open = false;
};
