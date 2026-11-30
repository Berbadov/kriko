/**
 * The agent's thought orb, as geometry.
 *
 * A dotted ball of light that says what the agent is doing: a calm ring while
 * it waits, a turning sphere while it thinks, a scanned globe while it reads
 * sources, a moving sash while it writes, a pulse in amber when it fails.
 *
 * This is a native reading of Libraries.dev's Thinking Orbs
 * (https://libraries.dev/orbs, MIT, Jakub Antalik). The web library paints a
 * 2D canvas frame by frame from a large engine. Here the same idea is reduced
 * to one frame function that returns four depth bins of points, small enough
 * to run inside a Reanimated worklet on the UI thread: no state, no Skia
 * objects, no per-frame React work. The component
 * (`components/AgentOrb.tsx`) draws the bins as four stroked point clouds.
 *
 * Coordinates are in the orb's own box: a `size` point square, centre
 * `size / 2`, sphere radius `size * 0.4`, so no dot ever touches the edge.
 *
 * `t` is seconds. Every movement is continuous in `t`, so pausing and
 * resuming needs no bookkeeping: stop advancing the clock, keep the frame.
 */

import type { StepEventKind } from './types';
import type { StageKey } from './stages';

export type AgentOrbState = 'idle' | 'thinking' | 'searching' | 'answering' | 'listening' | 'error';

export type OrbPoint = { x: number; y: number };

/** Far to near, then the few dots that carry the state's own highlight. */
export type OrbBins = [OrbPoint[], OrbPoint[], OrbPoint[], OrbPoint[]];

/** The still frame every state shows under reduced motion, as the web does. */
export const ORB_STILL_T = 0.6;

const TAU = Math.PI * 2;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * Which orb a turn's stage wears. Searching and reading are both "looking
 * through sources"; writing is the answer arriving.
 */
export function orbStateForStage(stage: StageKey, failed = false): AgentOrbState {
  if (failed) return 'error';
  if (stage === 'write') return 'answering';
  if (stage === 'search' || stage === 'read') return 'searching';
  return 'thinking';
}

/** The orb for the step log's newest row. */
export function orbStateForStep(kind: StepEventKind, running: boolean): AgentOrbState {
  if (!running) return 'idle';
  if (kind === 'error') return 'error';
  if (kind === 'search' || kind === 'read' || kind === 'open') return 'searching';
  return 'thinking';
}

/**
 * One frame, as four bins of points.
 *
 * Runs on the UI thread from `AgentOrb`'s frame callback. Everything it needs
 * is an argument: the same call on the JS thread gives the still frame.
 */
export function orbBins(
  state: AgentOrbState,
  t: number,
  size: number,
  amplitude = 0,
): OrbBins {
  'worklet';
  const bins: OrbBins = [[], [], [], []];
  const half = size / 2;
  const radius = size * 0.4;

  /** Put a projected dot in the bin its depth earns. */
  const put = (x: number, y: number, depth: number, accent = false) => {
    if (accent) bins[3].push({ x, y });
    else if (depth > 0.64) bins[2].push({ x, y });
    else if (depth > 0.32) bins[1].push({ x, y });
    else bins[0].push({ x, y });
  };

  /** Yaw about Y, then tilt about X, then orthographic projection. */
  const project = (
    x: number,
    y: number,
    z: number,
    cy: number,
    sy: number,
    ct: number,
    st: number,
    accent = false,
    dim = 1,
  ) => {
    const x1 = x * cy + z * sy;
    const z1 = -x * sy + z * cy;
    const y2 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    put(half + x1 * radius, half + y2 * radius, ((z2 + 1) / 2) * dim, accent);
  };

  if (state === 'idle') {
    // Two face-on rings, the outer one drifting, breathing a little.
    const breathe = 1 + 0.035 * Math.sin(t * 0.9);
    for (let ring = 0; ring < 2; ring++) {
      const count = ring === 0 ? 30 : 18;
      const r = (ring === 0 ? 0.86 : 0.54) * breathe;
      const spin = t * (ring === 0 ? 0.22 : -0.3);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + spin;
        const x = Math.cos(a) * r;
        const z = Math.sin(a);
        const y = Math.sin(a) * r * 0.55;
        put(half + x * radius, half + y * radius, (z + 1) / 2, ring === 1 && i % 6 === 0);
      }
    }
    return bins;
  }

  if (state === 'error') {
    // Amber: two rings drawing in and brightening together, once every few
    // seconds. A slow signal, never a flash.
    const pulse = 0.5 + 0.5 * Math.cos(t * 1.9);
    for (let ring = 0; ring < 2; ring++) {
      const count = ring === 0 ? 24 : 12;
      const r = (ring === 0 ? 0.84 : 0.46) * (0.9 + 0.1 * pulse);
      const spin = t * (ring === 0 ? 0.35 : -0.5);
      for (let i = 0; i < count; i++) {
        const a = (i / count) * TAU + spin;
        const x = Math.cos(a) * r;
        const z = Math.sin(a);
        const y = Math.sin(a) * r;
        put(half + x * radius, half + y * radius, (z + 1) / 2, ring === 1);
      }
    }
    return bins;
  }

  // The four working states share one dotted sphere, each moving it its own way.
  const yaw =
    state === 'searching' ? t * 0.5 : state === 'answering' ? t * 0.45 : state === 'listening' ? t * 0.22 : t * 0.55;
  const tilt =
    state === 'searching'
      ? 0.42
      : state === 'answering'
        ? 0.3 + 0.05 * Math.sin(t * 0.5)
        : state === 'listening'
          ? 0.36
          : 0.34 + 0.07 * Math.sin(t * 0.45);
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);

  if (state === 'searching') {
    // A scan meridian sweeps the globe; the dots it crosses light up and swell.
    const scan = t * 1.7;
    const n = 88;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * GOLDEN;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y2 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      const lon = Math.atan2(z1, x1);
      const d = Math.atan2(Math.sin(lon - scan), Math.cos(lon - scan));
      const boost = Math.exp(-(d * d) / 0.3) * Math.max(0, z2);
      put(half + x1 * radius, half + y2 * radius, (z2 + 1) / 2, boost > 0.3);
    }
    // The meridian itself, so the sweep reads even between grid dots. Its
    // world longitude carries the yaw, so on screen it sits at `scan`.
    const meridian = 12;
    for (let i = 0; i < meridian; i++) {
      const lat = -Math.PI / 2 + (i / (meridian - 1)) * Math.PI;
      const x = Math.cos(lat) * Math.cos(scan + yaw);
      const z = Math.cos(lat) * Math.sin(scan + yaw);
      const y = Math.sin(lat);
      const x1 = x * cy + z * sy;
      const z1 = -x * sy + z * cy;
      const y2 = y * ct - z1 * st;
      const z2 = y * st + z1 * ct;
      if (z2 > 0) put(half + x1 * radius, half + y2 * radius, (z2 + 1) / 2, true);
    }
    return bins;
  }

  if (state === 'answering') {
    // A dim body of dots under two sashes that undulate as the answer is made.
    const n = 56;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * GOLDEN;
      project(Math.cos(a) * r, y, Math.sin(a) * r, cy, sy, ct, st, false, 0.55);
    }
    for (let band = 0; band < 2; band++) {
      const count = 24;
      const phase = t * (1.3 + band * 0.2);
      const offset = band * 0.2 - 0.1;
      for (let i = 0; i < count; i++) {
        const u = (i / (count - 1)) * 2 - 1;
        const x = offset + 0.42 * Math.sin(u * 3.2 + phase);
        const y = u * 0.8;
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y));
        project(x, y, z, cy, sy, ct, st, true);
      }
    }
    return bins;
  }

  if (state === 'listening') {
    // Latitude rings roll like a waveform; the reader's voice sets how far.
    const amp = Math.max(0, Math.min(1, amplitude));
    const n = 76;
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / (n - 1)) * 2;
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * GOLDEN;
      const lat = Math.asin(Math.max(-1, Math.min(1, y)));
      const wave = Math.sin(lat * 5 + t * 2.2);
      const swell = 1 + (0.03 + 0.2 * amp) * wave + 0.018 * Math.sin(t * 1.3);
      const x = Math.cos(a) * r * swell;
      const z = Math.sin(a) * r * swell;
      const y2 = y * swell;
      const z1 = -x * sy + z * cy;
      const z2 = y2 * st + z1 * ct;
      // Every other crest dot carries the highlight, so a loud wave shows.
      project(x, y2, z, cy, sy, ct, st, amp > 0.1 && wave > 0.45 && z2 > 0 && i % 2 === 0);
    }
    return bins;
  }

  // Thinking: a turning sphere with three bright particles on tilted orbits.
  const n = 78;
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * GOLDEN;
    project(Math.cos(a) * r, y, Math.sin(a) * r, cy, sy, ct, st);
  }
  for (let k = 0; k < 3; k++) {
    const a = t * (0.85 + k * 0.16) + k * 2.1;
    const orbitTilt = 0.45 + k * 0.5;
    const x = Math.cos(a);
    const z = Math.sin(a);
    const oy = -z * Math.sin(orbitTilt);
    const oz = z * Math.cos(orbitTilt);
    const ox = x * cy + oz * sy;
    const oz2 = -x * sy + oz * cy;
    put(half + ox * radius * 0.98, half + oy * radius * 0.98, (oz2 + 1) / 2, true);
  }
  return bins;
}
