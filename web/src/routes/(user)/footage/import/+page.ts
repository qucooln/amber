import { redirect } from '@sveltejs/kit';
import type { PageLoad } from './$types';

// n5: memory cards are imported into the photo library now (/import)
export const load = (() => {
  redirect(307, '/import');
}) satisfies PageLoad;
