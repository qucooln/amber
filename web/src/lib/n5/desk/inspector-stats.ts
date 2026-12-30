import { thumbHashToAverageRGBA } from 'thumbhash';

type Thumbnail = { id: string; thumbhash?: string | null };
type NamedPerson = { id: string; name: string | null; isHidden?: boolean };

// Keep the same hue order when changing albums. A swatch opens an example of that hue.
const hueGroup = (r: number, g: number, b: number) => {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (range < 0.05) {
    return 7;
  }
  const h = max === r ? (g - b) / range : max === g ? 2 + (b - r) / range : 4 + (r - g) / range;
  const degrees = (60 * h + 360) % 360;
  return [15, 45, 75, 160, 195, 255, 330, 360].findIndex((end) => degrees < end) % 7;
};

export const photoTones = (assets: readonly Thumbnail[]) => {
  const tones = new Map<number, { id: string; r: number; g: number; b: number; count: number }>();
  for (const { id, thumbhash } of assets) {
    if (!thumbhash) {
      continue;
    }
    try {
      const bytes = Uint8Array.from(atob(thumbhash), (char) => char.codePointAt(0)!);
      if (bytes.length < 5) {
        continue;
      }
      const { r, g, b, a } = thumbHashToAverageRGBA(bytes);
      if (a === 0) {
        continue;
      }
      const hue = hueGroup(r, g, b);
      const tone = tones.get(hue) ?? { id, r: 0, g: 0, b: 0, count: 0 };
      tone.r += r;
      tone.g += g;
      tone.b += b;
      tone.count++;
      tones.set(hue, tone);
    } catch {
      // One missing or damaged preview should not hide the other colors.
    }
  }
  return [...tones]
    .sort(([a], [b]) => a - b)
    .map(([, { id, count, r, g, b }]) => {
      const rgb = [r, g, b].map((channel) => Math.round((channel * 255) / count));
      return { id, count, color: 'rgb(' + rgb.join(',') + ')' };
    });
};

// Count appearances per photo, not detected faces. Never expose hidden/unnamed people.
export const peopleInPhotos = <T extends NamedPerson>(assets: readonly { people?: readonly T[] }[]) => {
  const rows = new Map<string, { person: T; count: number }>();
  for (const { people } of assets) {
    const seen = new Set<string>();
    for (const person of people ?? []) {
      if (person.isHidden || !person.name?.trim() || seen.has(person.id)) {
        continue;
      }
      seen.add(person.id);
      const row = rows.get(person.id) ?? { person, count: 0 };
      row.count++;
      rows.set(person.id, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.count - a.count);
};
