import { eventManager } from '#lib/managers/event-manager.svelte.ts';

export type FootageSpace = {
  id: string;
  name: string;
  // the internal user that owns the footage; its timeline is the space's footage
  ownerUserId: string;
  folders: { id: string; path: string; label: string }[];
};

// n5: the footage spaces you belong to, loaded once per login
export const footageSpaces = $state<{ spaces?: FootageSpace[] }>({});

let loading: Promise<FootageSpace[]> | undefined;

export const loadFootageSpaces = () => {
  if (footageSpaces.spaces) {
    return Promise.resolve(footageSpaces.spaces);
  }
  loading ??= fetch('/api/n5/spaces')
    .then((response) => (response.ok ? (response.json() as Promise<FootageSpace[]>) : []))
    .catch(() => [])
    .then((spaces) => {
      footageSpaces.spaces = spaces;
      loading = undefined;
      return spaces;
    });
  return loading;
};

eventManager.on({
  AuthLogout: () => {
    footageSpaces.spaces = undefined;
  },
});
