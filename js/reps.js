// Counting exercise reps from body points. No camera or screen code here, so it can be tested on its own.
// A frame is { l, w, ratio }: 33 points on the picture (0 to 1), the same points in meters, and picture width / height.
// A rep is a joint angle that goes past "deep" and comes back past "open".

const NOSE = 0, SIDES = { left: { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 }, right: { s: 12, e: 14, w: 16, h: 24, k: 26, a: 28 } };
const deg = (r) => (r * 180) / Math.PI;
/** Angle at b, in degrees. */
export function angle(a, b, c) {
  const u = [a.x - b.x, a.y - b.y, a.z - b.z], v = [c.x - b.x, c.y - b.y, c.z - b.z];
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2], len = Math.hypot(...u) * Math.hypot(...v);
  return len ? deg(Math.acos(Math.max(-1, Math.min(1, dot / len)))) : 180;
}
const seen = (f, ids) => Math.min(...ids.map((i) => f.l[i].visibility ?? 1));
/** The side of the body the camera sees best. */
const bestSide = (f, joints) => (seen(f, joints.map((j) => SIDES.left[j])) >= seen(f, joints.map((j) => SIDES.right[j])) ? "left" : "right");
/** How far the body leans from standing straight, on the picture: 0 is upright, 90 is lying flat. */
function lean(f) {
  const s = mid(f.l[11], f.l[12]), h = mid(f.l[23], f.l[24]);
  return deg(Math.atan2(Math.abs(s.x - h.x) * f.ratio, Math.abs(s.y - h.y)));
}
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: ((a.z || 0) + (b.z || 0)) / 2 });
const elbow = (f, side) => { const p = SIDES[side]; return angle(f.w[p.s], f.w[p.e], f.w[p.w]); };
const knee = (f, side) => { const p = SIDES[side]; return angle(f.w[p.h], f.w[p.k], f.w[p.a]); };

/**
 * need: joints that must be in view. arms: each arm counts by itself (so left, right, left works).
 * open / deep: the angles of the two ends of a rep. ready: posture that must be true, or a hint to fix it.
 */
export const MOVES = {
  squat: { name: "Squats", gear: "Body weight, dumbbells or band", place: "Phone at knee to waist height, 2 meters away. Turn your body a little to the side.", need: ["s", "h", "k", "a"], open: 155, deep: 105, short: "Go lower",
    value: (f, side) => knee(f, side), ready: (f) => (lean(f) > 60 ? "Stand up to start" : "") },
  pushup: { name: "Push-ups", gear: "Body weight", place: "Phone on the floor, seeing you from the side, turned sideways if you don't fit.", need: ["s", "e", "w", "h"], floor: true, open: 148, deep: 100, short: "Chest lower",
    value: (f, side) => elbow(f, side), ready: (f) => (lean(f) < 50 ? "Get into push-up position" : "") },
  plank: { name: "Plank", gear: "Body weight", place: "Phone on the floor, seeing you from the side, turned sideways if you don't fit.", need: ["s", "e", "h", "k"], floor: true, hold: true,
    ready: (f, side) => { const p = SIDES[side]; return lean(f) < 55 ? "Get into plank position" : f.l[p.e].y < f.l[p.s].y ? "Put your arms under your shoulders" : angle(f.w[p.s], f.w[p.h], f.w[p.k]) < 148 ? "Straighten your hips" : ""; } },
  curl: { name: "Bicep curls", gear: "Dumbbells or band", place: "Phone at waist height, in front of you or a little to the side.", need: ["s", "e", "w", "h"], arms: true, open: 140, deep: 65, short: "Curl all the way up",
    value: elbow, ready: (f, side) => { const p = SIDES[side], arm = angle(f.w[p.h], f.w[p.s], f.w[p.e]); return lean(f) > 40 ? "Stand up straight" : arm > 65 ? "Keep your elbow by your side" : ""; } },
  press: { name: "Shoulder press", gear: "Dumbbells or band", place: "Phone at waist height, in front of you. Leave room above your head.", need: ["s", "e", "w", "h"], arms: true, up: true, open: 145, deep: 100, short: "Press all the way up",
    value: elbow, ready: (f, side) => { const p = SIDES[side]; return lean(f) > 40 ? "Stand up straight" : f.l[p.w].y > f.l[p.s].y + 0.06 ? "Lift your hands to your shoulders" : ""; }, top: (f, side) => f.l[SIDES[side].w].y < f.l[NOSE].y },
  row: { name: "Bent-over rows", gear: "Dumbbells or band", place: "Phone at waist height, seeing you from the side.", need: ["s", "e", "w", "h"], arms: true, open: 145, deep: 105, short: "Pull your elbow higher",
    value: elbow, ready: (f) => (lean(f) < 22 ? "Lean forward from your hips" : "") },
};

/** Which joints are missing from the picture, or "" when everything needed is in view. */
export function inView(move, f) {
  if (!f || !f.l) return "Step into the picture";
  const side = bestSide(f, move.need), ids = move.need.map((j) => SIDES[side][j]);
  const out = ids.filter((i) => { const p = f.l[i]; return p.x < -0.01 || p.x > 1.01 || p.y < -0.01 || p.y > 1.01 || (p.visibility ?? 1) < 0.5; });
  if (!out.length) return "";
  if (out.length === ids.length) return "Step into the picture";
  if (out.some((i) => i >= 25)) return "Step back so your legs fit";
  return "Move so your whole upper body fits";
}

/** Counts one set. Feed it frames with their time in ms. */
export class Counter {
  constructor(id) { this.move = MOVES[id]; this.count = 0; this.held = 0; this.hint = ""; this.arm = { left: this.fresh(), right: this.fresh() }; this.last = 0; this.lastRep = -1e9; this.bad = 0; }
  fresh() { return { v: null, at: null, far: null, since: 0 }; }

  /** Returns "rep", "short" (not a full rep) or "". */
  push(f, t) {
    const m = this.move, gap = Math.min(400, this.last ? t - this.last : 0);
    this.last = t;
    const lost = inView(m, f);
    if (lost) { this.hint = lost; return ""; }
    if (m.hold) {
      const wrong = m.ready(f, bestSide(f, m.need));
      // a single shaky frame doesn't stop the clock
      this.bad = wrong ? this.bad + gap : 0;
      this.hint = this.bad > 300 ? wrong : "";
      if (this.bad <= 300) this.held += gap;
      const s = Math.floor(this.held / 1000);
      if (s > this.count) { this.count = s; return "rep"; }
      return "";
    }
    let out = "";
    const best = bestSide(f, m.need), sides = m.arms ? ["left", "right"].filter((s) => seen(f, m.need.map((j) => SIDES[s][j])) > 0.5) : [best];
    const hints = [];
    for (const side of sides) {
      const a = m.arms ? this.arm[side] : this.arm.left; // legs and push-ups: both sides move together, so follow one count
      const raw = m.value(f, side), wrong = m.ready(f, side);
      a.v = a.v === null ? raw : a.v + (raw - a.v) * (1 - Math.exp(-Math.max(gap, 16) / 70)); // smooth out jitter
      if (wrong) { hints.push(wrong); if ((a.wrong = (a.wrong || 0) + gap) > 500) { a.at = null; a.far = null; } continue; }
      a.wrong = 0;
      const r = this.step(a, m, f, side, t);
      if (r) out = r === "rep" || !out ? r : out;
    }
    if (hints.length === sides.length) this.hint = hints[0];
    else if (out === "short") this.hint = m.short;
    else if (out === "rep" || t - this.lastRep > 2500 || this.hint !== m.short) this.hint = "";
    return out;
  }

  step(a, m, f, side, t) {
    // start end and far end of the rep. A press starts bent and ends straight, the rest start straight.
    const isStart = m.up ? a.v <= m.deep : a.v >= m.open;
    const isEnd = m.up ? a.v >= m.open && m.top(f, side) : a.v <= m.deep;
    if (a.at === null) { if (isStart) { a.at = "start"; a.since = t; a.far = a.v; } return ""; }
    if (a.at === "start") {
      a.far = m.up ? Math.max(a.far, a.v) : Math.min(a.far, a.v);
      if (isEnd) { a.at = "end"; if (m.up) return this.rep(a, t); return ""; }
      if (isStart) {
        const tried = (m.up ? a.far - m.deep : m.open - a.far) > (m.open - m.deep) * 0.5;
        a.far = a.v;
        if (tried && t - this.lastRep > 600) { this.lastRep = t; return "short"; }
      }
      return "";
    }
    if (isStart) { a.at = "start"; a.far = a.v; if (!m.up) return this.rep(a, t); }
    return "";
  }
  rep(a, t) {
    const quick = t - a.since < 450, together = t - this.lastRep < 600; // too fast to be real, or both arms at once
    a.since = t;
    if (quick || together) return "";
    this.lastRep = t;
    this.count++;
    return "rep";
  }
}

// ---------- proving it is live ----------

/** Arm signals you can see from across the room. */
export const SIGNALS = {
  left: ["Raise your left hand", (f) => up(f, "left") && !up(f, "right")],
  right: ["Raise your right hand", (f) => up(f, "right") && !up(f, "left")],
  both: ["Raise both hands", (f) => up(f, "left") && up(f, "right")],
};
const up = (f, side) => (f.l[SIDES[side].w].visibility ?? 1) > 0.5 && f.l[SIDES[side].w].y < f.l[NOSE].y;
export const armsDown = (f) => !up(f, "left") && !up(f, "right");
/** Two different random signals, in order. */
export function pickSignals(rand = Math.random) {
  const k = Object.keys(SIGNALS), a = Math.floor(rand() * 3), b = (a + 1 + Math.floor(rand() * 2)) % 3;
  return [k[a], k[b]];
}

/** How many of the four fingers are straight, and whether the thumb is out. w = 21 hand points in meters. */
export function fingers(w) {
  if (!w) return null;
  const far = (i) => Math.hypot(w[i].x - w[0].x, w[i].y - w[0].y, w[i].z - w[0].z);
  const straight = [[5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]].filter(([a, b, c, d]) => angle(w[a], w[b], w[d]) > 145 && far(d) > far(b) * 1.12).length;
  const thumb = angle(w[2], w[3], w[4]) > 150 && Math.hypot(w[4].x - w[5].x, w[4].y - w[5].y, w[4].z - w[5].z) > 0.045;
  return { straight, thumb };
}
export const showsFingers = (w, n) => { const f = fingers(w); return !!f && (f.straight === n || f.straight + (f.thumb ? 1 : 0) === n); };

// ---------- workouts ----------

export const STARTER = { rest: 45, items: [{ id: "squat", reps: 10, sets: 2 }, { id: "pushup", reps: 8, sets: 2 }, { id: "plank", reps: 20, sets: 2 }] };
/** What each size asks for: everything, one set of each, or one short set of the first exercise. */
export function setsFor(workout, size) {
  const items = workout.items.filter((x) => MOVES[x.id]);
  if (size === "M") { const x = items[0]; return x ? [{ ...x, reps: Math.min(x.reps, 10), set: 1, of: 1 }] : []; }
  return items.flatMap((x) => { const of = size === "S" ? 1 : x.sets; return [...Array(of)].map((_, i) => ({ ...x, set: i + 1, of })); });
}
export const amount = (x) => (MOVES[x.id].hold ? `${x.reps} sec` : `${x.reps} reps`);
