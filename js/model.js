// App state, starter data and all scheduling logic.
// Everything here is plain data so it can move to Supabase later
// (each record already has an id; a user_id gets added on sync).

import { db } from "./db.js";

export const AREAS = {
  mind: { label: "Mind", color: "#5b5bd6" },
  body: { label: "Body", color: "#e8772e" },
  hygiene: { label: "Hygiene", color: "#1aa0c4" },
  home: { label: "Room & Home", color: "#8a6a4f" },
  nutrition: { label: "Nutrition", color: "#2f9e5b" },
  social: { label: "Social", color: "#d6457a" },
  rest: { label: "Rest", color: "#7d55c7" },
  work: { label: "Skills & Work", color: "#3d7bd9" },
};

export const PROOF_TYPES = {
  photo: "Photo (back camera)",
  selfie: "Selfie (front camera)",
  screenshot: "Screenshot from gallery",
  text: "Text answer only",
  link: "Link + note",
  none: "No proof, just tick",
};

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const uid = () =>
  (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- time helpers ----------

export const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k) => {
  const [y, m, d] = k.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (d, n) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
export const toMin = (hhmm) => {
  const [h, m] = (hhmm || "0:0").split(":").map(Number);
  return h * 60 + m;
};
export const toHHMM = (min) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};
export const fmtTime = (min) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${((h + 11) % 12) + 1}:${pad(m % 60)} ${h < 12 ? "AM" : "PM"}`;
};
export const nowMin = (d = new Date()) => d.getHours() * 60 + d.getMinutes();
export function weekStart(d) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const offset = (x.getDay() + 6) % 7; // Monday = 0
  return addDays(x, -offset);
}

// ---------- starter data (fits a 3:00 to 11:00 PM part-time job) ----------

function habit(title, area, opts = {}) {
  return {
    id: uid(),
    title,
    label: opts.label || "",
    note: opts.note || "",
    area,
    cadence: opts.cadence || { type: "daily" },
    // time: relative to wake ("wake", minutes after), to sleep ("sleep", minutes before) or fixed ("fixed", "HH:MM")
    time: opts.time || { mode: "wake", minutes: 60 },
    profiles: [], // empty = every profile
    graceMin: opts.grace ?? 30,
    followUpMin: opts.followUp ?? 0,
    proof: {
      type: opts.proof || "photo",
      prompt: opts.prompt || "",
      challenge: opts.challenge ?? ["photo", "selfie"].includes(opts.proof || "photo"),
      aiCheck: false,
    },
    active: true,
    createdAt: Date.now(),
  };
}

export function starterState() {
  const job = { id: uid(), name: "Part-time job (3 to 11 PM)", wake: "07:00", sleep: "00:00" };
  const free = { id: uid(), name: "After the job", wake: "06:00", sleep: "22:30" };
  const w = (minutes) => ({ mode: "wake", minutes });
  const s = (minutes) => ({ mode: "sleep", minutes });
  return {
    version: 1,
    settings: { activeProfileId: job.id, createdAt: Date.now() },
    profiles: [job, free],
    habits: [
      habit("Make the bed", "home", { label: "BED", time: w(10), followUp: 0, prompt: "" }),
      habit("Stretch 10 min", "body", { label: "STRETCH", time: w(20), followUp: 180, proof: "selfie", prompt: "Which stretches did you do?" }),
      habit("Shower & skincare", "hygiene", { label: "SHOWER", time: w(40), proof: "text", prompt: "Done? Type yes" }),
      habit("Take vitamins", "nutrition", { label: "VITAMINS", time: w(60), followUp: 120, note: "With or right after breakfast." }),
      habit("Exercise 30 min", "body", { label: "EXERCISE", time: w(120), followUp: 120, proof: "selfie", cadence: { type: "days", days: [1, 2, 4, 6] }, prompt: "What did you do, how long?" }),
      habit("Deep clean & laundry", "home", { label: "DEEP CLEAN", time: w(180), followUp: 150, cadence: { type: "days", days: [6] }, prompt: "What did you clean?" }),
      habit("Drink 8 glasses of water", "nutrition", { label: "WATER", time: w(210), followUp: 180, prompt: "How many glasses so far?" }),
      habit("Read a physical book", "mind", { label: "READ", time: w(270), followUp: 90, prompt: "One sentence you remember from the pages." }),
      habit("Time with people, phone away", "social", { label: "PEOPLE", time: w(300), followUp: 120, cadence: { type: "days", days: [0] }, prompt: "Who were you with?" }),
      habit("Read an article", "mind", { label: "ARTICLE", time: w(330), followUp: 90, proof: "link", cadence: { type: "days", days: [0, 1, 3, 5] }, prompt: "Paste the link and one takeaway." }),
      habit("Code practice 30 min, push to GitHub", "work", { label: "CODE", time: w(390), followUp: 60, proof: "screenshot", cadence: { type: "days", days: [1, 3, 5] }, prompt: "What did you build or fix? Paste the commit link." }),
      habit("Tidy room 10 min", "home", { label: "TIDY", time: w(420), followUp: 40 }),
      habit("Bath, brush & floss", "hygiene", { label: "BATH", time: s(30), proof: "none", grace: 45 }),
      habit("Evening reflection", "mind", { label: "REFLECT", time: s(10), followUp: 10, proof: "text", prompt: "What went well? What will I do better tomorrow?" }),
    ],
    overrides: {}, // dayKey -> { profileId?, wake?, sleep?, skip: [habitId] }
    logs: [], // { id, habitId, date, at, answer, proofId, code, checks, status }
    days: {}, // dayKey -> { committedAt, mood, wentWell, doBetter }
  };
}

// ---------- persistence ----------

export const state = { data: null };

export async function load() {
  let data = null;
  try {
    data = await db.get("kv", "state");
  } catch (e) {
    console.warn("load failed", e);
  }
  state.data = data || starterState();
  if (!data) await save();
  return state.data;
}

export async function save() {
  try {
    await db.put("kv", "state", JSON.parse(JSON.stringify(state.data)));
  } catch (e) {
    console.warn("save failed", e);
  }
}

// ---------- schedule logic ----------

const S = () => state.data;

export function overrideFor(date) {
  return S().overrides[dayKey(date)] || null;
}

export function profileFor(date) {
  const o = overrideFor(date);
  const id = (o && o.profileId) || S().settings.activeProfileId;
  return S().profiles.find((p) => p.id === id) || S().profiles[0];
}

/** wake and sleep in minutes from that day's midnight (sleep may be > 1440). */
export function dayBounds(date) {
  const p = profileFor(date);
  const o = overrideFor(date) || {};
  const wake = toMin(o.wake || p.wake);
  let sleep = toMin(o.sleep || p.sleep);
  if (sleep <= wake) sleep += 1440;
  return { wake, sleep, profile: p };
}

export function habitMinutes(h, date) {
  const { wake, sleep } = dayBounds(date);
  if (h.time.mode === "fixed") {
    let m = toMin(h.time.at);
    if (m < wake - 120) m += 1440; // e.g. 00:30 belongs to tonight, not this morning
    return m;
  }
  if (h.time.mode === "sleep") return sleep - (h.time.minutes || 0);
  return wake + (h.time.minutes || 0);
}

export const logsFor = (habitId, key) => S().logs.filter((l) => l.habitId === habitId && l.date === key);
export const isDone = (h, date) => S().logs.some((l) => l.habitId === h.id && l.date === dayKey(date));

export function doneInWeek(h, date) {
  const start = weekStart(date);
  let n = 0;
  for (let i = 0; i < 7; i++) if (isDone(h, addDays(start, i))) n++;
  return n;
}

export function appliesOn(h, date) {
  if (!h.active) return false;
  const p = profileFor(date);
  if (h.profiles.length && !h.profiles.includes(p.id)) return false;
  const o = overrideFor(date);
  if (o && (o.skip || []).includes(h.id)) return false;
  return true;
}

export function isDue(h, date) {
  if (!appliesOn(h, date)) return false;
  const c = h.cadence;
  if (c.type === "days") return c.days.includes(date.getDay());
  if (c.type === "weekly") return isDone(h, date) || doneInWeek(h, date) < c.times;
  return true;
}

export function cadenceLabel(c) {
  if (c.type === "days") {
    const order = [1, 2, 3, 4, 5, 6, 0];
    return order.filter((d) => c.days.includes(d)).map((d) => DAY_NAMES[d]).join(", ") || "No days";
  }
  if (c.type === "weekly") return `${c.times}x a week`;
  return "Every day";
}

export function timeLabel(t) {
  if (t.mode === "fixed") return `at ${fmtTime(toMin(t.at))}`;
  const h = Math.floor(t.minutes / 60), m = t.minutes % 60;
  const dur = h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
  return t.mode === "sleep" ? `${dur} before sleep` : `${dur} after waking`;
}

export function dueList(date) {
  return S()
    .habits.filter((h) => isDue(h, date))
    .map((h) => ({ h, at: habitMinutes(h, date) }))
    .sort((a, b) => a.at - b.at);
}

/** status of a habit on a date: done | upcoming | now | late | missed */
export function statusOf(h, date, at) {
  if (isDone(h, date)) return "done";
  const todayKey = dayKey(new Date());
  const key = dayKey(date);
  if (key < todayKey) return "missed";
  if (key > todayKey) return "upcoming";
  const n = nowMin();
  const now = n < dayBounds(date).wake - 120 ? n + 1440 : n; // after midnight still counts as "today"
  if (now < at - h.graceMin) return "upcoming";
  if (now <= at + Math.max(h.followUpMin, 0) + h.graceMin) return "now";
  return "late";
}

export function paceText(h, date) {
  if (h.cadence.type !== "weekly") return "";
  return `${Math.min(doneInWeek(h, date), h.cadence.times)}/${h.cadence.times} this week`;
}

export function streak(h) {
  let count = 0;
  if (h.cadence.type === "weekly") {
    let cursor = new Date();
    if (doneInWeek(h, cursor) >= h.cadence.times) count++;
    cursor = addDays(weekStart(cursor), -1);
    for (let i = 0; i < 104 && doneInWeek(h, cursor) >= h.cadence.times; i++) {
      count++;
      cursor = addDays(weekStart(cursor), -1);
    }
    return count;
  }
  let cursor = new Date();
  if (!isDone(h, cursor)) cursor = addDays(cursor, -1);
  for (let i = 0; i < 400; i++) {
    if (isDue(h, cursor)) {
      if (!isDone(h, cursor)) break;
      count++;
    }
    cursor = addDays(cursor, -1);
    if (cursor.getTime() < h.createdAt - 86400000) break;
  }
  return count;
}

export function areaScore(area, date) {
  const start = weekStart(date);
  const today = new Date();
  let expected = 0, done = 0;
  for (const h of S().habits.filter((x) => x.area === area && x.active)) {
    if (h.cadence.type === "weekly") {
      expected += h.cadence.times;
      done += Math.min(doneInWeek(h, date), h.cadence.times);
      continue;
    }
    for (let i = 0; i < 7; i++) {
      const d = addDays(start, i);
      if (d > today || !isDue(h, d)) continue;
      expected++;
      if (isDone(h, d)) done++;
    }
  }
  return expected ? done / expected : null;
}

/** Alarms for a date, in the shape the future "Sync Alarms" shortcut will read. */
export function alarmsFor(date) {
  const out = [];
  for (const { h, at } of dueList(date)) {
    const label = alarmLabel(h);
    out.push({ habitId: h.id, label, time: toHHMM(at), kind: "main", sort: at });
    if (h.followUpMin > 0)
      out.push({ habitId: h.id, label: `${label}: proof missing`, time: toHHMM(at + h.followUpMin), kind: "followup", sort: at + h.followUpMin });
  }
  return out.sort((a, b) => a.sort - b.sort).map(({ sort, ...a }) => a);
}

export function alarmLabel(h) {
  if (h.label && h.label.trim()) return h.label.trim().toUpperCase();
  return h.title.replace(/[^A-Za-z0-9 ]/g, "").trim().split(/\s+/)[0].toUpperCase();
}

export function entryFor(date) {
  const k = dayKey(date);
  return S().days[k] || { date: k };
}
