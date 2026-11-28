import { useEffect, useRef, useState } from "react";

/* ────────────────────────────────────────────────────────────────
   SkyCanvas — a living, Stellarium-style sky for "Signal
   Constellation".

   · Static field of stars + a photographic-style Milky Way band
     (diagonal gold-cored band, fractal dust lanes carved by
     procedural FBM masks, young star associations, warm horizon
     glow, extra stellar density inside the band, plus a faint
     real-sky layer from NASA/JPL's WISE all-sky mosaic)
   · The whole sky sways VERY slowly around the south celestial
     pole like a bounded pendulum, so the band's diagonal
     composition is preserved forever
   · Real constellations (member stars + figure lines that trace
     themselves progressively, Stellarium-style) reveal and fade
     on a slow, staggered cycle
   · 30fps cap, DPR capped at 1.5, paused when tab is hidden,
     disabled entirely for prefers-reduced-motion and <640px
     viewports (the static SVG starfield stays as fallback)
   · Purely decorative: aria-hidden, pointer-events: none
   ──────────────────────────────────────────────────────────────── */

/* Deterministic PRNG — the same sky every visit. */
function mulberry32(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ── Procedural noise for the dust mask & the anti-banding dither ──
   Value-noise summed as 4–5 octave FBM, generated one time from the
   same seeded PRNG family and cached, so the sky is identical on
   every visit and every resize. The tile stores the FBM in its ALPHA
   channel: drawn with `destination-in` it erodes a layer by exactly
   its value, which is how the smooth dust lanes acquire fractal,
   vapourous edges, holes and filaments. */
const NOISE_CACHE = new Map<string, HTMLCanvasElement>();

function fbmTile(
  tw: number,
  th: number,
  baseX: number,
  baseY: number,
  octaves: number,
  seed: number,
): HTMLCanvasElement {
  const key = `fbm:${tw}x${th}:${baseX}x${baseY}:${octaves}:${seed}`;
  const cached = NOISE_CACHE.get(key);
  if (cached) return cached;

  const canvas = document.createElement("canvas");
  canvas.width = tw;
  canvas.height = th;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const rnd = mulberry32(seed);
  const layers: Array<{
    gw: number;
    gh: number;
    vals: Float32Array;
    amp: number;
  }> = [];
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const gw = Math.max(2, Math.round(baseX * 2 ** o)) + 1;
    const gh = Math.max(2, Math.round(baseY * 2 ** o)) + 1;
    const vals = new Float32Array(gw * gh);
    for (let i = 0; i < vals.length; i++) vals[i] = rnd();
    layers.push({ gw, gh, vals, amp });
    total += amp;
    amp *= 0.58;
  }

  const img = ctx.createImageData(tw, th);
  const data = img.data;
  const sstep = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < th; y++) {
    const fy = y / (th - 1);
    for (let x = 0; x < tw; x++) {
      const fx = x / (tw - 1);
      let n = 0;
      for (let li = 0; li < layers.length; li++) {
        const l = layers[li];
        const gx = fx * (l.gw - 1);
        const gy = fy * (l.gh - 1);
        const x0 = Math.floor(gx);
        const y0 = Math.floor(gy);
        const x1 = x0 + 1 < l.gw ? x0 + 1 : x0;
        const y1 = y0 + 1 < l.gh ? y0 + 1 : y0;
        const sx = sstep(gx - x0);
        const sy = sstep(gy - y0);
        const row0 = y0 * l.gw;
        const row1 = y1 * l.gw;
        const top =
          l.vals[row0 + x0] + (l.vals[row0 + x1] - l.vals[row0 + x0]) * sx;
        const bot =
          l.vals[row1 + x0] + (l.vals[row1 + x1] - l.vals[row1 + x0]) * sx;
        n += (top + (bot - top) * sy) * l.amp;
      }
      n /= total;
      // contrast curve: solid cores, soft holes, hair-fine filigree
      const a = sstep(Math.min(1, Math.max(0, (n - 0.42) / 0.2)));
      const i = (y * tw + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(255 * a);
    }
  }
  ctx.putImageData(img, 0, 0);
  NOISE_CACHE.set(key, canvas);
  return canvas;
}

/* Dither removed: a 1px black/white speckle texture gets resampled
   when the prerendered band is scaled to the viewport, turning into
   visible scanlines and pattern-tile seams. The graded layers are
   smooth enough on their own. */

/* Bounded pendulum drift around the south celestial pole: ±~2°
   over a 4-minute cycle. Imperceptible in 10s, alive by 30s, yet
   the Milky Way's diagonal composition never wanders away — band,
   band stars and constellations sway together as one rigid sky. */
const DRIFT_AMPLITUDE = 0.035; // rad (~2°)
const DRIFT_PERIOD = 240; // s
const FRAME_MS = 1000 / 30; // ~30fps cap

/* ── Scroll parallax ─────────────────────────────────────────────
   The sky trails the page at a fraction of the scroll distance (it
   rises slowly while the content scrolls away, so the background
   feels far behind), opens up ~5% over the first viewport and a half,
   and settles into a dimmer, quieter layer as reading begins.
   All of it is drawn INSIDE the canvas, using the 380px prerendered
   margin, so a pan can never expose an edge. */
const PAN_RATE_FULL = 0.22; // sky px per scrolled px (home / narrative)
const PAN_RATE_QUIET = 0.055; // reading pages: barely there
const ZOOM_FULL = 0.055; // 1 → 1.055
const ZOOM_QUIET = 0.015;
const PARALLAX_LERP_MS = 150; // damping time constant
const MOVE_EPSILON = 0.6; // px of remaining travel before "settled"

/* ── NASA sky texture ────────────────────────────────────────────
   "Mapping the Infrared Universe: The Entire WISE Sky — Rectangular
   Format" (NASA/JPL-Caltech/UCLA, PIA15482), public domain.
   https://images.nasa.gov/details/PIA15482
   The source is a 10000×5000 equirectangular WISE mosaic of the whole
   galactic plane, which we cropped to a 4:1 band, warm-graded and
   feathered to transparent edges in public/sky/milkyway-nasa*.webp.
   It loads once, after the first paint; until then the procedural
   band is complete on its own, so a slow or failed request changes
   nothing. */
const NASA_BAND_DESKTOP = "/sky/milkyway-nasa.webp";
const NASA_BAND_MOBILE = "/sky/milkyway-nasa-mobile.webp";
let nasaBand: HTMLImageElement | null = null;
let nasaBandPromise: Promise<HTMLImageElement | null> | null = null;

function loadNasaBand(): Promise<HTMLImageElement | null> {
  if (nasaBandPromise) return nasaBandPromise;
  nasaBandPromise = new Promise((resolve) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => {
      nasaBand = img;
      resolve(img);
    };
    img.onerror = () => resolve(null);
    img.src = window.innerWidth < 900 ? NASA_BAND_MOBILE : NASA_BAND_DESKTOP;
  });
  return nasaBandPromise;
}

/* Constellation reveal cycle */
const CYCLE = 110; // s — full loop per constellation
const SHOW = 16; // s — visible window
const FADE_IN = 3; // s
const FADE_OUT = 4; // s
const TRACE_DELAY = 1.6; // s after window opens
const TRACE_DUR = 5; // s to finish drawing the figure

const FIRST_DELAY = 2; // s after load before the first figure appears
const SKY_MARGIN = 380; // px of extra sky around the viewport (drift headroom)

type ConStar = {
  x: number;
  y: number;
  m: number;
  warm?: boolean;
  name?: string;
};
type Con = {
  label: string;
  /** optional richer HUD caption (e.g. calling out a special star) */
  hud?: string;
  /** position of the figure, as fractions of the viewport */
  fx: number;
  fy: number;
  /** figure size, as a fraction of min(w, h) */
  scale: number;
  stars: ConStar[];
  edges: Array<[number, number]>;
  /** optional, VERY faint artistic strokes (Orion's club & shield) */
  extras?: Array<{ pts: Array<[number, number]> }>;
};

/* Plausible relative shapes of the real constellations (y grows down). */
const CONSTELLATIONS: Con[] = [
  {
    label: "Orion",
    hud: "Orion · α Ori Betelgeuse ♥",
    fx: 0.7,
    fy: 0.36,
    scale: 0.17,
    stars: [
      { x: -0.48, y: -0.92, m: 2.0, warm: true, name: "Betelgeuse" },
      { x: 0.5, y: -0.78, m: 1.6 }, // Bellatrix
      { x: -0.18, y: 0.02, m: 1.3 }, // Alnitak
      { x: 0.02, y: 0.07, m: 1.4 }, // Alnilam
      { x: 0.22, y: 0.12, m: 1.3 }, // Mintaka
      { x: -0.42, y: 0.88, m: 1.4 }, // Saiph
      { x: 0.58, y: 0.98, m: 1.9 }, // Rigel
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
    ],
    extras: [
      // the club, raised over the head
      {
        pts: [
          [-0.48, -0.92],
          [-0.78, -1.38],
          [-1.12, -1.3],
          [-1.28, -1.02],
        ],
      },
      // the shield, held against the bull
      {
        pts: [
          [0.5, -0.78],
          [0.86, -0.5],
          [0.9, -0.05],
          [0.72, 0.42],
        ],
      },
    ],
  },
  {
    label: "Crux",
    fx: 0.66,
    fy: 0.76,
    scale: 0.1,
    stars: [
      { x: 0, y: 0.85, m: 2.0 }, // Acrux
      { x: 0.05, y: -0.75, m: 1.6 }, // Gacrux
      { x: -0.5, y: 0.08, m: 1.7 }, // Mimosa
      { x: 0.42, y: -0.02, m: 1.4 }, // δ Crucis
    ],
    edges: [
      [0, 1],
      [2, 3],
    ],
  },
  {
    label: "Cassiopeia",
    fx: 0.2,
    fy: 0.2,
    scale: 0.13,
    stars: [
      { x: -1.05, y: -0.18, m: 1.6 }, // Caph
      { x: -0.52, y: 0.28, m: 1.7 }, // Schedar
      { x: 0, y: -0.12, m: 1.6 }, // γ Cas (Navi)
      { x: 0.52, y: 0.3, m: 1.6 }, // Ruchbah
      { x: 1.02, y: -0.2, m: 1.5 }, // Segin
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    label: "Scorpius",
    fx: 0.26,
    fy: 0.66,
    scale: 0.2,
    stars: [
      { x: -1.15, y: -0.62, m: 1.4 }, // Acrab
      { x: -0.98, y: -0.25, m: 1.5 }, // Dschubba
      { x: -1.05, y: 0.12, m: 1.4 }, // Fang
      { x: -0.62, y: -0.1, m: 2.1, warm: true }, // Antares
      { x: -0.28, y: 0.1, m: 1.4 },
      { x: -0.02, y: 0.32, m: 1.5 },
      { x: 0.1, y: 0.58, m: 1.4 },
      { x: 0.28, y: 0.82, m: 1.5 },
      { x: 0.5, y: 0.98, m: 1.5 },
      { x: 0.72, y: 1.05, m: 1.5 },
      { x: 0.85, y: 0.88, m: 1.4 },
      { x: 0.98, y: 0.68, m: 1.5 },
      { x: 1.02, y: 0.45, m: 1.6 }, // Shaula, the stinger
    ],
    edges: [
      [0, 1],
      [1, 2],
      [1, 3],
      [3, 4],
      [4, 5],
      [5, 6],
      [6, 7],
      [7, 8],
      [8, 9],
      [9, 10],
      [10, 11],
      [11, 12],
    ],
  },
  {
    label: "Carina",
    fx: 0.87,
    fy: 0.64,
    scale: 0.12,
    stars: [
      { x: -0.9, y: 0.45, m: 1.7 }, // Miaplacidus
      { x: -0.55, y: -0.5, m: 1.8 }, // Aspidiske
      { x: -0.15, y: -0.05, m: 1.8 }, // Avior
      { x: 0.3, y: -0.45, m: 1.6 }, // Regor
      { x: 0.85, y: 0.7, m: 2.2 }, // Canopus
    ],
    edges: [
      [0, 2],
      [2, 1],
      [2, 3],
      [3, 4],
    ],
  },
  {
    label: "Cygnus",
    fx: 0.45,
    fy: 0.15,
    scale: 0.13,
    stars: [
      { x: 0, y: -0.8, m: 2.0 }, // Deneb
      { x: 0, y: 0, m: 1.8 }, // Sadr
      { x: 0.12, y: 0.9, m: 1.6 }, // Albireo
      { x: -0.72, y: -0.15, m: 1.6 }, // δ Cyg
      { x: 0.68, y: -0.1, m: 1.6 }, // Gienah
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },
];

type TwinkleStar = {
  x: number;
  y: number;
  r: number;
  base: number;
  speed: number;
  phase: number;
  color: string;
};

type PlacedCon = {
  con: Con;
  pts: Array<{ x: number; y: number }>;
  edgeLens: number[];
  edgeTotal: number;
  extras: Array<{
    pts: Array<{ x: number; y: number }>;
    lens: number[];
    total: number;
  }>;
};

type Sky = {
  w: number;
  h: number;
  dpr: number;
  pole: { x: number; y: number };
  starPaths: Array<{ path: Path2D; color: string; alpha: number }>;
  haloPath: Path2D | null;
  twinkles: TwinkleStar[];
  milkyway: HTMLCanvasElement;
  mwRect: { x: number; y: number; w: number; h: number };
  placed: PlacedCon[];
};

const ALPHA_BUCKETS = [0.11, 0.22, 0.34, 0.5];

/* flip to true (dev only) to measure the one-time Milky Way prerender */
const DEBUG_PERF = false;

function buildSky(w: number, h: number, dpr: number): Sky {
  const M = SKY_MARGIN;
  const X0 = -M;
  const Y0 = -M;
  const W2 = w + 2 * M;
  const H2 = h + 2 * M;
  const rand = mulberry32(20261127);

  /* ── Field stars, batched into Path2D alpha buckets so each frame
        is just a handful of fills, not hundreds of arcs.
        Two tiers: a dense core inside the viewport + a sparser
        spread across the margin, so slow drift refills the edges. ── */
  const defs: Array<{ path: Path2D; color: string; alpha: number }> = [];
  for (const alpha of ALPHA_BUCKETS) {
    defs.push({ path: new Path2D(), color: "#bcd6ff", alpha }); // cool blue
    defs.push({ path: new Path2D(), color: "#e6eeff", alpha }); // near-white
  }
  const warmPath = new Path2D();
  const haloPath = new Path2D();

  const putStar = (x: number, y: number, warm = rand() < 0.07) => {
    const big = rand() < 0.06;
    const r = big
      ? 1.5 + rand() * 0.7
      : rand() < 0.78
        ? 0.7 + rand() * 0.5
        : 1.15 + rand() * 0.4;
    const bi =
      Math.floor(rand() * ALPHA_BUCKETS.length) * 2 + (rand() < 0.35 ? 0 : 1);
    const b = defs[bi];
    if (!warm) {
      b.path.moveTo(x + r, y);
      b.path.arc(x, y, r, 0, Math.PI * 2);
    }
    if (warm) {
      warmPath.moveTo(x + r, y);
      warmPath.arc(x, y, r, 0, Math.PI * 2);
    }
    if (big) {
      haloPath.moveTo(x + r * 3, y);
      haloPath.arc(x, y, r * 3, 0, Math.PI * 2);
    }
  };

  const nCore = Math.min(260, Math.max(160, Math.round((w * h) / 3800)));
  const nSpread = Math.min(140, Math.max(70, Math.round((W2 * H2) / 14000)));
  for (let i = 0; i < nCore; i++)
    putStar(-40 + rand() * (w + 80), -40 + rand() * (h + 80));
  for (let i = 0; i < nSpread; i++) putStar(X0 + rand() * W2, Y0 + rand() * H2);
  const starPaths = [...defs, { path: warmPath, color: "#ffe2c6", alpha: 0.3 }];

  /* ── Twinkling stars (drawn individually, gently breathing). ── */
  const twinkles: TwinkleStar[] = [];
  for (let i = 0; i < 26; i++) {
    twinkles.push({
      x: -60 + rand() * (w + 120),
      y: -60 + rand() * (h + 120),
      r: 0.8 + rand() * 0.7,
      base: 0.24 + rand() * 0.26,
      speed: 0.4 + rand() * 0.7,
      phase: rand() * Math.PI * 2,
      color: rand() < 0.3 ? "#bcd6ff" : "#e6eeff",
    });
  }

  /* ── Milky Way band — modelled on the user's field photograph:
        a diagonal river of light crossing the frame from the
        lower-left to the upper-right, with a warm golden nucleus
        toward the centre-left, brown dust lanes splitting the band,
        reddened dust at their edges and a faint warm horizon glow
        at the base. Pre-rendered once at higher res with unresolved
        stellar grain, dust structure and resolved star-cloud knots,
        so the band reads as an astrophotograph, not a blur — while
        the per-frame cost stays a single drawImage. ── */
  const ANG = (-32 * Math.PI) / 180; // band tilt, lower-left → upper-right
  const bandH = h * 0.46; // full glow envelope height
  const R = Math.hypot(W2, H2) / 2 + 80; // band-frame reach
  /* dust lanes cross the band at their own slight angles, like the
     rifts in the photograph (band-frame coords). Six of them now:
     the great rift plus secondary threads, and one fork that
     bifurcates off the main rift. `len` limits a lane's reach
     along the band axis (default: the whole frame). */
  type Lane = {
    cx: number;
    cy: number;
    ang: number;
    w: number;
    a: number;
    len?: number;
  };
  const lanes: Lane[] = [
    { cx: -R * 0.05, cy: -bandH * 0.05, ang: 0.1, w: bandH * 0.2, a: 0.36 }, // great rift
    { cx: -R * 0.38, cy: bandH * 0.1, ang: -0.15, w: bandH * 0.13, a: 0.28 },
    { cx: R * 0.28, cy: bandH * 0.03, ang: 0.18, w: bandH * 0.1, a: 0.24 },
    { cx: -R * 0.22, cy: -bandH * 0.15, ang: 0.05, w: bandH * 0.075, a: 0.19 }, // faint upper thread
    { cx: R * 0.05, cy: bandH * 0.17, ang: -0.08, w: bandH * 0.07, a: 0.17 }, // faint lower thread
    {
      cx: R * 0.1,
      cy: bandH * 0.1,
      ang: 0.42,
      w: bandH * 0.065,
      a: 0.2,
      len: R * 0.3,
    }, // fork off the rift
  ];

  /* ── Star associations: compact elliptical swarms of resolved
        grain along the crest — the "lumpy" texture of the real band.
        Each one has cleared a small cavity in the nearby dust, so we
        also keep its position around for the dust layer. ── */
  type Association = {
    u: number;
    v: number;
    rx: number;
    ry: number;
    n: number;
    warm: number;
  };
  const associations: Association[] = [
    {
      u: -R * 0.68,
      v: bandH * 0.02,
      rx: bandH * 0.09,
      ry: bandH * 0.036,
      n: 70,
      warm: 0.15,
    },
    {
      u: -R * 0.62,
      v: bandH * 0.065,
      rx: bandH * 0.06,
      ry: bandH * 0.026,
      n: 48,
      warm: 0.2,
    },
    {
      u: -R * 0.56,
      v: -bandH * 0.05,
      rx: bandH * 0.11,
      ry: bandH * 0.042,
      n: 95,
      warm: 0.25,
    },
    {
      u: -R * 0.45,
      v: bandH * 0.08,
      rx: bandH * 0.08,
      ry: bandH * 0.03,
      n: 60,
      warm: 0.35,
    },
    {
      u: -R * 0.33,
      v: -bandH * 0.02,
      rx: bandH * 0.12,
      ry: bandH * 0.046,
      n: 115,
      warm: 0.6,
    },
    {
      u: -R * 0.25,
      v: -bandH * 0.055,
      rx: bandH * 0.085,
      ry: bandH * 0.034,
      n: 85,
      warm: 0.7,
    },
    {
      u: -R * 0.17,
      v: bandH * 0.05,
      rx: bandH * 0.1,
      ry: bandH * 0.04,
      n: 105,
      warm: 0.85,
    },
    // one big, young swarm right beside the nucleus
    {
      u: -R * 0.11,
      v: bandH * 0.045,
      rx: bandH * 0.16,
      ry: bandH * 0.062,
      n: 180,
      warm: 0.95,
    },
    {
      u: -R * 0.06,
      v: -bandH * 0.09,
      rx: bandH * 0.085,
      ry: bandH * 0.032,
      n: 80,
      warm: 0.7,
    },
    {
      u: R * 0.03,
      v: bandH * 0.085,
      rx: bandH * 0.06,
      ry: bandH * 0.025,
      n: 50,
      warm: 0.55,
    },
    {
      u: R * 0.1,
      v: bandH * 0.01,
      rx: bandH * 0.12,
      ry: bandH * 0.045,
      n: 125,
      warm: 0.45,
    },
    {
      u: R * 0.17,
      v: -bandH * 0.095,
      rx: bandH * 0.07,
      ry: bandH * 0.028,
      n: 65,
      warm: 0.4,
    },
    {
      u: R * 0.24,
      v: -bandH * 0.07,
      rx: bandH * 0.09,
      ry: bandH * 0.034,
      n: 85,
      warm: 0.35,
    },
    {
      u: R * 0.32,
      v: bandH * 0.02,
      rx: bandH * 0.055,
      ry: bandH * 0.023,
      n: 48,
      warm: 0.3,
    },
    {
      u: R * 0.4,
      v: bandH * 0.06,
      rx: bandH * 0.13,
      ry: bandH * 0.05,
      n: 145,
      warm: 0.3,
    },
    {
      u: R * 0.49,
      v: -bandH * 0.085,
      rx: bandH * 0.075,
      ry: bandH * 0.03,
      n: 70,
      warm: 0.25,
    },
    {
      u: R * 0.58,
      v: -bandH * 0.03,
      rx: bandH * 0.1,
      ry: bandH * 0.038,
      n: 80,
      warm: 0.2,
    },
    {
      u: R * 0.65,
      v: bandH * 0.055,
      rx: bandH * 0.05,
      ry: bandH * 0.02,
      n: 42,
      warm: 0.18,
    },
    {
      u: R * 0.72,
      v: bandH * 0.04,
      rx: bandH * 0.08,
      ry: bandH * 0.03,
      n: 60,
      warm: 0.15,
    },
  ];

  /* Dust is eroded in three frequency groups: the Great Rift gets
     thick, cauliflower-like structure, the mid threads a medium
     grain, the fork hair-fine filaments. Each group is rendered as
     an extinction mask in its own temporary layer (buildDustMask)
     and then discarded. */
  const DUST_GROUPS: Array<{
    idx: number[];
    baseX: number;
    baseY: number;
    seed: number;
    strength: number;
    softness: number;
  }> = [
    {
      idx: [0, 1, 2],
      baseX: 2.6,
      baseY: 2.0,
      seed: 0x51edc0de,
      strength: 0.95,
      softness: 16,
    },
    {
      idx: [3, 4],
      baseX: 4.6,
      baseY: 3.4,
      seed: 0x1d3a9f27,
      strength: 0.9,
      softness: 9,
    },
    {
      idx: [5],
      baseX: 7.5,
      baseY: 5.4,
      seed: 0x6b0f4e19,
      strength: 0.9,
      softness: 7,
    },
  ];

  /* render scale — adaptive, but never below 0.72× the CSS resolution
     and never above 1:1. It stays at 1:1 through ~1080p, drops to ~0.83
     at 2560×1440 and hits the 0.72 floor only on very large windows;
     the texture is then magnified a little, so all of its alpha is
     kept step-free (soft masks, blurred NASA layer). The 5M-px budget
     keeps the prerender near 20 MB RGBA on ordinary desktops. */
  const MAX_MW_PX = 5_000_000; // ≈ 20 MB at 4 bytes/px
  const q = Math.min(1, Math.max(0.72, Math.sqrt(MAX_MW_PX / (W2 * H2))));
  const mwT0 = performance.now();
  const mw = document.createElement("canvas");
  mw.width = Math.max(2, Math.ceil(W2 * q));
  mw.height = Math.max(2, Math.ceil(H2 * q));
  const mctx = mw.getContext("2d");
  if (mctx) {
    mctx.scale(q, q);
    mctx.translate(-X0, -Y0);
    mctx.translate(w / 2, h / 2);
    mctx.rotate(ANG);

    // 1 — broad cool envelope: the faint blue outer glow of the band
    const envelope = mctx.createLinearGradient(0, -bandH / 2, 0, bandH / 2);
    envelope.addColorStop(0, "rgba(150, 180, 235, 0)");
    envelope.addColorStop(0.3, "rgba(170, 195, 240, 0.045)");
    envelope.addColorStop(0.5, "rgba(200, 218, 255, 0.08)");
    envelope.addColorStop(0.7, "rgba(170, 195, 240, 0.045)");
    envelope.addColorStop(1, "rgba(150, 180, 235, 0)");
    mctx.fillStyle = envelope;
    mctx.fillRect(-R, -bandH / 2, R * 2, bandH);

    // 2 — bright ridge: the dense stellar river itself
    const ridge = mctx.createLinearGradient(0, -bandH * 0.24, 0, bandH * 0.24);
    ridge.addColorStop(0, "rgba(222, 232, 255, 0)");
    ridge.addColorStop(0.35, "rgba(228, 238, 255, 0.065)");
    ridge.addColorStop(0.5, "rgba(238, 243, 255, 0.1)");
    ridge.addColorStop(0.65, "rgba(228, 238, 255, 0.065)");
    ridge.addColorStop(1, "rgba(222, 232, 255, 0)");
    mctx.fillStyle = ridge;
    mctx.fillRect(-R, -bandH * 0.24, R * 2, bandH * 0.48);

    // elongated radial helper: star clouds hugging the ridge
    const cloud = (
      cx: number,
      cy: number,
      rx: number,
      ry: number,
      rgb: string,
      a: number,
    ) => {
      mctx.save();
      mctx.translate(cx, cy);
      mctx.scale(rx / ry, 1);
      const g = mctx.createRadialGradient(0, 0, 0, 0, 0, ry);
      g.addColorStop(0, `rgba(${rgb}, ${a})`);
      g.addColorStop(0.45, `rgba(${rgb}, ${a * 0.45})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      mctx.fillStyle = g;
      mctx.fillRect(-rx, -ry, rx * 2, ry * 2);
      mctx.restore();
    };

    /* ── Unresolved stellar grain: thousands of sub-pixel specks
          hugging the ridge. This is what separates an
          astrophotograph from a blur — the band reads as millions
          of stars too faint to resolve individually. Grains are
          batched into colour × alpha buckets, so painting them is
          a dozen one-time fills, not thousands of state changes. ── */
    const GRAIN_COLORS = [
      "222, 233, 255", // cool blue-white
      "206, 219, 248", // pale blue
      "248, 234, 212", // warm white
      "255, 219, 176", // gold
    ];
    const GRAIN_ALPHAS = [0.05, 0.1, 0.18, 0.3];
    const grainBuckets: Array<Array<Array<[number, number, number]>>> =
      GRAIN_COLORS.map(() => GRAIN_ALPHAS.map(() => []));
    // grains live in band-frame coords (u along the axis, v across)
    const putGrain = (
      u: number,
      v: number,
      s: number,
      coreProx = 0,
      aiBias = 0,
    ) => {
      // warmer mix near the galactic nucleus, cooler at the ends
      const ci =
        rand() < 0.22 + 0.55 * coreProx
          ? 2 + (rand() < 0.5 ? 0 : 1)
          : Math.floor(rand() * 2);
      // most grains barely there; only a few catch the eye
      const ai = Math.min(
        GRAIN_ALPHAS.length - 1,
        Math.floor(Math.pow(rand(), 1.7) * GRAIN_ALPHAS.length) + aiBias,
      );
      grainBuckets[ci][ai].push([u, v, s]);
    };

    // 3 — the galactic nucleus: warm gold, toward the centre-left of
    //     the frame (cool blue stays for the band's outskirts)
    cloud(-R * 0.16, 0, bandH * 1.35, bandH * 0.5, "245, 227, 200", 0.15);
    cloud(-R * 0.16, 0, bandH * 0.75, bandH * 0.26, "248, 236, 214", 0.12);
    cloud(
      -R * 0.3,
      bandH * 0.08,
      bandH * 1.0,
      bandH * 0.3,
      "224, 186, 138",
      0.075,
    );
    cloud(
      -R * 0.55,
      bandH * 0.14,
      bandH * 0.9,
      bandH * 0.24,
      "205, 160, 116",
      0.05,
    );
    cloud(
      R * 0.3,
      -bandH * 0.05,
      bandH * 1.1,
      bandH * 0.28,
      "210, 190, 160",
      0.06,
    );
    cloud(
      R * 0.65,
      bandH * 0.06,
      bandH * 0.8,
      bandH * 0.2,
      "200, 190, 170",
      0.05,
    );

    // 3b — thermal gradient along the axis: the band cools from the
    //      warm gold nucleus toward blue-white at both frame ends
    cloud(-R * 0.82, 0, R * 0.42, bandH * 0.2, "186, 203, 246", 0.05);
    cloud(
      R * 0.86,
      bandH * 0.02,
      R * 0.4,
      bandH * 0.18,
      "192, 208, 248",
      0.045,
    );

    // 3c — faint glow under the young associations, so the swarms of
    //      resolved grain sit on a slight lift in the light (their
    //      dust cavities are cleared in the layer below)
    for (const a of associations) {
      const halo = a.warm > 0.45 ? "250, 234, 208" : "214, 230, 255";
      const core = a.warm > 0.45 ? "253, 243, 226" : "234, 242, 255";
      cloud(a.u, a.v, a.rx * 1.7, a.ry * 1.7, halo, 0.05);
      cloud(a.u, a.v, a.rx * 0.95, a.ry * 0.95, core, 0.055);
      cloud(
        a.u + a.rx * 0.25,
        a.v - a.ry * 0.2,
        a.rx * 0.45,
        a.ry * 0.45,
        core,
        0.04,
      );
    }

    /* 3d — NASA/JPL WISE galactic-plane strip (PIA15482), public
          domain. The processed WebP is a 4:1 band with warm grading
          and alpha-feathered edges. It is drawn inside this same
          band frame, so the sky's -32° tilt applies exactly once
          (no double rotation / resampling), and screened at low
          opacity: real star clouds and cluster knots, never a
          pasted rectangle. It goes UNDER the dust masks below, so
          the procedural rift cuts through it too. */
    if (nasaBand) {
      const texW = R * 2;
      const texH = texW / 4; // source texture aspect (4:1)
      mctx.save();
      mctx.globalCompositeOperation = "screen";
      mctx.globalAlpha = 0.28;
      // a sub-pixel blur on the NASA layer only: its baked alpha and
      // 8-bit webp edges would otherwise survive the 1.5× DPR
      // magnification as faint staircases. The grain is not blurred.
      mctx.filter = `blur(${(1.1 / q).toFixed(2)}px)`;
      mctx.drawImage(nasaBand, -R, -texH / 2, texW, texH);
      mctx.restore();
    }

    /* ── 4 — fractal dust. Each frequency group builds an extinction
          MASK (lane density × FBM noise), applied to the band with
          `destination-out`. The lanes themselves are now soft round
          strokes with a longitudinal gradient and a real Gaussian
          blur, so their borders have no polygon vertices or hard
          alpha steps; the FBM then erodes organic holes and
          filaments into that vapour. ── */
    const DUST_SCALE = 0.8; // soft-lane mask, still crisp FBM detail
    const LANE_SCALE = 0.45; // lanes are inherently smooth: blur cheaply
    const buildDustMask = (
      groupLanes: Lane[],
      baseX: number,
      baseY: number,
      seed: number,
      strength: number,
      softness: number,
    ) => {
      /* The lane base is painted on a smaller scratch canvas: the
         strokes get a real Gaussian blur there (cheap), then the soft
         result is upscaled into the full-resolution mask and eroded by
         the FBM. No polygon border survives at any magnification. */
      const lw = Math.max(2, Math.round(mw.width * LANE_SCALE));
      const lh = Math.max(2, Math.round(mw.height * LANE_SCALE));
      const laneCanvas = document.createElement("canvas");
      laneCanvas.width = lw;
      laneCanvas.height = lh;
      const lctx = laneCanvas.getContext("2d");
      if (!lctx) return;

      const ls = LANE_SCALE * q;
      lctx.scale(ls, ls);
      lctx.translate(-X0, -Y0);
      lctx.translate(w / 2, h / 2);
      lctx.rotate(ANG);

      for (const l of groupLanes) {
        const half = l.len ?? R * 1.4;
        const ph1 = rand() * Math.PI * 2;
        const ph2 = rand() * Math.PI * 2;
        const wob = (t: number) =>
          (Math.sin(t * 2.6 + ph1) * 0.05 + Math.sin(t * 6.1 + ph2) * 0.025) *
          l.w;
        // opacity of the mask = how much band light the dust removes
        const peak = Math.min(0.97, l.a * 2.6);
        lctx.save();
        lctx.translate(l.cx, l.cy);
        lctx.rotate(l.ang);

        // centreline: a gently wavy thread, no width taper that could
        // turn into a razor-sharp wedge tip
        const segs = 72;
        const thread = new Path2D();
        for (let i = 0; i <= segs; i++) {
          const t = i / segs;
          const x = -half + half * 2 * t;
          const y = wob(t);
          if (i === 0) thread.moveTo(x, y);
          else thread.lineTo(x, y);
        }
        // longitudinal fade: threads dissolve at both ends, so the
        // stroke never stops on a visible line inside the frame
        const along = (a: number) => {
          const g = lctx.createLinearGradient(-half, 0, half, 0);
          g.addColorStop(0, "rgba(0,0,0,0)");
          g.addColorStop(0.14, `rgba(0,0,0,${a})`);
          g.addColorStop(0.5, `rgba(0,0,0,${a})`);
          g.addColorStop(0.86, `rgba(0,0,0,${a})`);
          g.addColorStop(1, "rgba(0,0,0,0)");
          return g;
        };
        lctx.lineCap = "round";
        lctx.lineJoin = "round";

        // wide vapour veil + dense core, unflagged here: a single
        // group-level Gaussian blur below softens every border at once
        lctx.strokeStyle = along(peak * 0.42);
        lctx.lineWidth = l.w * 0.92;
        lctx.stroke(thread);

        lctx.strokeStyle = along(peak * 0.5);
        lctx.lineWidth = l.w * 0.52;
        lctx.stroke(thread);

        lctx.restore();
      }

      // one blur per group, on the small scratch canvas: no polygon
      // vertex or stroke rim can survive this at any magnification
      const soft = document.createElement("canvas");
      soft.width = lw;
      soft.height = lh;
      const sctx = soft.getContext("2d");
      if (!sctx) return;
      sctx.filter = `blur(${Math.max(2.5, softness * LANE_SCALE * q).toFixed(2)}px)`;
      sctx.drawImage(laneCanvas, 0, 0);
      sctx.filter = "none";
      laneCanvas.width = 0;
      laneCanvas.height = 0;

      const dw = Math.max(2, Math.round(mw.width * DUST_SCALE));
      const dh = Math.max(2, Math.round(mw.height * DUST_SCALE));
      const layer = document.createElement("canvas");
      layer.width = dw;
      layer.height = dh;
      const dctx = layer.getContext("2d");
      if (!dctx) return;

      // upscale the soft lane base to full mask resolution
      dctx.imageSmoothingEnabled = true;
      dctx.imageSmoothingQuality = "high";
      dctx.drawImage(soft, 0, 0, dw, dh);
      soft.width = 0;
      soft.height = 0;

      const k = DUST_SCALE * q;
      dctx.scale(k, k);
      dctx.translate(-X0, -Y0);
      dctx.translate(w / 2, h / 2);
      dctx.rotate(ANG);

      // a young association blows a soft hole in the nearby dust
      dctx.globalCompositeOperation = "destination-out";
      for (const a of associations) {
        const crx = a.rx * 1.7;
        const cry = a.ry * 1.7;
        dctx.save();
        dctx.translate(a.u, a.v);
        dctx.scale(crx / cry, 1);
        const clear = dctx.createRadialGradient(0, 0, 0, 0, 0, cry);
        clear.addColorStop(0, "rgba(0, 0, 0, 0.92)");
        clear.addColorStop(0.55, "rgba(0, 0, 0, 0.55)");
        clear.addColorStop(1, "rgba(0, 0, 0, 0)");
        dctx.fillStyle = clear;
        dctx.fillRect(-crx, -cry, crx * 2, cry * 2);
        dctx.restore();
      }

      // fractal erosion — the whole trick: FBM alpha multiplies the
      // mask's alpha, cutting organic holes and filaments. The noise
      // is already smoothstep-interpolated, so no extra filter here.
      dctx.globalCompositeOperation = "destination-in";
      dctx.setTransform(1, 0, 0, 1, 0, 0);
      dctx.globalAlpha = strength;
      dctx.drawImage(fbmTile(320, 240, baseX, baseY, 5, seed), 0, 0, dw, dh);
      dctx.globalAlpha = 1;
      // a second, finer pass nibbles hair-thin serrations and holes
      // into the edges (destination-out, so density survives)
      dctx.globalCompositeOperation = "destination-out";
      dctx.globalAlpha = 0.5;
      dctx.drawImage(
        fbmTile(192, 144, baseX * 2.2, baseY * 2.2, 4, seed ^ 0x9e3779b9),
        0,
        0,
        dw,
        dh,
      );
      dctx.globalAlpha = 1;

      // extinction: subtract the band's light under the eroded mask
      mctx.save();
      mctx.setTransform(1, 0, 0, 1, 0, 0);
      mctx.globalCompositeOperation = "destination-out";
      mctx.drawImage(layer, 0, 0, mw.width, mw.height);
      mctx.restore();
      // free the scratch immediately rather than waiting for GC
      layer.width = 0;
      layer.height = 0;
    };

    // 4a — the eroded extinction masks, per frequency group
    for (const g of DUST_GROUPS) {
      buildDustMask(
        g.idx.map((i) => lanes[i]),
        g.baseX,
        g.baseY,
        g.seed,
        g.strength,
        g.softness,
      );
    }

    // 4b — reddening: a broad warm halo plus a soft copper veil over
    //      each lane. Kept faint: real dust borders are warm, the core
    //      itself is nearly black. Painted with blurred round strokes
    //      (no polygon fill), so no straight rim can appear at zoom.
    for (const l of lanes) {
      cloud(l.cx, l.cy, l.len ?? R * 0.9, l.w * 1.9, "150, 85, 45", 0.022);
    }
    for (const l of lanes) {
      const half = l.len ?? R * 1.4;
      const ph1 = rand() * Math.PI * 2;
      const ph2 = rand() * Math.PI * 2;
      const wob = (t: number) =>
        (Math.sin(t * 2.6 + ph1) * 0.05 + Math.sin(t * 6.1 + ph2) * 0.025) *
        l.w;
      const a = l.a * 0.055;
      mctx.save();
      mctx.translate(l.cx, l.cy);
      mctx.rotate(l.ang);
      const segs = 72;
      const thread = new Path2D();
      for (let i = 0; i <= segs; i++) {
        const t = i / segs;
        const x = -half + half * 2 * t;
        if (i === 0) thread.moveTo(x, wob(t));
        else thread.lineTo(x, wob(t));
      }
      const redden = mctx.createLinearGradient(-half, 0, half, 0);
      redden.addColorStop(0, "rgba(150, 84, 44, 0)");
      redden.addColorStop(0.18, `rgba(150, 84, 44, ${a})`);
      redden.addColorStop(0.5, `rgba(150, 84, 44, ${a})`);
      redden.addColorStop(0.82, `rgba(150, 84, 44, ${a})`);
      redden.addColorStop(1, "rgba(150, 84, 44, 0)");
      mctx.filter = `blur(${Math.max(4, l.w * 0.18).toFixed(1)}px)`;
      mctx.strokeStyle = redden;
      mctx.lineCap = "round";
      mctx.lineJoin = "round";
      mctx.lineWidth = l.w * 1.35;
      mctx.stroke(thread);
      mctx.filter = "none";
      mctx.restore();
    }

    // (filament cores removed: long thin dark strokes painted over the
    // band read as scratches at any zoom. The FBM-eroded mask already
    // provides natural filaments without hard edges.)

    // 4d — a whisper of dust ringing each association (its outskirts,
    //      where the cleared cavity meets the surrounding cloud)
    for (const a of associations) {
      const rrx = a.rx * 1.75;
      const rry = a.ry * 1.75;
      mctx.save();
      mctx.translate(a.u, a.v);
      mctx.scale(rrx / rry, 1);
      const ring = mctx.createRadialGradient(0, 0, 0, 0, 0, rry);
      ring.addColorStop(0, "rgba(132, 78, 44, 0)");
      ring.addColorStop(0.55, "rgba(132, 78, 44, 0)");
      ring.addColorStop(0.78, "rgba(132, 78, 44, 0.05)");
      ring.addColorStop(1, "rgba(132, 78, 44, 0)");
      mctx.fillStyle = ring;
      mctx.fillRect(-rrx, -rry, rrx * 2, rry * 2);
      mctx.restore();
    }

    // 4e — wisps: soft short strokes of residual starlight threading
    //      along the band axis inside the dust lanes, like the
    //      filamentary structure the photograph hints at
    for (const [wu, wv, wl, wa] of [
      [-R * 0.5, bandH * 0.12, bandH * 0.5, 0.05],
      [-R * 0.28, bandH * 0.02, bandH * 0.7, 0.06],
      [-R * 0.05, bandH * 0.1, bandH * 0.55, 0.05],
      [R * 0.08, -bandH * 0.12, bandH * 0.45, 0.045],
      [R * 0.3, bandH * 0.05, bandH * 0.6, 0.05],
      [R * 0.52, -bandH * 0.03, bandH * 0.45, 0.04],
    ] as const) {
      cloud(wu, wv, wl, bandH * 0.018, "238, 230, 216", wa);
    }

    // 4f — the grain itself: gaussian over the band axis, much denser
    //      on the crest and around the nucleus, thinned inside the
    //      dust lanes like the band stars below
    const GRAIN_N = 14000;
    const coreU = -R * 0.16; // nucleus position (matches step 3)
    const grainSigma = bandH * 0.17;
    let grainDone = 0;
    for (let guard = 0; grainDone < GRAIN_N && guard < GRAIN_N * 4; guard++) {
      const u = (rand() * 2 - 1) * R * 0.95;
      const v = ((rand() + rand() + rand() - 1.5) / 1.5) * grainSigma * 2.1;
      const ridgeProx = clamp01(1 - Math.abs(v) / (grainSigma * 2.1));
      const coreProx = clamp01(1 - Math.abs(u - coreU) / (R * 0.6));
      if (rand() > 0.38 + 0.62 * ridgeProx * (0.45 + 0.55 * coreProx)) continue;
      let swallowed = false;
      for (const l of lanes) {
        const d = Math.abs(
          -(u - l.cx) * Math.sin(l.ang) + (v - l.cy) * Math.cos(l.ang),
        );
        if (d < l.w * 0.55 && rand() < 0.7) {
          swallowed = true;
          break;
        }
      }
      if (swallowed) continue;
      // sub-pixel to ~1.5px: the size mix keeps it granular, not noisy
      putGrain(u, v, 0.5 + rand() * 0.95, coreProx);
      grainDone++;
    }

    // 5 — star associations: extra-dense elliptical swarms of grain
    //     (50–270 specks each) along the crest. Their cavities in the
    //     dust were cut in the layers above; here they ignite.
    for (const a of associations) {
      const count = Math.min(270, Math.round(a.n * 1.5));
      for (let g = 0; g < count; g++) {
        const gu = a.u + ((rand() + rand() + rand() - 1.5) / 1.5) * a.rx * 1.05;
        const gv = a.v + ((rand() + rand() + rand() - 1.5) / 1.5) * a.ry * 1.05;
        // a young cluster: denser, with a few brighter members
        const bias = rand() < (a.n > 120 ? 0.22 : 0.16) ? 2 : 1;
        putGrain(gu, gv, 0.4 + rand() * 0.9, a.warm, bias);
      }
      // a handful of resolved members catch the eye inside each swarm,
      // so the associations read as clusters, not just extra haze
      const members = Math.max(3, Math.round(count * 0.05));
      for (let g = 0; g < members; g++) {
        const gu = a.u + ((rand() + rand() + rand() - 1.5) / 1.5) * a.rx * 0.75;
        const gv = a.v + ((rand() + rand() + rand() - 1.5) / 1.5) * a.ry * 0.75;
        putGrain(gu, gv, 0.9 + rand() * 0.9, a.warm, 3);
      }
    }

    // 6 — nebulosity: HII regions as little buds (2–3 displaced
    //     radials plus internal grain), not flat spots — plus two
    //     cool reflection nebulae whispering next to the cold knots.
    const hii: Array<[number, number, number, number, number]> = [
      [-R * 0.34, bandH * 0.06, bandH * 0.16, bandH * 0.06, 0.05],
      [R * 0.18, -bandH * 0.08, bandH * 0.13, bandH * 0.05, 0.04],
      [-R * 0.05, -bandH * 0.1, bandH * 0.14, bandH * 0.05, 0.035],
    ];
    for (const [nx, ny, nrx, nry, na] of hii) {
      for (let i = 0; i < 3; i++) {
        const ox = (rand() * 2 - 1) * nrx * 0.55;
        const oy = (rand() * 2 - 1) * nry * 0.55;
        cloud(
          nx + ox,
          ny + oy,
          nrx * (0.5 + rand() * 0.5),
          nry * (0.45 + rand() * 0.45),
          "232, 168, 150",
          na * (0.45 + rand() * 0.35),
        );
      }
      for (let g = 0; g < 10; g++) {
        const gu = nx + ((rand() + rand() + rand() - 1.5) / 1.5) * nrx * 0.9;
        const gv = ny + ((rand() + rand() + rand() - 1.5) / 1.5) * nry * 0.9;
        putGrain(gu, gv, 0.3 + rand() * 0.5, 0.6, 1);
      }
    }
    // reflection nebulae — cyan-blue, alpha ≤ 0.04
    cloud(
      R * 0.4,
      -bandH * 0.045,
      bandH * 0.1,
      bandH * 0.045,
      "150, 205, 235",
      0.035,
    );
    cloud(
      R * 0.43,
      -bandH * 0.06,
      bandH * 0.07,
      bandH * 0.032,
      "170, 218, 240",
      0.03,
    );
    cloud(
      R * 0.72,
      bandH * 0.055,
      bandH * 0.08,
      bandH * 0.035,
      "148, 200, 232",
      0.032,
    );

    // 7 — resolved star-cloud knots along the ridge: 10 knots, each
    //     with internal structure (3 stacked elongated radials) and
    //     its own sprinkle of grain. Warm gold near the nucleus,
    //     cool blue-white toward the frame ends.
    const knots: Array<[number, number, number, number]> = [
      [-R * 0.55, bandH * 0.02, bandH * 0.28, 0.08],
      [-R * 0.4, bandH * 0.09, bandH * 0.22, 0.08],
      [-R * 0.24, -bandH * 0.04, bandH * 0.3, 0.1],
      [-R * 0.1, bandH * 0.05, bandH * 0.22, 0.09],
      [-R * 0.02, -bandH * 0.11, bandH * 0.18, 0.07],
      [R * 0.12, -bandH * 0.02, bandH * 0.26, 0.09],
      [R * 0.26, bandH * 0.08, bandH * 0.18, 0.07],
      [R * 0.42, bandH * 0.04, bandH * 0.24, 0.08],
      [R * 0.58, -bandH * 0.06, bandH * 0.2, 0.07],
      [R * 0.74, bandH * 0.05, bandH * 0.17, 0.06],
    ];
    for (const [kx, ky, kr, ka] of knots) {
      const warm = clamp01(1 - Math.abs(kx - coreU) / (R * 0.55));
      const haloC = warm > 0.45 ? "248, 232, 206" : "216, 230, 255";
      const coreC = warm > 0.45 ? "252, 242, 222" : "232, 240, 255";
      cloud(kx, ky, kr * 1.7, kr, haloC, ka * 0.45);
      cloud(kx, ky, kr, kr * 0.62, coreC, ka);
      cloud(
        kx + kr * 0.22,
        ky - kr * 0.15,
        kr * 0.5,
        kr * 0.3,
        coreC,
        ka * 0.85,
      );
      for (let g = 0; g < 20; g++) {
        const gu = kx + ((rand() + rand() + rand() - 1.5) / 1.5) * kr * 1.1;
        const gv = ky + ((rand() + rand() + rand() - 1.5) / 1.5) * kr * 0.6;
        putGrain(gu, gv, 0.45 + rand() * 0.7, warm * 0.7);
      }
    }

    // 8 — flush the grain buckets (a dozen fills for ~5k specks)
    for (let ci = 0; ci < GRAIN_COLORS.length; ci++) {
      for (let ai = 0; ai < GRAIN_ALPHAS.length; ai++) {
        const pts = grainBuckets[ci][ai];
        if (!pts.length) continue;
        mctx.fillStyle = `rgba(${GRAIN_COLORS[ci]}, ${GRAIN_ALPHAS[ai]})`;
        mctx.beginPath();
        for (const [gx, gy, gs] of pts)
          mctx.rect(gx - gs / 2, gy - gs / 2, gs, gs);
        mctx.fill();
      }
    }

    // back to unrotated sky coords for the horizon glow
    mctx.setTransform(q, 0, 0, q, -X0 * q, -Y0 * q);

    // 9 — warm horizon: brown-orange atmospheric light rising from
    //     the base of the frame, fading into the black
    const horizon = mctx.createLinearGradient(0, h + SKY_MARGIN, 0, h * 0.6);
    horizon.addColorStop(0, "rgba(122, 62, 30, 0.09)");
    horizon.addColorStop(0.45, "rgba(110, 58, 30, 0.04)");
    horizon.addColorStop(1, "rgba(100, 55, 30, 0)");
    mctx.fillStyle = horizon;
    mctx.fillRect(X0, h * 0.6, W2, h + SKY_MARGIN - h * 0.6);
    const hspot = mctx.createRadialGradient(
      w * 0.3,
      h + SKY_MARGIN * 0.9,
      0,
      w * 0.3,
      h + SKY_MARGIN * 0.9,
      h * 0.6,
    );
    hspot.addColorStop(0, "rgba(150, 78, 36, 0.07)");
    hspot.addColorStop(1, "rgba(150, 78, 36, 0)");
    mctx.fillStyle = hspot;
    mctx.fillRect(X0, h * 0.55, W2, H2);

    // 10 — airglow: two barely-there horizontal bands low in the sky,
    //     the greenish 557.7 nm layer and a warmer band beneath it
    const agGreen = mctx.createLinearGradient(0, h * 0.68, 0, h * 0.84);
    agGreen.addColorStop(0, "rgba(100, 132, 104, 0)");
    agGreen.addColorStop(0.5, "rgba(100, 132, 104, 0.022)");
    agGreen.addColorStop(1, "rgba(100, 132, 104, 0)");
    mctx.fillStyle = agGreen;
    mctx.fillRect(X0, h * 0.68, W2, h * 0.16);
    const agWarm = mctx.createLinearGradient(0, h * 0.85, 0, h * 1.02);
    agWarm.addColorStop(0, "rgba(146, 92, 54, 0)");
    agWarm.addColorStop(0.55, "rgba(146, 92, 54, 0.02)");
    agWarm.addColorStop(1, "rgba(146, 92, 54, 0)");
    mctx.fillStyle = agWarm;
    mctx.fillRect(X0, h * 0.85, W2, h * 0.17);

    // (anti-banding dither removed — it resampled into visible
    // scanlines and tile seams once the texture was scaled up)

    if (DEBUG_PERF) {
      console.debug(
        `[sky] milky way prerender ${(performance.now() - mwT0).toFixed(1)}ms`,
      );
    }
  }

  /* ── Band stars: the photograph shows a far denser stellar
        population inside and around the Milky Way, so extra stars
        are born in the band's own frame (same tilt), thinned inside
        the dust lanes and warmer near the galactic nucleus. They
        share the regular Path2D buckets, so they cost nothing extra
        per frame and sway with the band under the pendulum drift. ── */
  const cosA = Math.cos(ANG);
  const sinA = Math.sin(ANG);
  const nBand = Math.min(240, Math.max(130, Math.round((w * h) / 5200)));
  for (let i = 0; i < nBand; i++) {
    const u = (rand() * 2 - 1) * R * 0.95;
    const v = ((rand() + rand() + rand() - 1.5) / 1.5) * bandH * 0.3;
    // thin the population inside the dust lanes
    let swallowed = false;
    for (const l of lanes) {
      const d = Math.abs(
        -(u - l.cx) * Math.sin(l.ang) + (v - l.cy) * Math.cos(l.ang),
      );
      if (d < l.w * 0.5 && rand() < 0.6) {
        swallowed = true;
        break;
      }
    }
    if (swallowed) continue;
    const coreProx = clamp01(1 - Math.abs(u + R * 0.16) / (R * 0.55));
    const warm = rand() < 0.09 + 0.28 * coreProx;
    putStar(w / 2 + u * cosA - v * sinA, h / 2 + u * sinA + v * cosA, warm);
  }

  /* ── Constellations placed in sky coordinates. ── */
  const len = (a: { x: number; y: number }, b: { x: number; y: number }) =>
    Math.hypot(b.x - a.x, b.y - a.y);
  const s = Math.min(w, h);
  const placed: PlacedCon[] = CONSTELLATIONS.map((con) => {
    const cx = con.fx * w;
    const cy = con.fy * h;
    const k = con.scale * s;
    const pts = con.stars.map((st) => ({ x: cx + st.x * k, y: cy + st.y * k }));
    const edgeLens = con.edges.map(([a, b]) => len(pts[a], pts[b]));
    const extras = (con.extras ?? []).map((ex) => {
      const epts = ex.pts.map(([x, y]) => ({ x: cx + x * k, y: cy + y * k }));
      const elens: number[] = [];
      let total = 0;
      for (let i = 1; i < epts.length; i++) {
        const l = len(epts[i - 1], epts[i]);
        elens.push(l);
        total += l;
      }
      return { pts: epts, lens: elens, total };
    });
    return {
      con,
      pts,
      edgeLens,
      edgeTotal: edgeLens.reduce((a, b) => a + b, 0),
      extras,
    };
  });

  return {
    w,
    h,
    dpr,
    pole: { x: w * 0.5, y: h * 1.85 }, // south celestial pole, below the horizon
    starPaths,
    haloPath: haloPath,
    twinkles,
    milkyway: mw,
    mwRect: { x: X0, y: Y0, w: W2, h: H2 },
    placed,
  };
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (v: number) => v * v * (3 - 2 * v);
const mod = (a: number, n: number) => ((a % n) + n) % n;

export default function SkyCanvas({ quiet = false }: { quiet?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const small = window.matchMedia("(max-width: 640px)");
    const eligible = () => !reduced.matches && !small.matches;

    /* The fade lives on the .bg-space-field wrapper. Astro hydrates
       this island inside an <astro-island>, so climb to the wrapper
       explicitly. The HUD is a descendant of it too, so its opacity is
       nudged up by the inverse amount to stay exactly as legible. */
    const field =
      canvas.closest<HTMLElement>(".bg-space-field") ??
      (canvas.parentElement as HTMLElement | null);

    let sky: Sky | null = null;
    let raf = 0;
    let running = false;
    let startT = 0;
    let elapsed = 0;
    let lastRender = 0;
    let resizeTimer: ReturnType<typeof setTimeout> | undefined;

    /* Scroll state. Window scroll position is cached on the passive
       scroll event; the frame loop never reads layout. */
    let scrollTarget = Math.max(0, window.scrollY || 0);
    let scrollPos = scrollTarget;
    let lastFrameT = 0;
    let lastFade = -1;
    let moving = false;

    const onScroll = () => {
      scrollTarget = Math.max(0, window.scrollY || 0);
    };

    const render = () => {
      if (!sky) return;
      const { w, h, dpr, pole } = sky;
      // the sky sways around the south celestial pole like a slow
      // pendulum: always alive, never wandering far enough to lose
      // the Milky Way's diagonal composition
      const theta =
        DRIFT_AMPLITUDE * Math.sin((elapsed * 2 * Math.PI) / DRIFT_PERIOD);

      /* ── Scroll parallax ──────────────────────────────────────
         Pan is clamped well inside SKY_MARGIN (380px) and the zoom
         expands away from the centre, so the frozen prerender always
         covers the viewport. The fade starts on the hero and settles
         at ~0.48 once the reading sections arrive; quiet pages keep
         an almost-fixed sky that only darkens a touch. */
      const pan = Math.min(
        scrollPos * (quiet ? PAN_RATE_QUIET : PAN_RATE_FULL),
        Math.min(h * 0.3, SKY_MARGIN - 90),
      );
      const zoom =
        1 +
        (quiet ? ZOOM_QUIET : ZOOM_FULL) *
          smooth(clamp01(scrollPos / (h * 1.5)));

      if (field) {
        const f1 = smooth(clamp01(scrollPos / h));
        const f2 = smooth(clamp01((scrollPos - h) / h));
        const fade = quiet
          ? 1 - 0.12 * f1 - 0.03 * f2
          : 1 - 0.45 * f1 - 0.07 * f2;
        if (Math.abs(fade - lastFade) > 0.0015) {
          field.style.opacity = fade.toFixed(3);
          lastFade = fade;
        }
        const stillMoving = Math.abs(scrollTarget - scrollPos) > MOVE_EPSILON;
        if (stillMoving !== moving) {
          field.classList.toggle("is-parallaxing", stillMoving);
          moving = stillMoving;
        }
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // scroll parallax: content lags behind the page and opens up
      ctx.translate(0, -pan);
      if (zoom !== 1) {
        const cx = w * 0.5;
        const cy = h * 0.58;
        ctx.translate(cx, cy);
        ctx.scale(zoom, zoom);
        ctx.translate(-cx, -cy);
      }

      // the whole sky rotates around the south celestial pole
      ctx.save();
      ctx.translate(pole.x, pole.y);
      ctx.rotate(theta);
      ctx.translate(-pole.x, -pole.y);

      // milky way (prerendered texture — one drawImage per frame,
      // all the detail was paid for once at buildSky time). High
      // quality smoothing matters here: the texture is magnified
      // by the DPR on retina displays.
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(
        sky.milkyway,
        sky.mwRect.x,
        sky.mwRect.y,
        sky.mwRect.w,
        sky.mwRect.h,
      );

      // static field stars, batched fills
      for (const b of sky.starPaths) {
        ctx.globalAlpha = b.alpha;
        ctx.fillStyle = b.color;
        ctx.fill(b.path);
      }
      if (sky.haloPath) {
        ctx.globalAlpha = 0.05;
        ctx.fillStyle = "#bcd6ff";
        ctx.fill(sky.haloPath);
      }

      // twinkling stars — a soft breath, never a blink
      for (const t of sky.twinkles) {
        const a =
          t.base * (0.55 + 0.45 * Math.sin(elapsed * t.speed + t.phase));
        ctx.globalAlpha = a;
        ctx.fillStyle = t.color;
        ctx.beginPath();
        ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // constellations: member stars persist faintly; the FIGURE
      // traces itself in, holds, and dissolves on a staggered cycle.
      // On reading pages (`quiet`) the cycle is paused entirely.
      if (!quiet) {
        const placedList = sky.placed;
        let best: string | null = null;
        let bestScore = 0;
        placedList.forEach((pc, i) => {
          const local = mod(
            elapsed - (FIRST_DELAY + (i * CYCLE) / placedList.length),
            CYCLE,
          );
          if (local > SHOW) return;
          const aIn = smooth(clamp01(local / FADE_IN));
          const aOut = smooth(clamp01((SHOW - local) / FADE_OUT));
          const a = aIn * aOut;
          if (a < 0.02) return;

          // member stars (always faintly there, brighter while revealed)
          for (let si = 0; si < pc.pts.length; si++) {
            const st = pc.con.stars[si];
            const p = pc.pts[si];

            // α Ori Betelgeuse — the user's namesake star: a variable
            // red supergiant, drawn warmer, slightly larger, and
            // breathing on a very slow ~11s cycle (never a blink).
            // It stays faintly alive even while Orion sleeps.
            if (st.name === "Betelgeuse") {
              const breath = 0.5 + 0.5 * Math.sin((elapsed * Math.PI * 2) / 11);
              const glowR = st.m * (4.6 + 1.4 * breath);
              const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
              g.addColorStop(
                0,
                `rgba(255, 138, 92, ${(0.16 + 0.22 * a) * (0.7 + 0.3 * breath)})`,
              );
              g.addColorStop(0.45, "rgba(255, 120, 70, 0.07)");
              g.addColorStop(1, "rgba(255, 120, 70, 0)");
              ctx.globalAlpha = 1;
              ctx.fillStyle = g;
              ctx.beginPath();
              ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
              ctx.fill();
              ctx.globalAlpha = (0.22 + 0.6 * a) * (0.8 + 0.2 * breath);
              ctx.fillStyle = "#ff8a5c";
              ctx.beginPath();
              ctx.arc(
                p.x,
                p.y,
                st.m * 1.35 * (0.94 + 0.06 * breath),
                0,
                Math.PI * 2,
              );
              ctx.fill();
              continue;
            }

            ctx.globalAlpha = 0.12 + 0.45 * a;
            ctx.fillStyle = st.warm ? "#ffc9a0" : "#d7e6ff";
            ctx.beginPath();
            ctx.arc(p.x, p.y, st.m, 0, Math.PI * 2);
            ctx.fill();
            if (st.m >= 1.8) {
              ctx.globalAlpha = 0.09 * a;
              ctx.beginPath();
              ctx.arc(p.x, p.y, st.m * 3, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // the figure: progressive stroke, Stellarium-style
          const p = clamp01((local - TRACE_DELAY) / TRACE_DUR);
          if (p > 0) {
            ctx.strokeStyle = "#9bd7ff";
            ctx.lineWidth = 1;
            ctx.globalAlpha = 0.28 * a;
            let budget = p * pc.edgeTotal;
            for (let ei = 0; ei < pc.con.edges.length && budget > 0; ei++) {
              const [ia, ib] = pc.con.edges[ei];
              const l = pc.edgeLens[ei];
              const A = pc.pts[ia];
              const B = pc.pts[ib];
              const f = Math.min(1, budget / l);
              if (f <= 0) break;
              ctx.beginPath();
              ctx.moveTo(A.x, A.y);
              ctx.lineTo(A.x + (B.x - A.x) * f, A.y + (B.y - A.y) * f);
              ctx.stroke();
              budget -= l * f;
            }
            // very faint optional artistic strokes (Orion's club & shield)
            for (const ex of pc.extras) {
              if (ex.total <= 0) continue;
              ctx.globalAlpha = 0.2 * a;
              ctx.setLineDash([2, 6]);
              let b2 = p * ex.total;
              for (let i2 = 1; i2 < ex.pts.length && b2 > 0; i2++) {
                const A = ex.pts[i2 - 1];
                const B = ex.pts[i2];
                const f = Math.min(1, b2 / ex.lens[i2 - 1]);
                if (f <= 0) break;
                ctx.beginPath();
                ctx.moveTo(A.x, A.y);
                ctx.lineTo(A.x + (B.x - A.x) * f, A.y + (B.y - A.y) * f);
                ctx.stroke();
                b2 -= ex.lens[i2 - 1] * f;
              }
              ctx.setLineDash([]);
            }
          }

          // HUD: report whichever figure is currently being traced
          if (local > TRACE_DELAY && local < SHOW - FADE_OUT + 2) {
            const score =
              a * (1 - Math.abs(local - (TRACE_DELAY + TRACE_DUR)) / SHOW);
            if (score > bestScore) {
              bestScore = score;
              best = pc.con.hud ?? pc.con.label;
            }
          }
        });
      } else {
      }

      ctx.restore();
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastRender < FRAME_MS - 1) return; // ~30fps cap
      elapsed = (now - startT) / 1000;
      lastRender = now - ((now - lastRender) % FRAME_MS);
      // damped chase — the sky follows the scroll with a little
      // inertia instead of snapping. dt is clamped so a hidden tab
      // never produces a jump when it resumes.
      const dt = lastFrameT ? Math.min(64, now - lastFrameT) : FRAME_MS;
      lastFrameT = now;
      const k = 1 - Math.exp(-dt / PARALLAX_LERP_MS);
      scrollPos += (scrollTarget - scrollPos) * k;
      if (Math.abs(scrollTarget - scrollPos) < 0.35) scrollPos = scrollTarget;
      render();
    };

    const start = () => {
      if (running) return;
      running = true;
      startT = performance.now() - elapsed * 1000;
      lastRender = 0;
      raf = requestAnimationFrame(loop);
      document.body.classList.add("sky-canvas-live");
    };

    const stop = () => {
      if (!running) return;
      running = false;
      lastFrameT = 0;
      cancelAnimationFrame(raf);
      document.body.classList.remove("sky-canvas-live");
    };

    /* Hand the wrapper back to its resting state. On small screens the
       static-SVG script is the owner of this style, so we leave it
       alone there and only reset when motion is being disabled. */
    const resetField = () => {
      if (!field) return;
      field.classList.remove("is-parallaxing");
      moving = false;
      field.style.opacity = "1";
      lastFade = -1;
    };

    const resize = (rebuild: boolean) => {
      if (!eligible()) {
        stop();
        if (!small.matches) resetField(); // reduced motion on desktop
        return;
      }
      const w = Math.max(320, window.innerWidth);
      const h = Math.max(320, window.innerHeight);
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (rebuild || !sky || sky.w !== w || sky.h !== h || sky.dpr !== dpr) {
        sky = buildSky(w, h, dpr);
      }
      start();
    };

    const onResize = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => resize(true), 180);
    };

    const onVisibility = () => {
      if (document.hidden) {
        // freeze the clock while hidden; resume exactly where it left
        cancelAnimationFrame(raf);
        running = false;
        lastFrameT = 0;
      } else if (sky) {
        start();
      }
    };

    resize(false);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("resize", onResize);
    // the scroll listener only caches window.scrollY; no layout read
    // happens in the frame loop
    window.addEventListener("scroll", onScroll, { passive: true });
    // re-evaluate if the motion preference changes mid-session
    reduced.addEventListener?.("change", onResize);
    small.addEventListener?.("change", onResize);

    /* The NASA strip loads after the first paint. When it arrives we
       rebuild the pre-rendered sky once, so the real star clouds sit
       under the dust/grain layers; a failure simply leaves the
       procedural band untouched. Quiet reading pages skip the download
       altogether: the band there is a faint atmospheric hint. */
    let disposed = false;
    if (!quiet) {
      loadNasaBand().then((img) => {
        if (!img || disposed || !sky || !eligible()) return;
        sky = buildSky(sky.w, sky.h, sky.dpr);
        render();
      });
    }

    return () => {
      disposed = true;
      clearTimeout(resizeTimer);
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onScroll);
      reduced.removeEventListener?.("change", onResize);
      small.removeEventListener?.("change", onResize);
      document.body.classList.remove("sky-canvas-live");
      resetField();
      running = false;
    };
  }, [quiet]);

  return (
    <>
      <canvas ref={canvasRef} className="sky-canvas" aria-hidden="true" />
    </>
  );
}
