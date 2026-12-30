// n5: plain data only. The test dispatcher imports this in both the browser (unit tests) and Node (the playwright
// "medium" tests), so nothing here may pull in Svelte modules or @immich/ui; the state reset is in test/unit/n5/reset.ts.

// n5: our endpoints are left out of the OpenAPI spec, so the upstream test dispatcher cannot match them. Page tests
// render the whole layout, whose sidebar asks for the footage spaces, the album order and the collections; answer with
// empty defaults.
const defaults = new Map<string, unknown>([
  ['GET /api/n5/spaces', []],
  ['GET /api/n5/album-order', { order: {} }],
  ['GET /api/n5/collections', []],
  ['GET /api/n5/projects', []],
  ['GET /api/n5/projects/exports', { running: false, items: [] }],
  ['GET /api/n5/library/color', { profiles: [] }],
  ['GET /api/n5/library/videos', []],
  ['GET /api/n5/library/people', {}],
  [
    'GET /api/n5/me/settings',
    { mode: 'dark', accent: [212, 150, 63], pinned: [{ type: 'favorites', id: 'favorites' }] },
  ],
  ['PUT /api/n5/me/settings', {}],
  ['POST /api/n5/library/filter', { cameras: [], months: [], assetIds: null }],
  // the photos page's search in place (a phone): no places nor people to read, nothing found
  ['GET /api/n5/library/vocab', { places: [], people: [] }],
  ['POST /api/n5/library/set', { key: '0'.repeat(32), count: 0, photos: 0, videos: 0, years: [], relax: [] }],
  ['GET /api/n5/timeline/buckets', []],
  // away from home: the viewer as upstream (lib/n5/original)
  ['GET /api/n5/me/network', { lan: false }],
  // the computer's status bar: no backup written down (lib/n5/desk/StatusBar.svelte)
  ['GET /api/n5/me/status', { backup: null }],
  // the computer's lens bar: nothing to look through (lib/n5/desk/LensBar.svelte)
  ['GET /api/n5/library/lenses', { from: 2017, total: { count: 0, spark: [] }, types: [], cameras: [], places: [] }],
  // its rule collections: none kept
  ['GET /api/n5/library/rules', { rules: [] }],
  // culling's marks: none
  ['GET /api/n5/me/cull', {}],
  // the computer's inspector: an empty span (lib/n5/desk/Inspector.svelte)
  ['GET /api/n5/library/summary', { count: 0, bytes: 0, from: null, to: null, cameras: [], places: [], types: [] }],
  // the new photos page's year and ring levels: asked for whenever the page is on, which a test before in the same
  // browser may have left it (the settings are cached in localStorage)
  ['GET /api/n5/lens/overview', { years: [], rings: [] }],
]);

// the thumbnails ask for device badges and the viewer for an asset's color profile; answer as the server does for a
// plain photo: no badge, nothing to restore
const assetColor = /^\/api\/n5\/assets\/([^/]+)\/color$/;
// and, on a phone, the info card for the rings and the copies: the NAS saying nothing of its backups
const assetInfo = /^\/api\/n5\/assets\/([^/]+)\/info$/;

export const n5DefaultResponse = (method: string, url: URL) => {
  const key = `${method} ${url.pathname}`;
  if (defaults.has(key)) {
    return { status: 200, json: defaults.get(key) };
  }
  if (key === 'POST /api/n5/assets/badges') {
    return { status: 200, json: {} };
  }
  const color = method === 'GET' ? assetColor.exec(url.pathname) : null;
  if (color) {
    const none = { profile: null, camera: null, restorable: false, restore: null, lut: null, effectiveLut: null };
    return { status: 200, json: { assetId: color[1], ...none, luts: [] } };
  }
  if (method === 'GET' && assetInfo.test(url.pathname)) {
    return {
      status: 200,
      json: { years: [], copies: { disk: null, sha1: null, check: null, backups: null, source: null } },
    };
  }
};
