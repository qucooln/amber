import type { N5Message } from '../i18n.ts';
import type { LibraryMark } from './library-set.svelte.ts';

// n5 («ratings and marks»): what each mark is called (the lens bar, the photos page's capsules)
export const MARK_LABEL: Record<LibraryMark, N5Message> = {
  pick: 'n5_mark_pick',
  reject: 'n5_mark_reject',
  none: 'n5_mark_none',
  r5: 'n5_mark_r5',
  r4: 'n5_mark_r4',
  fav: 'n5_mark_fav',
};
