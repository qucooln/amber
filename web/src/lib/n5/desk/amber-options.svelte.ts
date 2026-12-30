// Device-specific presentation. Library data and server preferences stay on the server.
const key = 'n5-amber-desktop';
const defaults = {
  ruler: true,
  hover: true,
  paper: false,
  reduced: false,
  motion: true,
  labels: true,
  speed: 1,
  size: 1,
  calendar: false,
};
type Options = typeof defaults;
const read = (): Options => {
  const result = { ...defaults };
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<Options>;
    for (const k of Object.keys(defaults) as (keyof Options)[]) {
      const value = saved[k];
      if (k === 'speed' || k === 'size') {
        if (typeof value === 'number' && (k === 'speed' ? [0.5, 1, 2] : [0.8, 1, 1.25]).includes(value))
          result[k] = value;
      } else if (typeof value === 'boolean') result[k] = value;
    }
  } catch {
    /* Storage may be unavailable in a private window. */
  }
  return result;
};
export const amberOptions = $state(read());
export const setAmberOption = <K extends keyof Options>(property: K, value: Options[K]) => {
  amberOptions[property] = value;
  try {
    localStorage.setItem(key, JSON.stringify(amberOptions));
  } catch {
    /* Keep the in-memory preference. */
  }
};
export const reduceDeskMotion = () => amberOptions.reduced || matchMedia('(prefers-reduced-motion: reduce)').matches;
