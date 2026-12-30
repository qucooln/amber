import { thumbHashToAverageRGBA, thumbHashToDataURL } from 'thumbhash';

// n5: a photo's average colour, read off its thumbhash (the new photos page shows it where a photo is not drawn yet)
// (kept: the rings ask for a thousand of them at every roll)
const averages = new Map<string, string>();
export const averageColor = (thumbhash: string | null | undefined) => {
  if (!thumbhash) {
    return;
  }
  let color = averages.get(thumbhash);
  if (!color) {
    const { r, g, b } = thumbHashToAverageRGBA(Uint8Array.from(atob(thumbhash), (char) => char.codePointAt(0)!));
    color = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
    if (averages.size > 8000) {
      averages.clear();
    }
    averages.set(thumbhash, color);
  }
  return color;
};

// a photo's thumbhash as a picture (what its thumbnail shows until it is loaded), kept for the next time
const drawn = new Map<string, string>();
export const placeholder = (thumbhash: string | null | undefined) => {
  if (!thumbhash) {
    return;
  }
  let url = drawn.get(thumbhash);
  if (!url) {
    url = thumbHashToDataURL(Uint8Array.from(atob(thumbhash), (char) => char.codePointAt(0)!));
    if (drawn.size > 800) {
      drawn.clear();
    }
    drawn.set(thumbhash, url);
  }
  return url;
};
