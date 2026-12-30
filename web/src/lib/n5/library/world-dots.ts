// n5: a dotted world for the collections' map card. The land is
// a rough outline (which continent it is, not a survey); the places are bubbles sized by how many photos are there
const LAND: [number, number][][] = [
  [
    [-168, 65],
    [-160, 70],
    [-140, 70],
    [-125, 70],
    [-95, 72],
    [-80, 73],
    [-65, 62],
    [-55, 52],
    [-66, 45],
    [-70, 42],
    [-76, 38],
    [-81, 31],
    [-80, 25],
    [-84, 30],
    [-90, 29],
    [-97, 26],
    [-97, 21],
    [-90, 21],
    [-87, 16],
    [-83, 10],
    [-79, 9],
    [-82, 8],
    [-86, 12],
    [-92, 15],
    [-105, 20],
    [-110, 24],
    [-112, 30],
    [-117, 32],
    [-121, 35],
    [-124, 40],
    [-124, 46],
    [-127, 50],
    [-135, 57],
    [-145, 60],
    [-155, 58],
    [-165, 60],
  ],
  [
    [-55, 60],
    [-43, 60],
    [-35, 66],
    [-20, 70],
    [-18, 78],
    [-30, 83],
    [-55, 82],
    [-70, 78],
    [-60, 70],
  ],
  [
    [-80, 10],
    [-72, 12],
    [-62, 10],
    [-52, 5],
    [-35, -5],
    [-38, -13],
    [-40, -22],
    [-48, -28],
    [-58, -38],
    [-65, -42],
    [-68, -50],
    [-72, -54],
    [-75, -48],
    [-73, -38],
    [-71, -30],
    [-70, -18],
    [-76, -14],
    [-81, -5],
    [-80, 0],
    [-78, 7],
  ],
  [
    [-10, 36],
    [-9, 43],
    [-2, 44],
    [-4, 48],
    [2, 51],
    [5, 53],
    [8, 54],
    [8, 57],
    [10, 59],
    [5, 59],
    [5, 62],
    [12, 66],
    [16, 69],
    [20, 70.5],
    [25, 71],
    [30, 70],
    [40, 67],
    [45, 68],
    [60, 69],
    [60, 55],
    [50, 47],
    [40, 47],
    [36, 45],
    [28, 41],
    [26, 38],
    [22, 37],
    [20, 40],
    [18, 40],
    [13, 45],
    [12, 44],
    [16, 41],
    [15, 38],
    [10, 44],
    [7, 44],
    [3, 43],
    [0, 40],
    [-2, 37],
    [-6, 36],
  ],
  [
    [40, 47],
    [50, 47],
    [60, 55],
    [60, 69],
    [70, 73],
    [80, 73],
    [100, 78],
    [112, 76],
    [130, 72],
    [150, 72],
    [170, 70],
    [180, 68],
    [180, 64],
    [170, 60],
    [162, 58],
    [156, 51],
    [150, 59],
    [142, 59],
    [138, 54],
    [141, 48],
    [135, 43],
    [130, 42],
    [129, 35],
    [126, 35],
    [125, 39],
    [121, 40],
    [118, 38],
    [121, 32],
    [120, 25],
    [114, 22],
    [108, 21],
    [106, 18],
    [109, 12],
    [106, 9],
    [101, 13],
    [100, 7],
    [104, 1],
    [100, 3],
    [98, 8],
    [98, 16],
    [94, 17],
    [92, 22],
    [87, 22],
    [80, 15],
    [77, 8],
    [73, 17],
    [72, 21],
    [67, 24],
    [62, 25],
    [57, 26],
    [56, 24],
    [59, 22],
    [52, 16],
    [45, 13],
    [43, 13],
    [39, 20],
    [35, 28],
    [34, 31],
    [36, 36],
    [30, 37],
    [27, 40],
    [36, 42],
    [40, 41],
    [42, 43],
  ],
  [
    [-17, 21],
    [-16, 28],
    [-10, 30],
    [-6, 36],
    [10, 37],
    [11, 33],
    [20, 31],
    [25, 32],
    [32, 31],
    [34, 28],
    [38, 18],
    [43, 12],
    [51, 12],
    [48, 5],
    [40, -3],
    [40, -15],
    [35, -24],
    [33, -30],
    [28, -33],
    [20, -35],
    [18, -30],
    [12, -17],
    [13, -8],
    [9, -1],
    [9, 4],
    [5, 6],
    [-5, 5],
    [-10, 6],
    [-15, 11],
    [-17, 15],
  ],
  [
    [114, -22],
    [122, -18],
    [130, -12],
    [137, -12],
    [142, -11],
    [146, -19],
    [153, -26],
    [150, -37],
    [141, -38],
    [135, -35],
    [129, -32],
    [115, -34],
    [113, -26],
  ],
  [
    [-5, 50],
    [1, 51],
    [2, 53],
    [-1, 55],
    [-2, 58],
    [-5, 58],
    [-6, 56],
    [-5, 54],
    [-3, 53],
  ],
  [
    [-10, 52],
    [-6, 52],
    [-6, 55],
    [-8, 55],
    [-10, 54],
  ],
  [
    [-24, 64],
    [-22, 66],
    [-15, 66.5],
    [-13, 65],
    [-15, 64],
    [-20, 63.4],
  ],
  [
    [130, 31],
    [132, 34],
    [135, 34],
    [140, 36],
    [141, 40],
    [141, 42],
    [145, 44],
    [142, 45],
    [140, 42],
    [139, 38],
    [136, 36],
    [132, 35],
    [130, 33],
  ],
  [
    [44, -25],
    [47, -25],
    [50, -15],
    [49, -12],
    [44, -17],
  ],
  [
    [95, 5],
    [98, 4],
    [106, -6],
    [102, -4],
  ],
  [
    [109, 1],
    [115, 5],
    [119, 5],
    [118, 0],
    [116, -4],
    [110, -3],
  ],
  [
    [131, -1],
    [141, -3],
    [150, -10],
    [141, -9],
    [136, -5],
  ],
  [
    [120, 18],
    [122, 18],
    [125, 7],
    [122, 8],
    [120, 14],
  ],
  [
    [120, 22],
    [121.8, 25],
    [122, 23],
    [120.8, 22],
  ],
  [
    [172, -34],
    [178, -38],
    [174, -41],
    [171, -44],
    [167, -46],
    [172, -41],
  ],
];

const bbox = LAND.map((p) => [
  Math.min(...p.map((q) => q[0])),
  Math.min(...p.map((q) => q[1])),
  Math.max(...p.map((q) => q[0])),
  Math.max(...p.map((q) => q[1])),
]);

const onLand = (x: number, y: number) => {
  for (const [k, p] of LAND.entries()) {
    const b = bbox[k];
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) {
      continue;
    }
    let inside = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i];
      const [xj, yj] = p[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
        inside = !inside;
      }
    }
    if (inside) {
      return true;
    }
  }
  return false;
};

const GRIDS = new Map<number, number[]>();
const grid = (step: number) => {
  let points = GRIDS.get(step);
  if (!points) {
    points = [];
    for (let y = -58; y <= 82; y += step) {
      for (let x = -180; x < 180; x += step) {
        if (onLand(x, y)) {
          points.push(x, y);
        }
      }
    }
    GRIDS.set(step, points);
  }
  return points;
};

const merc = (lat: number) =>
  (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (Math.max(-80, Math.min(84, lat)) * Math.PI) / 360));

export type WorldPlace = { lat: number; lng: number; count: number };
export type WorldDots = {
  viewBox: string;
  dots: { x: number; y: number }[];
  dotRadius: number;
  marks: { x: number; y: number; r: number }[];
  stroke: number;
};

// the places framed (a little room around them), the land dots inside, a bubble per place
export const worldDots = (places: WorldPlace[], width: number, height: number, step = 2): WorldDots => {
  const xs = places.length > 0 ? places.map((p) => p.lng) : [-150, 170];
  const ys = places.length > 0 ? places.map((p) => -merc(p.lat)) : [-75, 55];
  const pad = 14;
  let [x0, x1, y0, y1] = [
    Math.min(...xs) - pad,
    Math.max(...xs) + pad,
    Math.min(...ys) - pad * 0.7,
    Math.max(...ys) + pad * 0.7,
  ];
  const ratio = width / height;
  if ((x1 - x0) / (y1 - y0) < ratio) {
    const cx = (x0 + x1) / 2;
    const half = ((y1 - y0) * ratio) / 2;
    [x0, x1] = [cx - half, cx + half];
  } else {
    const cy = (y0 + y1) / 2;
    const half = (x1 - x0) / ratio / 2;
    [y0, y1] = [cy - half, cy + half];
  }
  const scale = (x1 - x0) / width;
  const st = Math.max(step, Math.round(scale * 7 * 2) / 2 || step);
  const points = grid(st);
  const dots: { x: number; y: number }[] = [];
  for (let i = 0; i < points.length; i += 2) {
    const x = points[i];
    const y = -merc(points[i + 1]);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) {
      dots.push({ x, y });
    }
  }
  const most = Math.max(1, ...places.map((p) => p.count));
  return {
    viewBox: `${x0.toFixed(1)} ${y0.toFixed(1)} ${(x1 - x0).toFixed(1)} ${(y1 - y0).toFixed(1)}`,
    dots,
    dotRadius: st * 0.26,
    marks: places.map((p) => ({ x: p.lng, y: -merc(p.lat), r: (2.6 + 5 * Math.sqrt(p.count / most)) * scale })),
    stroke: 1.2 * scale,
  };
};

// map markers gathered into places: one per cell of a few degrees, where most of them are
export const gatherPlaces = (markers: { lat: number; lon: number }[], cell = 3): WorldPlace[] => {
  const cells = new Map<string, WorldPlace & { sumLat: number; sumLng: number }>();
  for (const { lat, lon } of markers) {
    const key = `${Math.round(lat / cell)}:${Math.round(lon / cell)}`;
    const place = cells.get(key) ?? { lat: 0, lng: 0, count: 0, sumLat: 0, sumLng: 0 };
    place.count++;
    place.sumLat += lat;
    place.sumLng += lon;
    cells.set(key, place);
  }
  return [...cells.values()].map(({ count, sumLat, sumLng }) => ({ lat: sumLat / count, lng: sumLng / count, count }));
};
