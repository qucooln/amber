import { persisted } from 'svelte-persisted-store';

// n5: how the albums page lists them, kept on this device: the order (the account's own, the latest changed first, by
// name) and, on a computer, cards or a table
export type AlbumSort = 'custom' | 'recent' | 'name';
export type AlbumView = 'grid' | 'list';
export const albumSort = persisted<AlbumSort>('n5-albums-sort', 'custom', {});
export const albumView = persisted<AlbumView>('n5-albums-view', 'grid', {});
