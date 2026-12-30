// n5: how a change of level moves on the new photos page: the design's spring (SPRINGS.smooth: critically damped,
// response 0.45s — it starts from rest and settles without overshooting), run over a fixed time.
const OMEGA = (2 * Math.PI) / 0.45;
export const SPRING_MS = 620;
// a pinch let go: the rest of the way, quicker
export const RELEASE_MS = 480;

const raw = (seconds: number) => 1 - (1 + OMEGA * seconds) * Math.exp(-OMEGA * seconds);

// how far along the spring is at x (0..1) of its time
export const springAt = (x: number, ms = SPRING_MS) =>
  x <= 0 ? 0 : x >= 1 ? 1 : raw((x * ms) / 1000) / raw(ms / 1000);

// The spring for the compositor: two cubic béziers meeting at `at` of the time, where the spring is at springAt(at).
// Not one linear() through its samples: Safari runs no animation with a linear() easing off the main thread (WebKit's
// KeyframeEffect never accelerates "linear() with points" on Core Animation, and takes the element's other animations
// down with it), so on the iPhone every change of level stalled with the work it does meanwhile — the month most,
// where the timeline is laid out again under the move. Béziers Core Animation runs itself.
// Fitted to springAt offline, within the unit square (no step back, no overshoot): off by 0.16% of the way at most
// (motion.spec.ts). Only for the times the page uses; another time gets the nearest one's curve.
type Pieces = { at: number; easings: [string, string] };
const PIECES: Record<number, Pieces> = {
  [SPRING_MS]: {
    at: 0.3,
    easings: ['cubic-bezier(0.2268, 0.0131, 0.4747, 0.6313)', 'cubic-bezier(0.2102, 0.9057, 0.4338, 0.9758)'],
  },
  [RELEASE_MS]: {
    at: 0.3,
    easings: ['cubic-bezier(0.2426, 0.0008, 0.5649, 0.6149)', 'cubic-bezier(0.2245, 0.6903, 0.4133, 0.9369)'],
  },
};
export const springPieces = (ms = SPRING_MS): Pieces => {
  let nearest = SPRING_MS;
  for (const key of Object.keys(PIECES)) {
    if (Math.abs(Number(key) - ms) < Math.abs(nearest - ms)) {
      nearest = Number(key);
    }
  }
  return PIECES[nearest];
};

// Keyframes that run the spring between two ends, for a property that moves in step with how far along the spring
// is (a photo running straight from one end to the other): `at(k)` gives the keyframe at k (0..1). The start, the
// meeting point (exactly on the spring) and the end, the pieces' easings between them; the animation itself linear.
export const springFrames = (at: (k: number) => Keyframe, ms = SPRING_MS): Keyframe[] => {
  const { at: offset, easings } = springPieces(ms);
  return [
    { ...at(0), offset: 0, easing: easings[0] },
    { ...at(springAt(offset, ms)), offset, easing: easings[1] },
    { ...at(1), offset: 1 },
  ];
};
