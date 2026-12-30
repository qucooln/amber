import { persisted } from 'svelte-persisted-store';

export const inspectorOpen = persisted('n5-inspector-open', true, {});
