<script lang="ts">
  import { assetViewerManager } from '#lib/managers/asset-viewer-manager.svelte.ts';
  import { onMount } from 'svelte';
  import { afterNavigate, beforeNavigate, preloadData } from '$app/navigation';
  import { DURATION, EASE, isPhone, reducedMotion } from '../theme/motion.ts';
  import { edgeSwipeBack, findTarget } from './edge-swipe.ts';
  import { shownElement } from './kept-tabs.svelte.ts';
  import { navEntry } from './nav-model.ts';
  import { forget, keepPage, keptPage, keptPageUnder, keyOf, picturesReady, restoreScrolls } from './page-snapshots.ts';
  import { sheetDrag } from './sheet-drag.ts';

  // n5 (motion B): pages under a tab, as on iOS. On a phone a page under a tab comes in from the right over the page
  // it came from, «‹» sends it out to the right over that page again, and in the iPhone home screen app the left edge
  // swipe does the same with the finger (in a Safari tab the edge is Safari's own back, through the browser history);
  // the page under is a copy kept when the child page opened (page-snapshots.ts). On a computer such a page fades in.
  const standalone = typeof navigator !== 'undefined' && (navigator as { standalone?: boolean }).standalone === true;
  const moving = () => !reducedMotion();
  let gesture: ReturnType<typeof edgeSwipeBack> | undefined;

  // the page on the screen (kept tabs' hidden pages are in the document too: kept-tabs.svelte.ts)
  const pageOf = () => shownElement('[data-n5-page]');

  // the copies under the pages, one per page gone back to, made ready once and kept while that way back is around
  // (a plain record, not reactive state: nothing on the page shows it)
  const unders: Record<string, ReturnType<typeof keptPageUnder>> = {};
  const underOf = (key: string) => {
    const snapshot = keptPage(key);
    if (!snapshot) {
      return null;
    }
    unders[key] ??= keptPageUnder(snapshot);
    return unders[key];
  };
  const dropUnder = (key: string) => {
    unders[key]?.discard();
    delete unders[key];
  };
  // only the copy for the way back from the page shown stays ready
  const keepOnly = (key: string | undefined) => {
    for (const other of Object.keys(unders)) {
      if (other === key) {
        continue;
      }
      dropUnder(other);
    }
  };

  const backKey = () => {
    const back = shownElement('[data-n5-back]');
    return back instanceof HTMLAnchorElement ? keyOf(new URL(back.href)) : undefined;
  };

  // a page opening one of its child pages (on a phone): a copy of it, with where it is scrolled
  let pushedFrom: string | undefined;
  let desktopPage = false;
  beforeNavigate(({ from, to, type }) => {
    pushedFrom = undefined;
    desktopPage = false;
    if (!from || !to || type === 'leave' || type === 'popstate' || from.params?.assetId || to.params?.assetId) {
      return;
    }
    // the way back (the swipe or «‹») is no new page, even to a page under a tab (a folder's parent folder)
    if (backTo === keyOf(to.url) || gesture?.leavingNow()) {
      return;
    }
    const level = navEntry(to.url.pathname, to.url.search)?.level;
    const page = pageOf();
    if (!page || (level !== 'child' && level !== 'task')) {
      return;
    }
    if (standalone || isPhone()) {
      pushedFrom = keyOf(from.url);
      // a new copy: the one made ready from an earlier copy of this page goes
      dropUnder(pushedFrom);
      keepPage(pushedFrom, page);
    } else {
      desktopPage = true;
    }
  });

  // «‹» (and the swipe, which taps it): where the way back goes; on a phone the tap waits for the page to go out
  let backTo: string | undefined;
  let letThrough = false;
  const onBackClick = (event: MouseEvent) => {
    const back = (event.target as Element | null)?.closest('[data-n5-back]');
    if (!(back instanceof HTMLAnchorElement)) {
      return;
    }
    const key = keyOf(new URL(back.href));
    if (letThrough || gesture?.leavingNow()) {
      letThrough = false;
      backTo = key;
      return;
    }
    const target = findTarget();
    if (gesture && moving() && (standalone || isPhone()) && target?.control === back && keptPage(key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      gesture.goBack(target, () => {
        letThrough = true;
        back.click();
      });
      return;
    }
    backTo = key;
  };

  const arrived = async (url: URL, pushed: string | undefined, desktop: boolean) => {
    const key = keyOf(url);
    const page = pageOf();
    if (pushed && page && moving()) {
      void gesture?.slideIn(page, underOf(pushed));
    } else if (desktop && page && moving()) {
      page.animate(
        [
          { opacity: 0, transform: 'translateY(6px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: DURATION.pageFade, easing: EASE.out },
      );
    }
    // back: the page where it was scrolled and its pictures in sight decoded, then what lay under the page that left
    // fades
    const snapshot = backTo === key ? keptPage(key) : undefined;
    backTo = undefined;
    if (snapshot && page) {
      await restoreScrolls(page, snapshot);
      await picturesReady(page);
    }
    gesture?.settle();
    if (snapshot) {
      // (it faded out with the settle)
      delete unders[key];
      forget(key);
    }
    keepOnly(backKey());
    // ready for a swipe back from here (on a phone with copies: a page reached without its slide in too)
    const back = backKey();
    if (back && (standalone || isPhone())) {
      underOf(back)?.prepare();
    }
  };
  afterNavigate(({ to, type }) => {
    const pushed = pushedFrom;
    const desktop = desktopPage;
    pushedFrom = undefined;
    desktopPage = false;
    if (to && type !== 'enter') {
      void arrived(to.url, pushed, desktop);
    } else {
      gesture?.settle();
    }
    // a page to go back from or not (once shown)
    refreshSoon();
  });
  // (also once the viewer opens or closes, which is no navigation, and after a tap, which may change the page)
  // (a viewer set to close goes a few frames later, flying back: looked for again meanwhile)
  const refreshSoon = (tries = 30) =>
    requestAnimationFrame(() => {
      gesture?.refresh();
      if (!assetViewerManager.isViewing && document.querySelector('#immich-asset-viewer') && tries > 0) {
        refreshSoon(tries - 1);
      }
    });
  $effect(() => {
    void assetViewerManager.isViewing;
    refreshSoon();
  });

  onMount(() => {
    addEventListener('click', onBackClick, { capture: true });
    const onClick = () => refreshSoon();
    addEventListener('click', onClick, { passive: true });
    // dialogs on a phone are sheets: dragged down, they close
    const stopSheetDrag = sheetDrag();
    gesture = edgeSwipeBack({
      listen: standalone,
      // the parent page's data on its way while the page goes out (not while the finger moves: that work would make
      // the swipe stutter)
      onCommit: ({ control }) => {
        if (control instanceof HTMLAnchorElement) {
          void preloadData(control.href).catch(() => {});
        }
      },
      underFor: ({ control }) => (control instanceof HTMLAnchorElement ? underOf(keyOf(new URL(control.href))) : null),
    });
    return () => {
      removeEventListener('click', onBackClick, { capture: true });
      removeEventListener('click', onClick);
      stopSheetDrag();
      gesture?.destroy();
    };
  });
</script>
