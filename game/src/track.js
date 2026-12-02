// Harbor Loop circuit: a closed Catmull-Rom spline through harbour-side
// control points, sampled once into a centreline every other system shares.
// The shape is the game's signature: a long dock straight, a fast sweep,
// linked esses, a tight lighthouse hairpin, then a downhill run home.

export const WORLD = { width: 2600, height: 1800 };
export const ROAD_HALF_WIDTH = 96;
export const KERB_WIDTH = 16;
export const TOTAL_LAPS = 3;

const CONTROL_POINTS = [
  [620, 1420], [1150, 1490], [1680, 1420], [2050, 1180],
  [2190, 820], [1930, 555], [1560, 705], [1285, 465],
  [905, 355], [560, 500], [395, 880], [475, 1210],
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildCentreline() {
  const samples = [];
  const perSegment = 72;
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let j = 0; j < perSegment; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / perSegment);
      samples.push({ x, y, angle: 0, curvature: 0, dist: 0 });
    }
  }
  let total = 0;
  for (let i = 0; i < samples.length; i++) {
    const a = samples[i];
    const b = samples[(i + 1) % samples.length];
    a.angle = Math.atan2(b.y - a.y, b.x - a.x);
    a.dist = total;
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 6 + samples.length) % samples.length];
    const next = samples[(i + 6) % samples.length];
    let turn = next.angle - prev.angle;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    samples[i].curvature = Math.abs(turn);
  }
  return { samples, length: total };
}

export const TRACK = buildCentreline();
export const SAMPLE_COUNT = TRACK.samples.length;

// The start/finish line sits on the dock straight, sample 30 along.
export const START_INDEX = 30;

export function sampleAt(index) {
  const n = SAMPLE_COUNT;
  return TRACK.samples[((Math.round(index) % n) + n) % n];
}

export function pointAtProgress(progress, lateral = 0) {
  const wrapped = ((progress % TRACK.length) + TRACK.length) % TRACK.length;
  const approx = (wrapped / TRACK.length) * SAMPLE_COUNT;
  const s = sampleAt(approx);
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return { x: s.x + nx * lateral, y: s.y + ny * lateral, angle: s.angle };
}

// Nearest centreline sample near a hint index (cars move a few samples a tick,
// so a local window is exact and cheap). Returns index, lateral offset, dist.
export function nearestOnTrack(x, y, hintIndex) {
  const n = SAMPLE_COUNT;
  let best = hintIndex;
  let bestD2 = Infinity;
  for (let k = -70; k <= 70; k++) {
    const i = (((hintIndex + k) % n) + n) % n;
    const s = TRACK.samples[i];
    const dx = x - s.x;
    const dy = y - s.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  const s = TRACK.samples[best];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  const lateral = (x - s.x) * nx + (y - s.y) * ny;
  return { index: best, lateral, distance: Math.sqrt(bestD2), sample: s };
}

// How sharp the road gets in the next stretch: AI braking points and the
// player's corner warning both read this, so braking early is rewarded.
export function worstCurvatureAhead(index, spanSamples) {
  let worst = 0;
  for (let k = 4; k < spanSamples; k += 4) {
    const c = sampleAt(index + k).curvature;
    if (c > worst) worst = c;
  }
  return worst;
}

// Boost pads: chevron strips on the fast parts of the lap.
export const BOOST_PADS = [0.10, 0.34, 0.58, 0.86].map((fraction) => {
  const index = Math.floor(fraction * SAMPLE_COUNT);
  const s = sampleAt(index);
  return { index, x: s.x, y: s.y, angle: s.angle };
});

// Named corners, shown on the minimap and called out as you approach.
export const CORNERS = [
  { name: "Dock Straight", fraction: 0.06 },
  { name: "Crane Sweep", fraction: 0.30 },
  { name: "The Esses", fraction: 0.50 },
  { name: "Lighthouse Hairpin", fraction: 0.68 },
  { name: "Ferry Bend", fraction: 0.90 },
];

export function cornerNameAt(index) {
  const fraction = (((index / SAMPLE_COUNT) % 1) + 1) % 1;
  let name = CORNERS[0].name;
  for (const corner of CORNERS) {
    if (fraction >= corner.fraction) name = corner.name;
  }
  return name;
}
