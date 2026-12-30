import { MediaQuery } from 'svelte/reactivity';

// n5: whether the viewer shows originals (photos at full size, videos as they were shot): on a computer at home, where
// the network is fast. The server says whether this browser is at home (GET /api/n5/me/network); asked when the app
// starts and again when the window comes back after a while (a laptop that has left). A phone keeps the previews.
const computer = new MediaQuery('(min-width: 768px) and (pointer: fine)');

const URL = '/api/n5/me/network';
const MAX_AGE = 5 * 60_000;

let lan = $state(false);
let checkedAt = 0;
let pending: Promise<void> | undefined;

const check = () => {
  if (pending || Date.now() - checkedAt < MAX_AGE) {
    return pending;
  }
  pending = (async () => {
    try {
      const response = await fetch(URL);
      if (response.ok) {
        lan = ((await response.json()) as { lan?: boolean }).lan === true;
        checkedAt = Date.now();
      }
    } catch {
      // offline: previews, as away
      lan = false;
    } finally {
      pending = undefined;
    }
  })();
  return pending;
};

export const originals = {
  get on() {
    return lan && computer.current;
  },
  // from the app's start: asked now, and when the window is back
  watch() {
    void check();
    const again = () => {
      if (document.visibilityState === 'visible') {
        void check();
      }
    };
    document.addEventListener('visibilitychange', again);
    addEventListener('online', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      removeEventListener('online', again);
    };
  },
};
