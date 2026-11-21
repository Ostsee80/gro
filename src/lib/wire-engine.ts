/**
 * Werkzeugbahn und Zeitplan der Drahterodier-Animation im Hero (ohne DOM).
 * Einheiten: 5 Einheiten = 1 mm, Zeichenfläche 600 × 600, Y zeigt nach unten.
 *
 * Ablauf wie an der Maschine: Startloch → Draht einfädeln → senkrecht anfahren → schneiden →
 * Draht trennen → Eilgang. Erst Innenkontur (Sechskant), dann Außenkontur (Zahnrad).
 */
export type Pt = [number, number];
interface Prim { len: number; from: Pt; to: Pt; at: (u: number) => Pt; d: string }
export interface WireState {
  name: string; u: number; pos: Pt; s1: number; s2: number; spark: boolean; pulse: number;
  trail: { from: Pt; to: Pt } | null; fill: number; fade: number; status: string;
}

export const CX = 300, CY = 300, R_OUT = 210, R_IN = 182, N = 14, STEP = (2 * Math.PI) / N;
const HEX_AF = 64;                              // halbe Schlüsselweite → SW = 2·64/5 = 25,6 mm
const HEX_R = HEX_AF / Math.cos(Math.PI / 6);   // Eckenradius
const f = (v: number) => +v.toFixed(2);
const polar = (r: number, a: number): Pt => [CX + r * Math.cos(a), CY + r * Math.sin(a)];

function line(p: Pt, q: Pt): Prim {
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
  return { len, from: p, to: q,
    at: (u: number): Pt => [p[0] + ((q[0] - p[0]) * u) / len, p[1] + ((q[1] - p[1]) * u) / len],
    d: `L${f(q[0])} ${f(q[1])}` };
}
function arc(r: number, a0: number, a1: number): Prim {            // im Uhrzeigersinn um die Mitte
  const len = r * (a1 - a0), q = polar(r, a1);
  return { len, from: polar(r, a0), to: q,
    at: (u: number) => polar(r, a0 + u / r),
    d: `A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${f(q[0])} ${f(q[1])}` };
}
const pathD = (start: Pt, prims: Prim[]) => `M${f(start[0])} ${f(start[1])} ` + prims.map((p: Prim) => p.d).join(' ');

/* Zahnrad: Startloch oben außen → senkrecht in die Zahnlücke → Kontur im Uhrzeigersinn.
   Symmetrisch zur Senkrechten, Zahnfuß und -kopf als echte Kreisbögen. */
function gearPath() {
  const B = [CX, CY - R_IN - 60], P0 = polar(R_IN, -Math.PI / 2);
  const prims: Prim[] = [line(B, P0)];
  let cur = -Math.PI / 2;
  for (let i = 0; i < N; i++) {
    const tc = -Math.PI / 2 + (i + 0.5) * STEP;
    const rl = tc - 0.28 * STEP, tl = tc - 0.16 * STEP, tr = tc + 0.16 * STEP, rr = tc + 0.28 * STEP;
    prims.push(arc(R_IN, cur, rl));
    prims.push(line(polar(R_IN, rl), polar(R_OUT, tl)));
    prims.push(arc(R_OUT, tl, tr));
    prims.push(line(polar(R_OUT, tr), polar(R_IN, rr)));
    cur = rr;
  }
  prims.push(arc(R_IN, cur, -Math.PI / 2 + 2 * Math.PI));
  return { start: B, prims, d: pathD(B, prims), contour: pathD(P0, prims.slice(1)) + 'Z' };
}

/* Sechskant: Startloch in der Mitte → senkrecht auf die Mitte der rechten Fläche → Kontur. */
function hexPath() {
  const A = [CX, CY], E = [CX + HEX_AF, CY];
  const prims: Prim[] = [line(A, E)];
  let prev: Pt = E;
  for (const deg of [30, 90, 150, 210, 270, 330]) {
    const q = polar(HEX_R, (deg * Math.PI) / 180);
    prims.push(line(prev, q)); prev = q;
  }
  prims.push(line(prev, E));
  return { start: A, prims, d: pathD(A, prims), contour: pathD(E, prims.slice(1)) + 'Z' };
}

/* Zeit ↔ Bahnlänge: Vorschub langsamer an Ecken, sanftes Anfahren/Auslaufen */
function profile(prims: Prim[], o: { vmax: number; kmin: number; ramp: number; ease: number }) {
  let L = 0; const cum: number[] = [0];
  prims.forEach((p: Prim) => { L += p.len; cum.push(L); });
  const ds = 0.5, n = Math.ceil(L / ds), S: number[] = [0], T: number[] = [0];
  const ss = (x: number) => x * x * (3 - 2 * x);
  for (let i = 1; i <= n; i++) {
    const s = Math.min(L, i * ds), sm = (S[i - 1] + s) / 2;
    let dc = Infinity; for (const c of cum) dc = Math.min(dc, Math.abs(sm - c));
    const kc = o.kmin + (1 - o.kmin) * ss(Math.min(dc / o.ramp, 1));
    const ke = 0.1 + 0.9 * ss(Math.min(Math.min(sm, L - sm) / o.ease, 1));
    S.push(s); T.push(T[i - 1] + ((s - S[i - 1]) / (o.vmax * Math.min(kc, ke))) * 1000);
  }
  const D = T[T.length - 1];
  function sAt(t: number) {
    if (t <= 0) return 0; if (t >= D) return L;
    let lo = 0, hi = T.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; (T[m] <= t ? (lo = m) : (hi = m)); }
    return S[lo] + ((S[hi] - S[lo]) * (t - T[lo])) / (T[hi] - T[lo] || 1);
  }
  function at(s: number): Pt {
    let i = 0; while (i < prims.length - 1 && s > cum[i + 1]) i++;
    return prims[i].at(Math.max(0, Math.min(prims[i].len, s - cum[i])));
  }
  return { L, D, sAt, at };
}

const easeIO = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const lerp = (p: Pt, q: Pt, e: number): Pt => [p[0] + (q[0] - p[0]) * e, p[1] + (q[1] - p[1]) * e];

export function build(opt?: Partial<{ vmax: number; kmin: number; ramp: number; ease: number }>) {
  const o = Object.assign({ vmax: 420, kmin: 0.45, ramp: 12, ease: 40 }, opt);
  const gear = gearPath(), hex = hexPath();
  const pg = profile(gear.prims, o), ph = profile(hex.prims, o);
  const A = hex.start, B = gear.start;
  const E = hex.prims[hex.prims.length - 1].to, P0 = gear.prims[gear.prims.length - 1].to;
  const seq: [string, number][] = [['idle', 600], ['thread1', 800], ['cut1', ph.D], ['trenn1', 450], ['rapid1', 1000],
    ['thread2', 800], ['cut2', pg.D], ['trenn2', 450], ['fertig', 1300], ['home', 1100]];
  const cycle = seq.reduce((a, s) => a + s[1], 0);

  function state(tms: number): WireState {
    let t = ((tms % cycle) + cycle) % cycle, name = 'idle', u = 0;
    for (const [n, d] of seq) { if (t < d) { name = n; u = t / d; break; } t -= d; }
    const st: WireState = { name, u, pos: A, s1: 0, s2: 0, spark: false, pulse: 0, trail: null, fill: 0, fade: 1, status: 'BEREIT' };
    const L1 = ph.L, L2 = pg.L;
    switch (name) {
      case 'thread1': st.pulse = u; st.status = 'FÄDELN'; break;
      case 'cut1': st.s1 = ph.sAt(u * ph.D); st.pos = ph.at(st.s1); st.spark = true; st.status = 'EDM'; break;
      case 'trenn1': st.s1 = L1; st.pos = E; st.status = 'TRENNEN'; break;
      case 'rapid1': st.s1 = L1; st.pos = lerp(E, B, easeIO(u)); st.trail = { from: E, to: st.pos }; st.status = 'EILGANG'; break;
      case 'thread2': st.s1 = L1; st.pos = B; st.pulse = u; st.status = 'FÄDELN'; break;
      case 'cut2': st.s1 = L1; st.s2 = pg.sAt(u * pg.D); st.pos = pg.at(st.s2); st.spark = true; st.status = 'EDM'; break;
      case 'trenn2': st.s1 = L1; st.s2 = L2; st.pos = P0; st.status = 'TRENNEN'; break;
      case 'fertig': st.s1 = L1; st.s2 = L2; st.pos = P0; st.fill = easeIO(u); st.status = 'FERTIG'; break;
      case 'home': st.s1 = L1; st.s2 = L2; st.fill = 1; st.fade = 1 - easeIO(u);
        st.pos = lerp(P0, A, easeIO(u)); st.trail = { from: P0, to: st.pos }; st.status = 'EILGANG'; break;
    }
    return st;
  }
  return { gear, hex, L1: ph.L, L2: pg.L, D1: ph.D, D2: pg.D, cycle, seq, state, A, B, E, P0 };
}
