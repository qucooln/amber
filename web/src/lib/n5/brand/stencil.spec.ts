import html from '../../../app.html?raw';

// The Amber mark on the loading screen (app.html's #stencil): an amber disc, its aperture's blades and hole cut out of
// it, so the page shows through them in light mode as in dark (drawn in near black, they were black slits and a black
// hole on white, the slits' ends sticking out past the disc)
const drawn = async (background: string) => {
  const svg = /<div id="stencil">\s*(<svg[\s\S]*?<\/svg>)/
    .exec(html)![1]
    .replace('width="100%" height="100%"', 'width="600" height="600"');
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 600;
  const context = canvas.getContext('2d')!;
  context.fillStyle = background;
  context.fillRect(0, 0, 600, 600);
  context.drawImage(image, 0, 0);
  // at a point of the mark's own drawing (its view box starts at 212)
  return (x: number, y: number) => [
    ...context.getImageData(Math.round(x - 212), Math.round(y - 212), 1, 1).data.slice(0, 3),
  ];
};
const near = (a: readonly number[], b: readonly number[]) =>
  a.every((value, index) => Math.abs(value - b[index]) <= 12);

describe('the loading screen’s mark', () => {
  for (const [mode, background, rgb] of [
    ['light', '#ffffff', [255, 255, 255]],
    ['dark', '#070708', [7, 7, 8]],
  ] as const) {
    it(`shows the ${mode} page through its hole and its blades, and nothing of it past the disc`, async () => {
      const at = await drawn(background);
      // the hole, in the middle
      expect(near(at(512, 512), rgb)).toBe(true);
      // a blade's slit, halfway along it
      expect(near(at(709.75, 510.15), rgb)).toBe(true);
      // just past the disc's rim, where a slit ends
      expect(near(at(811, 567), rgb)).toBe(true);
      // the amber disc itself
      expect(near(at(512, 300), rgb)).toBe(false);
    });
  }
});
