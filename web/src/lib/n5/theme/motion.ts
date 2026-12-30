// n5 (Amber, motion scheme B): the durations and curves of every motion, in one place
export const EASE = {
  // iOS's own: pushes, sheets, the viewer opening and closing, a swipe finishing
  ios: 'cubic-bezier(0.32, 0.72, 0, 1)',
  // a strong ease out: presses, menus, small things
  out: 'cubic-bezier(0.23, 1, 0.32, 1)',
};

export const isPhone = () => matchMedia('(max-width: 767.98px)').matches;
// the system's «reduce motion»: everything becomes a short fade, or nothing
export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export const DURATION = {
  viewerOpen: () => (isPhone() ? 380 : 300),
  viewerClose: 300,
  // what has no place to fly to (or from): a short fade
  fade: 180,
  // a swipe let go: finishing it, or springing back
  swipeFinish: 300,
  springBack: 250,
  // what lay under a page, once the page it stood for is ready
  handOver: 150,
  // a phone: a page under a tab coming in from the right (going back: swipeFinish)
  push: 350,
  // a computer: a page under a tab fading in
  pageFade: 180,
};

export const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

// a photo going on to its place once the finger lets go, as iPhone Photos pages: iOS's scroll physics, a spring
// started at the finger's speed (Apple, WWDC18 «Designing Fluid Interfaces»: let go, a spring from the gesture's
// velocity, no overshoot), with the constants Flutter tuned to look like iOS (ScrollPhysics' spring: mass 0.5,
// stiffness 100, damping ratio 1.1). It glides: no faster than the finger after an ordinary swipe, most of the way in
// about a third of a second, then settling. `distance` px to go, `speed` px/ms toward it (0: the finger had
// stopped); the way sampled about every 16 ms, as `{ t: ms, p: 0…1 }`
export const pageSettle = (distance: number, speed: number) => {
  const mass = 0.5;
  const stiffness = 100;
  const damping = 1.1 * 2 * Math.sqrt(stiffness * mass);
  const path = [{ t: 0, p: 0 }];
  if (distance < 1) {
    path.push({ t: 16, p: 1 });
    return { duration: 16, path };
  }
  // in the way left (1 = all of it): from 1 down to 0, at the finger's speed toward it
  let left = 1;
  let velocity = -(Math.max(-20, Math.min(20, speed)) * 1000) / distance;
  const step = 1 / 1000;
  let time = 0;
  let next = 16;
  while (time < 1.5 && (Math.abs(left) * distance >= 0.5 || Math.abs(velocity) * distance >= 20)) {
    velocity += ((-stiffness * left - damping * velocity) / mass) * step;
    left += velocity * step;
    time += step;
    if (time * 1000 < next) {
      continue;
    }
    // (never past the photo)
    path.push({ t: next, p: Math.min(1, 1 - left) });
    next += 16;
  }
  const duration = Math.max(16, Math.ceil(time * 1000));
  path.push({ t: duration, p: 1 });
  return { duration, path };
};

// the speed a finger lets go at, as iOS reckons it (scroll views' velocity at the end of a drag, as Flutter mimics it,
// IOSScrollViewFlingVelocityTracker): the last three steps of the finger weighed 0.6, 0.35 and 0.05, the earliest most,
// so a jump as it lifts (often in the last step) hardly counts; none if it had stopped 40 ms before lifting. Taken
// from the last step alone, a photo let go was thrown off faster than the finger had moved it. The finger's moves only
// (where it came down is no step of its way: the first move may come long after, past the slop). In px/ms.
// `frames`: how many frames the page drew since the latest move. A finger held still for 40 ms leaves the page two
// frames and more; none, and the page was busy (a move handed in late, the lift right after it): that gap is the
// page's, not the finger's, and does not stop it (a flick taken for a finger held still sprang back)
export const fingerVelocity = () => {
  const samples: { t: number; x: number; y: number }[] = [];
  // the step `back` steps before the latest (0: the latest)
  const step = (back: number) => {
    const end = samples.at(-1 - back);
    const start = samples.at(-2 - back);
    if (!end || !start) {
      return { x: 0, y: 0 };
    }
    // (no step shorter than the iPhone's touch sampling, 120 Hz: two moves reported together would make a spike)
    const time = Math.max(8, end.t - start.t);
    return { x: (end.x - start.x) / time, y: (end.y - start.y) / time };
  };
  return {
    add: (t: number, x: number, y: number) => {
      samples.push({ t, x, y });
      if (samples.length > 4) {
        samples.shift();
      }
    },
    reset: () => {
      samples.length = 0;
    },
    at: (now: number, frames = Infinity) => {
      const latest = samples.at(-1);
      if (!latest || (now - latest.t > 40 && frames >= 2)) {
        return { x: 0, y: 0 };
      }
      const [earliest, middle, last] = [step(2), step(1), step(0)];
      return {
        x: earliest.x * 0.6 + middle.x * 0.35 + last.x * 0.05,
        y: earliest.y * 0.6 + middle.y * 0.35 + last.y * 0.05,
      };
    },
  };
};

// iOS shows :active states only to pages that listen to touches
export const enablePressedStates = () => {
  if (typeof document !== 'undefined') {
    document.addEventListener('touchstart', () => {}, { passive: true });
  }
};

// a cubic-bezier curve as an easing function (Svelte's transitions take functions, not CSS curves)
export const bezier = (x1: number, y1: number, x2: number, y2: number) => {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
  const slope = (a: number, b: number, t: number) =>
    3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t ** 2;
  return (x: number) => {
    if (x <= 0 || x >= 1) {
      return x;
    }
    let t = x;
    for (let index = 0; index < 8; index++) {
      const error = at(x1, x2, t) - x;
      const d = slope(x1, x2, t);
      if (Math.abs(error) < 1e-5 || d === 0) {
        break;
      }
      t -= error / d;
    }
    return at(y1, y2, Math.min(1, Math.max(0, t)));
  };
};
export const iosEasing = bezier(0.32, 0.72, 0, 1);
