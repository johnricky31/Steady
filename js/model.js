// App state, starter data and all scheduling logic.
// Everything here is plain data so it can move to Supabase later
// (each record already has an id; a user_id gets added on sync).

import { STARTER } from "./reps.js";
import { db } from "./db.js";

export const AREAS = {
  mind: { label: "Mind" },
  body: { label: "Body" },
  hygiene: { label: "Hygiene" },
  home: { label: "Room & Home" },
  nutrition: { label: "Nutrition" },
  social: { label: "Social" },
  rest: { label: "Rest" },
  work: { label: "Skills & Work" },
};

export const PROOF_TYPES = {
  workout: "Workout, counted live",
  photo: "Live photo (back camera)",
  selfie: "Live selfie (front camera)",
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

/** A new user: no habits, no job, nothing already late. Setup fills this in. */
export function newState() {
  const normal = { id: uid(), name: "Normal week", wake: "07:00", sleep: "23:00" };
  const exam = { id: uid(), name: "Exam week", wake: "07:00", sleep: "23:00", size: "S" };
  const rest = { id: uid(), name: "Rest day", wake: "08:00", sleep: "23:00", size: "M" };
  return { ...starterState(), profiles: [normal, exam, rest], habits: [], settings: { activeProfileId: normal.id, createdAt: Date.now(), setup: false } };
}

/** Rough times of day, so nobody has to think in minutes after waking. */
export const WHENS = { morning: "Morning", afternoon: "Afternoon", evening: "Evening", bed: "Before bed", ride: "On the way" };
export function timing(when, n = 0) {
  if (when === "bed") return { time: { mode: "sleep", minutes: 20 + n * 10 }, best: "", place: "home", auto: true };
  if (when === "ride") return { time: { mode: "wake", minutes: 60 }, best: "", place: "commute", auto: true };
  return { time: { mode: "wake", minutes: { morning: 15, afternoon: 400, evening: 690 }[when] + n * 15 }, best: when, auto: true };
}
/** Ideas to pick from. Nothing here is added unless the user chooses it. check: what the camera can really prove. */
export const IDEAS = [
  { title: "Make the bed", area: "home", when: "morning", min: 5, tiny: "Pull up the blanket", check: "photo" },
  { title: "Stretch", area: "body", when: "morning", min: 10, tiny: "One deep stretch" },
  { title: "Exercise", area: "body", when: "afternoon", min: 30, tiny: "Ten squats", check: "workout", days: [1, 3, 5] },
  { title: "Drink water", area: "nutrition", count: { goal: 8, unit: "glasses", gap: 30 } },
  { title: "Take vitamins", area: "nutrition", when: "morning", min: 2 },
  { title: "Eat breakfast", area: "nutrition", when: "morning", min: 15, tiny: "A banana counts" },
  { title: "Shower and skincare", area: "hygiene", when: "morning", min: 20, tiny: "Wash your face" },
  { title: "Brush and floss", area: "hygiene", when: "bed", min: 5 },
  { title: "Read a book", area: "mind", when: "evening", min: 20, tiny: "Read one page" },
  { title: "Review my notes", area: "mind", when: "evening", min: 25, tiny: "Recall one idea", days: [1, 2, 3, 4, 5] },
  { title: "Pray or reflect", area: "mind", when: "bed", min: 10, tiny: "One quiet minute" },
  { title: "Tidy my room", area: "home", when: "afternoon", min: 10, tiny: "Put away five things", check: "photo" },
  { title: "Practice a skill", area: "work", when: "evening", min: 30, tiny: "Open it and do one thing" },
  { title: "Talk to someone I love", area: "social", when: "evening", min: 20, tiny: "Send one real message" },
];
/** Turns a picked idea, or something the user typed, into a habit. */
export function fromIdea(x, n = 0) {
  const full = x.min || 15;
  const h = { ...habit(x.title, x.area || "mind", { proof: x.check || "none" }), ...(x.count ? {} : timing(x.when || "morning", n)), strict: !!x.strict && !!x.check,
    cadence: x.days && x.days.length && x.days.length < 7 ? { type: "days", days: x.days } : { type: "daily" } };
  h.sizes = defaultSizes({ ...h, durationMin: full });
  h.sizes.M.what = x.tiny || (full <= 5 ? "" : "Just start it");
  if (x.check === "workout") h.workout = structuredClone(STARTER);
  if (x.count) h.count = { ...x.count };
  return h;
}

export function starterState() {
  const job = { id: uid(), name: "Part-time job (3 to 11 PM)", wake: "07:00", sleep: "00:00" };
  const free = { id: uid(), name: "School only", wake: "06:00", sleep: "22:30" };
  const exam = { id: uid(), name: "Exam week", wake: "06:00", sleep: "22:30", size: "S" };
  const rest = { id: uid(), name: "Rest day", wake: "07:30", sleep: "22:30", size: "M" };
  const w = (minutes) => ({ mode: "wake", minutes });
  const s = (minutes) => ({ mode: "sleep", minutes });
  return {
    version: 1,
    settings: { activeProfileId: job.id, createdAt: Date.now() }, // the rest comes from normalize()
    blocks: [], // busy time: { id, name, kind: class|work|other, days: [0-6], start, end, online }
    tasks: [], // schoolwork: { id, title, subject, kind, due, dueTime, minutes, log: { dayKey: minutes }, done, createdAt }
    plans: [], // personal plans on one date: { id, title, date, allDay, start, end, online (at home), travel }
    reviews: {}, // dayKey -> true when that day's class review is done
    profiles: [job, free, exam, rest],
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

/** Fill in fields that older saves and backups do not have yet. */
export function normalize(data) {
  data.blocks ||= [];
  data.tasks ||= [];
  data.plans ||= [];
  data.reviews ||= {};
  data.counts ||= {}; // dayKey -> { habitId: [times] } for habits counted all day
  data.settings = { travelMin: 90, bufferMin: 15, readyMin: 60, lunchMin: 45, studyMin: 60, studyMax: 180, sleepGoal: 480, freeMin: 45, dayEnd: "03:00", semStart: "", semEnd: "", ...data.settings };
  data.settings.jeep = { name: "STEADY", paint: "red", ...data.settings.jeep };
  for (const h of data.habits) if (!h.sizes) {
    h.sizes = defaultSizes(h);
    h.title = h.title.replace(/\s+\d+\s*min\b/i, ""); // the length lives in the sizes now
  }
  // Exercise is counted by the camera now. This runs once, so changing it back later stays changed.
  if (!data.settings.countedWorkouts) {
    data.settings.countedWorkouts = true;
    for (const h of data.habits) if (h.label === "EXERCISE" && !h.workout) { h.workout = structuredClone(STARTER); h.proof = { ...h.proof, type: "workout" }; }
  }
  // Strict, passes and the water counter arrived together. Runs once for people who already had habits.
  const set = data.settings;
  set.setup ??= true;
  if (!set.strictReady) {
    set.strictReady = true;
    const old = data.habits.some((h) => h.strict === undefined);
    for (const h of data.habits) {
      h.strict ??= h.proof.type === "workout";
      if (h.label === "WATER" && !h.count) { h.count = { goal: 8, unit: "glasses", gap: 30 }; h.strict = false; }
    }
    if (old) set.askStrict = true; // Today asks once which habits should be strict
  }
  for (const h of data.habits) h.strict ??= false;
  set.passes ??= 3;
  return data;
}

// ---------- three sizes per habit ----------

export const SIZES = { F: "Full", S: "Short", M: "Minimum" };
const TINY = { BED: "Pull up the blanket", STRETCH: "One deep stretch", SHOWER: "Wash your face", VITAMINS: "Take them with water", EXERCISE: "Ten squats", "DEEP CLEAN": "Clear one surface", WATER: "Drink one glass", READ: "Read one page", PEOPLE: "Send one real message", ARTICLE: "Read the first paragraph", CODE: "Open the project, fix one line", TIDY: "Put away five things", BATH: "Brush your teeth", REFLECT: "Write one sentence" };

export function defaultSizes(h) {
  const full = h.durationMin || guessMinutes(h);
  return {
    F: { what: "", min: full },
    S: { what: "", min: full >= 10 ? Math.round(full / 2 / 5) * 5 : Math.max(2, Math.ceil(full / 2)) },
    M: { what: TINY[h.label] || "Just start it", min: full <= 5 ? 1 : 2 },
  };
}

/** Which size a habit has on a date: your own pick, then a hard day, then a comeback after a miss, then the mode's size. */
export function sizeFor(h, date) {
  if (isTiny(h)) return "F";
  const key = dayKey(date), log = S().logs.find((l) => l.habitId === h.id && l.date === key);
  if (log && log.size) return log.size;
  const o = overrideFor(date) || {};
  if (o.size && o.size[h.id]) return o.size[h.id];
  if (o.hard || comeback(h, date)) return "M";
  return autoSize(h, date) || profileFor(date).size || "F";
}
/** Five minutes or less is one tap, without sizes. */
export const isTiny = (h) => !h.count && !checkOf(h) && h.sizes.F.min <= 5;
/** How the camera checks a strict habit, or null. Only things a camera can really show. */
export const CHECKS = { workout: "Count my workout", photo: "Live photo", selfie: "Live selfie" };
export const checkOf = (h) => (h.strict && !h.count && CHECKS[h.proof.type] ? h.proof.type : null);

// ---------- counted all day, like glasses of water ----------
export const countOf = (h, date) => ((S().counts[dayKey(date)] || {})[h.id] || []).length;
/** How many make each size: 4, 6 and 8 for a goal of 8. */
export const marks = (h) => ({ F: h.count.goal, S: Math.max(1, Math.ceil(h.count.goal * 0.75)), M: Math.max(1, Math.ceil(h.count.goal / 2)) });
export const countersOn = (date) => S().habits.filter((h) => h.count && isDue(h, date));
/** Minutes until the next one may be added, 0 when it is fine now. */
export function waitFor(h, date, now = Date.now()) {
  const list = (S().counts[dayKey(date)] || {})[h.id] || [], last = Math.max(0, ...list);
  return last ? Math.max(0, Math.ceil((last + h.count.gap * 60000 - now) / 60000)) : 0;
}
/** Add n. The check-in appears at the minimum and grows with the count. */
export function addCount(h, date, n = 1, now = Date.now()) {
  const key = dayKey(date), day = (S().counts[key] ||= {}), list = (day[h.id] ||= []);
  for (let i = 0; i < n && list.length < h.count.goal; i++) list.push(now);
  const m = marks(h), c = list.length, size = c >= m.F ? "F" : c >= m.S ? "S" : c >= m.M ? "M" : null;
  if (!size) return;
  const log = S().logs.find((l) => l.habitId === h.id && l.date === key);
  if (log) log.size = size;
  else S().logs.push({ id: uid(), habitId: h.id, date: key, at: now, size, min: 0, answer: "", proofId: null, hash: null, code: null, checks: null, status: "ok", verified: false });
}

export const lenOn = (h, date) => h.sizes[sizeFor(h, date)].min;

/** True when the last time this habit was due, it was missed. Only matters today. */
export function comeback(h, date) {
  if (dayKey(date) !== dayKey(currentDay()) || h.cadence.type === "weekly") return false;
  for (let i = 1; i <= 8; i++) {
    const d = addDays(date, -i);
    if (h.createdAt && dayKey(d) < dayKey(new Date(h.createdAt))) return false;
    if (wasDue(h, d)) return !isDone(h, d);
  }
  return false;
}

/** What was due is written down each day, so editing a habit never rewrites the past. */
export function wasDue(h, date) {
  const e = S().days[dayKey(date)];
  return e && e.due ? e.due.includes(h.id) : isDue(h, date);
}
export function snapshotToday() {
  refresh();
  const d = currentDay(), key = dayKey(d);
  // remember this week's moves, so a habit that left Tuesday is still expected on Saturday
  const wk = dayKey(weekStart(d)), old = dayKey(addDays(d, -70));
  S().moves = { ...Object.fromEntries(Object.entries(S().moves || {}).filter(([k]) => k > old)), [wk]: weekPlan(d).moves };
  S().days[key] = { date: key, ...S().days[key], due: S().habits.filter((h) => h.cadence.type !== "weekly" && isDue(h, d)).map((h) => h.id) };
  S().days[key].good = dayResult(d).good;
  // a used pass comes back after every 7 good days, in total, not in a row
  const set = S().settings, good = goodDays();
  if (set.passes >= PASSES) set.passMark = good;
  while (set.passes < PASSES && good - (set.passMark ?? good) >= PASS_DAYS) { set.passes++; set.passMark += PASS_DAYS; }
  set.passMark ??= good;
}

// ---------- "Not today" passes ----------
export const PASSES = 3, PASS_DAYS = 7;
export const passesLeft = () => S().settings.passes;
/** Good days still needed before a pass comes back, 0 when none is missing. */
export const passIn = () => (passesLeft() >= PASSES ? 0 : Math.max(1, PASS_DAYS - (goodDays() - (S().settings.passMark ?? goodDays()))));
export function usePass(h, date) {
  const set = S().settings, key = dayKey(date), o = (S().overrides[key] ||= {});
  if (set.passes < 1 || (o.skip || []).includes(h.id)) return false;
  if (set.passes >= PASSES) set.passMark = goodDays();
  set.passes--;
  o.skip = [...(o.skip || []), h.id];
  return true;
}
export function returnPass(h, date) {
  const o = S().overrides[dayKey(date)] || {};
  if (!(o.skip || []).includes(h.id)) return;
  o.skip = o.skip.filter((x) => x !== h.id);
  S().settings.passes = Math.min(PASSES, S().settings.passes + 1);
}

/** Done days out of due days, looking back. Today only counts once it is done. */
export function consistency(h, days = 30) {
  const today = currentDay(), out = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    if (h.createdAt && dayKey(d) < dayKey(new Date(h.createdAt))) { out.push(null); continue; }
    const did = isDone(h, d);
    out.push(did ? 1 : h.cadence.type === "weekly" || !wasDue(h, d) || i === 0 ? null : 0);
  }
  if (h.cadence.type === "weekly") {
    const due = Math.max(1, Math.round((h.cadence.times * out.length) / 7)), done = out.filter((x) => x === 1).length;
    return { list: out, due: Math.max(due, done), done };
  }
  const real = out.filter((x) => x !== null);
  return { list: out, due: real.length, done: real.filter(Boolean).length };
}

/** After two weeks: 80% or more offers a bigger habit, under 50% a smaller one. You decide. */
export function offerFor(h) {
  if (!h.active || h.count || h.cadence.type === "weekly" || dayDiff(dayKey(new Date(h.createdAt || 0)), dayKey(currentDay())) < 14) return null;
  if (h.offerAt && dayDiff(h.offerAt, dayKey(currentDay())) < 14) return null;
  const c = consistency(h, 14), pct = c.done / c.due, now = h.sizes.F.min;
  if (c.due < 4) return null;
  if (pct >= 0.8 && now >= 10) return { up: true, ...c, to: now + Math.max(5, Math.round((now * 0.25) / 5) * 5) };
  if (pct < 0.5 && now > 5) return { up: false, ...c, to: h.sizes.S.min };
  return null;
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
  state.data = normalize(data || (window.previewMode ? starterState() : newState()));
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

/** Wake and sleep in minutes from that day's midnight (sleep may be > 1440).
 *  A time the user set always wins. Otherwise wake moves earlier when the first class needs it. */
export function dayBounds(date) {
  const p = profileFor(date), { usualWake, own } = usual(date);
  let { sleep } = usual(date);
  let wake = usualWake;
  if (!own) {
    wake += lateBy(addDays(date, -1)); // sleep in after a late night, if the morning allows it
    if (S().settings.readyMin > 0) wake = Math.min(wake, latestWake(date));
  }
  wake = Math.max(0, wake);
  if (!(overrideFor(date) || {}).sleep) sleep += lateBy(date);
  return { wake, sleep, profile: p, wakeMoved: wake !== usualWake, usualWake, own };
}

/** The user's normal wake and sleep: this date, then this weekday, then the mode. */
function usual(date) {
  const p = profileFor(date), o = overrideFor(date) || {}, d = (p.days || {})[date.getDay()] || {};
  const usualWake = toMin(o.wake || d.wake || p.wake);
  let sleep = toMin(o.sleep || d.sleep || p.sleep);
  if (sleep <= usualWake) sleep += 1440;
  return { usualWake, sleep, own: !!(o.wake || d.wake) };
}

/** The latest you can wake and still get ready, travel and arrive early. */
export function latestWake(date) {
  const { readyMin } = S().settings;
  return Math.min(1440, ...blocksFor(date).filter((b) => b.online).map((b) => b.from - readyMin), ...tripsFor(date).map((t) => t.from - t.before - readyMin));
}

/** Minutes a late plan or shift pushes bedtime back, with time to get home and ready for bed. */
function lateBy(date) {
  const { sleep } = usual(date);
  return Math.max(0, ...blocksFor(date).map((b) => Math.min(b.to + (b.online ? 0 : b.travel) + 45, 1740) - sleep));
}

/** Tonight's sleep against the goal. It suggests, it never decides. */
export function sleepPlan(date) {
  const goal = S().settings.sleepGoal, bed = dayBounds(date).sleep, up = dayBounds(addDays(date, 1)).wake + 1440;
  const home = Math.max(0, ...blocksFor(date).map((b) => b.to + (b.online ? 0 : b.travel)));
  const best = Math.max(up - goal, home + 30); // half an hour between the door and the pillow
  return { bed, up, hours: up - bed, best, most: up - Math.max(home + 30, up - goal), short: up - bed < goal - 15, possible: home + 30 <= up - goal };
}

// ---------- classes and other busy time ----------

export const plansOn = (key) => S().plans.filter((p) => p.date === key).sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.start.localeCompare(b.start));
/** A whole-day plan pauses habits and study, and never counts as a miss. */
export const isDayOff = (date) => plansOn(dayKey(date)).some((p) => p.allDay);

/** Busy blocks on a date, sorted, with from/to in minutes. Classes only count inside the semester dates. */
export function blocksFor(date) {
  const o = overrideFor(date);
  const key = dayKey(date);
  const { semStart, semEnd, travelMin, bufferMin } = S().settings;
  const plans = plansOn(key).filter((p) => !p.allDay).map((p) => ({ ...p, name: p.title, kind: "plan" }));
  return [...S().blocks.map((b) => ({ ...b, travel: b.travel ?? travelMin, buffer: bufferMin })), ...plans]
    .filter((b) => {
      if (b.kind === "plan") return true;
      if (o && (o.off || []).includes(b.id)) return false; // cancelled on this date only
      if (!b.days.includes(date.getDay())) return false;
      if (b.kind !== "class") return true;
      if (o && o.noClass) return false;
      return !(semStart && key < semStart) && !(semEnd && key > semEnd);
    })
    .map((b) => {
      const own = o && o.moved && o.moved[b.id]; // this date only
      if (own) b = { ...b, ...own, changed: true };
      const from = toMin(b.start);
      let to = toMin(b.end);
      if (to <= from) to += 1440; // e.g. a shift that ends at midnight
      return { ...b, from, to };
    })
    .sort((a, b) => a.from - b.from);
}

/** Trips out of the house. You only go home between two classes if there is time to travel both ways and stay an hour. */
function tripsFor(date) {
  const trips = [];
  for (const b of blocksFor(date).filter((x) => !x.online)) {
    const t = trips[trips.length - 1];
    if (t && b.from - t.to < t.after + b.travel + 60) {
      t.items.push(b);
      if (b.to > t.to) { t.to = b.to; t.after = b.travel; }
    } else trips.push({ from: b.from, to: b.to, before: b.travel + (b.buffer || 0), buffer: b.buffer || 0, after: b.travel, items: [b] });
  }
  const own = (overrideFor(date) || {}).leave; // the user's own leave time for this date
  if (own && trips[0] && toMin(own) < trips[0].from) trips[0].before = trips[0].from - toMin(own);
  return trips;
}

/** Travel to and from school or work, with a warning when an online class starts before you are home. */
export function travelFor(date) {
  const online = blocksFor(date).filter((b) => b.online);
  return tripsFor(date).flatMap((t) =>
    [{ from: t.from - t.before, to: t.from, go: true, arrive: Math.max(t.from - t.before, t.from - t.buffer), first: t.items[0].name }, { from: t.to, to: t.to + t.after, go: false }]
      .filter((x) => x.to > x.from)
      .map((x) => ({ ...x, clash: (hits(online, x.from, x.to) || {}).name || "" })));
}

/** Times when a habit cannot be done. "home" habits also lose the whole time you are out,
 *  including short breaks between classes; "anywhere" habits can use those breaks. */
export function busyFor(date, place) {
  const out = blocksFor(date).filter((b) => b.online).map((b) => ({ from: b.from, to: b.to, name: b.name }));
  for (const t of tripsFor(date)) {
    if (place === "home") out.push({ from: t.from - t.before, to: t.to + t.after, name: (t.items.find((b) => b.kind === "plan") || t.items[0]).name });
    else {
      out.push({ from: t.from - t.before, to: t.from, name: "travel" }, { from: t.to, to: t.to + t.after, name: "travel" });
      t.items.forEach((b) => out.push({ from: b.from, to: b.to, name: b.name }));
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

const hits = (list, from, to) => list.find((x) => from < x.to && to > x.from);

const AREA_MINUTES = { mind: 20, body: 30, hygiene: 20, home: 15, nutrition: 5, social: 60, rest: 30, work: 30 };
export const durationOf = (h) => h.sizes.F.min;
function guessMinutes(h) {
  const m = h.title.match(/(\d+)\s*min/i);
  if (m) return Number(m[1]);
  if (/laundry|deep clean/i.test(h.title)) return 60;
  if (/bed\b/i.test(h.title)) return 5;
  if (/reflect/i.test(h.title)) return 10;
  return AREA_MINUTES[h.area] || 20;
}
export const placeOf = (h) => h.place || (["mind", "nutrition", "social", "work"].includes(h.area) ? "anywhere" : "home");
/** Auto habits may be moved. Fixed clock times stay put unless you turn auto on. */
export const isAuto = (h) => h.auto ?? h.time.mode !== "fixed";

const PARTS = { morning: [0, 720], afternoon: [720, 1020], evening: [1020, 2880] };

/** True when a personal plan is itself the meal. */
export const lunchPlanned = (date) => blocksFor(date).some((b) => b.kind === "plan" && /lunch|brunch|buffet/i.test(b.name));

/** A free lunch slot near noon on days with classes or work, or null. */
export function lunchFor(date) {
  const len = S().settings.lunchMin;
  if (!len || !blocksFor(date).length || lunchPlanned(date)) return null;
  const busy = busyFor(date, "anywhere");
  let best = null;
  for (let t = 660; t + len <= 930; t += 5)
    if (!hits(busy, t, t + len) && (best === null || Math.abs(t - 720) < Math.abs(best - 720))) best = t;
  return best === null ? null : { from: best, to: best + len };
}

// ---------- assignments and study ----------

export const TASK_KINDS = { assignment: "Submission", quiz: "Quiz", exam: "Major exam", project: "Project" };
/** Usual study hours, and how many days before the date the work starts. */
export const KIND_HOURS = { assignment: 2, quiz: 1, exam: 6, project: 8 };
const LEAD_DAYS = { assignment: 7, quiz: 4, exam: 14, project: 21 };
export const isTest = (t) => t.kind === "quiz" || t.kind === "exam";
/** Still ahead or still owed. A quiz or exam is over once its day has passed. */
export const isOpen = (t) => !t.done && !(isTest(t) && t.due < dayKey(currentDay()));
const byDue = (a, b) => (a.due + a.dueTime).localeCompare(b.due + b.dueTime);
export const openTasks = () => S().tasks.filter(isOpen).sort(byDue);
export const tasksOn = (key) => S().tasks.filter((t) => t.due === key).sort(byDue);
/** When a subject meets on a date, so a quiz can default to class time. */
export function classTime(subject, date) {
  const b = blocksFor(date).find((x) => x.kind === "class" && x.name === subject);
  return b ? b.start : null;
}

/** When a new day starts: the user's day end, or half an hour before waking if that is earlier. */
export const dayStart = (date) => Math.max(0, Math.min(toMin(S().settings.dayEnd), usual(date).usualWake - 30, latestWake(date) - 30));
/** The "current" day: after midnight but before the day ends still counts as yesterday. */
export function currentDay(now = new Date()) {
  return nowMin(now) < dayStart(now) ? addDays(now, -1) : now;
}
/** Minutes since the current day's midnight, so 12:30 AM counts as late tonight. */
export const nowOf = () => nowMin() + (dayKey(currentDay()) === dayKey(new Date()) ? 0 : 1440);

export const minutesDone = (t, beforeKey = "9") =>
  Object.entries(t.log || {}).reduce((n, [k, m]) => n + (k < beforeKey ? m : 0), 0);
export const minutesLeft = (t) => (t.done ? 0 : Math.max(0, t.minutes - minutesDone(t)));

const dayDiff = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 86400000);

/** Cut study time into sessions of about 50 minutes. */
function sessionsOf(min) {
  const out = [];
  while (min > 0) {
    const n = min <= 64 ? min : 50;
    out.push(n);
    min -= n;
  }
  return out;
}

/** Things that keep their place on a day: lunch, habits with their own time, and the bedtime routine. */
function reservedFor(date) {
  const { sleep } = dayBounds(date);
  const lunch = lunchFor(date);
  const out = lunch ? [{ ...lunch, name: "lunch" }] : [];
  for (const h of S().habits) {
    if (h.count || !isDue(h, date)) continue;
    const pinned = !!ownTime(h, date) || !isAuto(h);
    const at = habitMinutes(h, date);
    if (pinned) out.push({ from: at, to: at + lenOn(h, date), name: h.title });
  }
  out.push({ from: sleep - 60, to: sleep, name: "bedtime" });
  return out;
}

/** Spread schoolwork over the free time from today until each due date, earliest due date first.
 *  Work is planned to finish the day before it is due. Returns { days: { dayKey: [session] }, short: { taskId: minutes } }. */
export function studyPlan(until = null) {
  // Best plan first: exam study spaced out, at most 3 different things a day.
  // When something would not fit, start everything as early as possible instead.
  const missing = (p) => Object.values(p.short).reduce((n, m) => n + m, 0);
  let best = null;
  for (const [maxTasks, spaced] of [[3, true], [3, false], [Infinity, false]]) {
    const p = simulate(until, maxTasks, spaced);
    if (!missing(p)) return p;
    if (!best || missing(p) < missing(best)) best = p;
  }
  return best;
}

const sessionCount = (min) => (min <= 60 ? 1 : Math.ceil(min / 50));

/** Spread sessions evenly so the last one lands the day before the test. */
function studyToday(t, rem, days, lead) {
  const total = sessionCount(t.minutes);
  const gap = total > 1 ? (lead - 1) / (total - 1) : 0;
  return days <= 1 + (sessionCount(rem) - 1) * gap;
}

function simulate(until, maxTasks, spaced) {
  const today = currentDay();
  const todayKey = dayKey(today);
  const { studyMin, studyMax } = S().settings;
  const open = openTasks();
  // today's share is based on what was left this morning, so it does not shrink while you log work
  const left = new Map(open.map((t) => [t.id, Math.max(0, t.minutes - minutesDone(t, todayKey))]));
  const untilKey = open.reduce((k, t) => (t.due > k ? t.due : k), until ? dayKey(until) : todayKey);
  const days = {};
  const n = Math.min(120, Math.max(0, dayDiff(todayKey, untilKey)));
  for (let i = 0; i <= n; i++) {
    const date = addDays(fromKey(todayKey), i);
    const key = dayKey(date);
    if (isDayOff(date)) { days[key] = []; continue; }
    const { wake, sleep } = dayBounds(date);
    const blocks = blocksFor(date);
    const busy = [...busyFor(date, "anywhere"), ...reservedFor(date)];
    const ideal = blocks.length ? 1110 : 840; // evening on class days, afternoon on free days
    const sessions = [];
    const place = (len, lo, hi) => {
      let best = null;
      for (let t = Math.ceil(Math.max(wake + 30, lo) / 5) * 5; t + len <= Math.min(sleep - 60, hi); t += 5) {
        if (hits(busy, t, t + len) || hits(sessions, t - 10, t + len + 10)) continue; // 10 minute break between sessions
        if (best === null || Math.abs(t - ideal) < Math.abs(best - ideal)) best = t;
      }
      return best;
    };
    let used = 0, tasks = 0;
    const add = (want, info, lo, hi) => {
      let got = 0;
      for (const len of sessionsOf(want)) {
        for (const l of [len, 25]) {
          if (l > len) continue;
          const at = place(l, lo, hi);
          if (at === null) continue;
          sessions.push({ from: at, to: at + l, len: l, ...info });
          got += l;
          break;
        }
      }
      used += got;
      return got;
    };
    for (const t of open) {
      const rem = left.get(t.id);
      if (!rem || (t.due < key && key !== todayKey)) continue;
      const lead = Math.max(LEAD_DAYS[t.kind] || 7, Math.ceil(t.minutes / (studyMax / 2))); // big jobs start earlier
      if (dayDiff(key, t.due) > lead) continue;
      if (spaced && isTest(t) && !studyToday(t, rem, dayDiff(key, t.due), lead)) continue;
      const daysLeft = Math.max(1, dayDiff(key, t.due)); // the due date itself is only a last resort
      if (tasks >= maxTasks && daysLeft > 1) continue;
      const share = Math.min(rem, rem <= 60 ? rem : Math.max(50, Math.ceil(rem / daysLeft / 5) * 5), studyMax - used);
      if (share < 5) continue;
      const lo = (t.createdAt - date.getTime()) / 60000;
      const hi = t.due === key ? toMin(t.dueTime || "23:59") : Infinity;
      const got = add(share, { taskId: t.id, title: t.title, subject: t.subject, kind: t.kind }, lo, hi);
      if (got) tasks++;
      left.set(t.id, rem - got);
    }
    const review = Math.min(studyMin - used, studyMax - used);
    const classes = [...new Set(blocks.filter((b) => b.kind === "class").map((b) => b.name))];
    if (classes.length && review >= 20) add(review, { taskId: null, title: "Review " + classes.join(", "), subject: "", kind: "review" }, 0, Infinity);
    sessions.sort((a, b) => a.from - b.from);
    const logged = {}, nth = {};
    for (const x of sessions) {
      if (!x.taskId) { x.done = !!S().reviews[key]; continue; }
      const t = open.find((o) => o.id === x.taskId);
      logged[t.id] = (logged[t.id] || 0) + x.len;
      nth[t.id] = (nth[t.id] || 0) + 1;
      x.done = ((t.log || {})[key] || 0) >= logged[t.id] || ((t.sat || {})[key] || 0) >= nth[t.id];
    }
    days[key] = sessions;
  }
  const short = {};
  for (const [id, m] of left) if (m > 0) short[id] = m;
  return { days, short };
}

/** What a day's personal plans changed: habits and study that got a new time or another day. */
export function movedByPlans(date) {
  const key = dayKey(date);
  if (key < dayKey(currentDay()) || !plansOn(key).some((p) => !p.allDay)) return [];
  const read = () => [
    ...planDay(date).map((x) => ({ id: x.h.id, title: x.h.title, at: x.noFit ? null : x.at })),
    ...studyFor(date).filter((x) => x.taskId).map((x) => ({ id: x.taskId, title: x.title, subject: x.subject, kind: x.kind, taskId: x.taskId, at: x.from })),
  ];
  const after = read(), all = S().plans;
  S().plans = all.filter((p) => p.date !== key);
  refresh();
  const before = read();
  S().plans = all;
  refresh();
  const out = [], seen = new Set();
  for (const b of before) {
    if (seen.has(b.id)) continue;
    seen.add(b.id);
    const a = after.find((x) => x.id === b.id);
    if (!a || a.at !== b.at) out.push({ ...b, from: b.at, to: a ? a.at : null });
  }
  return out;
}

export function studyFor(date) {
  if (dayKey(date) < dayKey(currentDay())) return [];
  return studyPlan(date).days[dayKey(date)] || [];
}

// ---------- full days ----------
// Classes can't move, so habits do. When a day is full, in this order:
// another free time that day, then another day this week, then a smaller size.

/** What a habit may do on a full day: "" (Steady decides), "shrink" (stay on its day) or "keep" (never change). */
export const FULL_DAY = { "": "Move it to another day, or make it smaller", shrink: "Keep the day, make it smaller", keep: "Never change it" };

let weeks = new Map();
/** Forget worked out weeks. Called whenever something may have changed. */
export const refresh = () => { weeks = new Map(); };
const autoSize = (h, date) => (weekPlan(date).sizes[dayKey(date)] || {})[h.id];

/** Free minutes left in a day at home, between waking and the bedtime routine. */
export function freeTime(date, items = planDay(date)) {
  const { wake, sleep } = dayBounds(date), lunch = lunchFor(date), end = sleep - 45;
  const used = [...busyFor(date, "home"), ...studyFor(date), ...(lunch ? [lunch] : []), ...items.filter((x) => !x.noFit).map((x) => ({ from: x.at, to: x.at + lenOn(x.h, date) }))].sort((a, b) => a.from - b.from);
  let at = wake, free = 0;
  for (const u of used) { if (u.from > at) free += Math.min(u.from, end) - at > 0 ? Math.min(u.from, end) - at : 0; at = Math.max(at, u.to); }
  return free + Math.max(0, end - at);
}

/** Works out one week: { moves: [{ id, from, to, weekly }], sizes: { day: { habit: size } } }. */
export function weekPlan(date) {
  const start = weekStart(date), wk = dayKey(start);
  if (weeks.has(wk)) return weeks.get(wk);
  const today = currentDay(), todayKey = dayKey(today), alive = (id) => S().habits.find((h) => h.id === id && h.active);
  // days that are over keep what was decided then
  const W = { moves: ((S().moves || {})[wk] || []).filter((m) => m.from < todayKey && alive(m.id)), sizes: {} };
  weeks.set(wk, W); // set first: the steps below ask for this same week while it is being worked out
  if (S().settings.fullDays === false) return W;
  const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(start, i)).filter((d) => dayKey(d) >= todayKey);
  for (const d of days) settle(d, days, W);
  return W;
}

function settle(date, days, W) {
  const key = dayKey(date), o = overrideFor(date) || {};
  if (isDayOff(date) || o.hard || (!blocksFor(date).length && !studyFor(date).length)) return;
  const stuck = new Set(), keep = S().settings.freeMin;
  for (let n = 0; n < 60; n++) {
    const items = planDay(date), open = items.filter((x) => x.auto && !stuck.has(x.h.id) && x.h.full !== "keep" && !(o.size || {})[x.h.id] && !isDone(x.h, date));
    let x = open.find((i) => i.noFit);
    if (!x && freeTime(date, items) < keep) x = open.filter((i) => lenOn(i.h, date) >= 10).sort((a, b) => lenOn(b.h, date) - lenOn(a.h, date))[0]; // no room to breathe: start with the longest
    if (!x) return;
    if (!moveAway(x.h, date, days, W, o) && !shrink(x.h, date, W)) stuck.add(x.h.id);
  }
}

function moveAway(h, date, days, W, o) {
  const key = dayKey(date);
  if (h.full === "shrink" || h.cadence.type === "daily" || (o.stay || []).includes(h.id)) return false;
  if (W.moves.some((m) => m.id === h.id && m.to === key)) return false; // it already moved once
  const later = days.filter((d) => dayKey(d) > key), earlier = days.filter((d) => dayKey(d) < key).reverse();
  if (h.cadence.type === "weekly") { // "3x a week" can skip this day while enough days are left
    const left = later.filter((d) => appliesOn(h, d));
    if (left.length < h.cadence.times - doneInWeek(h, date)) return false;
    W.moves.push({ id: h.id, from: key, to: dayKey(left[0]), weekly: true });
    return true;
  }
  for (const d of [...later, ...earlier]) {
    if (isDue(h, d) || normallyDue(h, d) || !appliesOn(h, d) || isDone(h, d)) continue;
    if (h.area === "body") { // leave rest days: never more than 3 days in a row
      let run = 1;
      const wk = dayKey(weekStart(d)), on = (x) => (dayKey(weekStart(x)) === wk ? isDue(h, x) : normallyDue(h, x)); // never plan another week from here
      for (let i = 1; run < 4 && on(addDays(d, -i)); i++) run++;
      for (let i = 1; run < 4 && on(addDays(d, i)); i++) run++;
      if (run > 3) continue;
    }
    const move = { id: h.id, from: key, to: dayKey(d) };
    W.moves.push(move);
    const items = planDay(d), there = items.find((x) => x.h.id === h.id);
    if (there && !there.noFit && !items.some((x) => x.noFit) && freeTime(d, items) >= S().settings.freeMin) return true;
    W.moves.splice(W.moves.indexOf(move), 1);
  }
  return false;
}

function shrink(h, date, W) {
  const now = sizeFor(h, date), next = { F: "S", S: "M" }[now], key = dayKey(date);
  if (!next || isTiny(h) || h.sizes[next].min >= h.sizes[now].min) return false;
  (W.sizes[key] ||= {})[h.id] = next;
  return true;
}

/** What a full day changed, for showing it: habits that left, arrived, or got smaller. */
export function fullDay(date) {
  const key = dayKey(date), W = weekPlan(date), name = (id) => S().habits.find((h) => h.id === id);
  const list = (test) => W.moves.filter(test).map((m) => ({ h: name(m.id), from: m.from, to: m.to, weekly: m.weekly })).filter((x) => x.h);
  const small = Object.entries(W.sizes[key] || {}).map(([id, size]) => ({ h: name(id), size })).filter((x) => x.h && sizeFor(x.h, date) === x.size && isDue(x.h, date));
  return { left: list((m) => m.from === key && !isDone(name(m.id) || { id: "" }, date)), came: list((m) => m.to === key && !m.weekly), small };
}

/** Plan one day: every due habit gets the free time closest to its usual time.
 *  Returns [{ h, at, from, moved, why, clash, noFit }] sorted by time. */
export function planDay(date) {
  const due = S().habits.filter((h) => !h.count && isDue(h, date));
  const { wake, sleep } = dayBounds(date);
  const items = due.map((h) => {
    const pinned = !!ownTime(h, date);
    return { h, from: habitMinutes(h, date), auto: !pinned && isAuto(h) };
  });
  const study = studyFor(date);
  const lunch = lunchFor(date);
  const taken = [...study.map((x) => ({ from: x.from, to: x.to, name: "study time" })), ...(lunch ? [{ ...lunch, name: "lunch" }] : [])];
  const rank = (x) => (!x.auto ? 0 : x.h.time.mode === "sleep" ? 1 : 2);
  for (const x of [...items].sort((a, b) => rank(a) - rank(b) || a.from - b.from)) {
    x.at = x.from;
    const { h } = x;
    const len = lenOn(h, date);
    const ride = x.auto && placeOf(h) === "commute" && travelFor(date).find((t) => t.to - t.from >= len + 10 && !hits(taken, t.from + 10, t.from + 10 + len));
    if (ride) { // done on the way
      Object.assign(x, { at: ride.from + 10, ride: true });
      taken.push({ from: x.at, to: x.at + len });
      continue;
    }
    const busy = busyFor(date, placeOf(h));
    if (!x.auto) {
      const c = hits(busy, x.at, x.at + len);
      if (c) x.clash = c.name;
    } else {
      const slot = bestSlot(h, x.from, len, busy, taken, wake, sleep);
      if (slot === null) x.noFit = true;
      else {
        x.at = slot;
        x.moved = slot !== x.from;
        if (x.moved) x.why = (hits(busy, x.from, x.from + len) || hits(taken, x.from, x.from + len) || {}).name || "";
      }
    }
    if (!x.noFit) taken.push({ from: x.at, to: x.at + len });
  }
  return items.sort((a, b) => a.at - b.at);
}

function bestSlot(h, ideal, len, busy, taken, wake, sleep) {
  const bedtime = h.time.mode === "sleep";
  const last = (bedtime ? sleep : sleep - 45) - len; // keep the last 45 min for the bedtime routine
  const part = PARTS[h.best];
  let best = null, bestCost = Infinity;
  const tryAt = (t) => {
    if (t < wake || t > last || hits(busy, t, t + len) || hits(taken, t, t + len)) return;
    let cost = t < ideal ? (ideal - t) * 2 : t - ideal; // a bit later beats much earlier
    if (part && (t < part[0] || t >= part[1])) cost += 2000;
    if (h.area === "body" && sleep - (t + len) < 90) cost += 180; // avoid exercise right before bed
    if (cost < bestCost) { bestCost = cost; best = t; }
  };
  tryAt(ideal);
  for (let t = Math.ceil((wake + 5) / 5) * 5; t <= last; t += 5) tryAt(t);
  return best;
}

/** Read pasted lines such as "CPE361 Mon Thu 7:30 AM - 10:30 AM online". */
export function parseBlocks(text) {
  const D = "(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*";
  const T = "(\\d{1,2})(?::(\\d{2}))?\\s*([ap]m)?";
  const re = new RegExp(`^(.+?)\\s+(${D}(?:[\\s,/]+${D})*)\\s+${T}\\s*(?:-|\u2013|to)\\s*${T}\\s*(online)?$`, "i");
  const blocks = [], bad = [];
  const mins = (h, m, ap) => {
    h = Number(h); m = Number(m || 0);
    if (m > 59 || h > 23 || (ap && (h < 1 || h > 12))) return NaN;
    if (ap) h = (h % 12) + (/p/i.test(ap) ? 12 : 0);
    return h * 60 + m;
  };
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = line.match(re);
    const a = m ? mins(m[3], m[4], m[5]) : NaN, b = m ? mins(m[6], m[7], m[8]) : NaN;
    if (!(b > a)) { bad.push(line); continue; }
    const days = [...new Set(m[2].toLowerCase().split(/[\s,/]+/).map((d) => DAY_NAMES.findIndex((n) => d.startsWith(n.toLowerCase()))))];
    blocks.push({ id: uid(), name: m[1], kind: "class", days, start: toHHMM(a), end: toHHMM(b), online: !!m[9] });
  }
  return { blocks, bad };
}

/** A time the user set for this date or this weekday. It never moves. */
const ownTime = (h, date) => ((overrideFor(date) || {}).times || {})[h.id] || (h.dayTimes || {})[date.getDay()];

/** The next free time today for a habit that was missed earlier, or null. */
export function nextFree(h, date, now) {
  const { sleep } = dayBounds(date), len = lenOn(h, date);
  const busy = [...busyFor(date, placeOf(h)), ...studyFor(date).filter((x) => !x.done), ...planDay(date).filter((x) => x.h.id !== h.id && !isDone(x.h, date) && !x.noFit).map((x) => ({ from: x.at, to: x.at + lenOn(x.h, date) }))];
  for (let t = Math.ceil((now + 5) / 5) * 5; t + len <= sleep; t += 5) if (!hits(busy, t, t + len)) return t;
  return null;
}

/** The habit's usual time on a date, before any moving around classes. */
export function habitMinutes(h, date) {
  const { wake, sleep } = dayBounds(date);
  const own = ownTime(h, date);
  if (own) {
    const m = toMin(own);
    return m < dayStart(date) ? m + 1440 : m;
  }
  if (h.time.mode === "fixed") {
    let m = toMin(h.time.at);
    if (m < dayStart(date)) m += 1440; // e.g. 00:30 belongs to tonight, not this morning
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
  if (isDayOff(date)) return false;
  const o = overrideFor(date);
  if (o && (o.skip || []).includes(h.id)) return false;
  return true;
}

/** Due on this date, after full days passed habits on to other days. */
export function isDue(h, date) {
  const key = dayKey(date), moves = weekPlan(date).moves;
  if (moves.some((m) => m.id === h.id && m.from === key)) return isDone(h, date);
  if (moves.some((m) => m.id === h.id && m.to === key && !m.weekly)) return appliesOn(h, date);
  return normallyDue(h, date);
}

/** Due by its own days, before any moving. */
function normallyDue(h, date) {
  if (!appliesOn(h, date)) return false;
  // a habit added at 1 PM isn't late for 7 AM: its first day starts from when it was added
  if (h.createdAt && !h.count && dayKey(new Date(h.createdAt)) === dayKey(date) && habitMinutes(h, date) + 30 < nowMin(new Date(h.createdAt))) return isDone(h, date);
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

/** The simple words people chose, when they still describe the timing. */
export const whenLabel = (h) => (h.auto && h.best && h.time.mode === "wake" && !Object.keys(h.dayTimes || {}).length ? WHENS[h.best] : h.place === "commute" ? WHENS.ride : timeLabel(h.time));

export function dueList(date) {
  return planDay(date);
}

/** The planned time of one habit on a date. */
export function plannedMinutes(h, date) {
  const x = planDay(date).find((i) => i.h.id === h.id);
  return x ? x.at : habitMinutes(h, date);
}

/** status of a habit on a date: done | upcoming | now | late | missed */
export function statusOf(h, date, at) {
  if (isDone(h, date)) return "done";
  const todayKey = dayKey(currentDay());
  const key = dayKey(date);
  if (key < todayKey) return "missed";
  if (key > todayKey) return "upcoming";
  const now = nowOf();
  if (now < at - h.graceMin) return "upcoming";
  if (now <= at + Math.max(h.followUpMin, 0) + h.graceMin) return "now";
  return "late";
}

export function paceText(h, date) {
  if (h.cadence.type !== "weekly") return "";
  return `${Math.min(doneInWeek(h, date), h.cadence.times)}/${h.cadence.times} this week`;
}

/** What was due and what got done on a past or current day. Weekly habits count only when done. */
export function dayRecord(date, doneSet = null) {
  const key = dayKey(date);
  const did = (h) => (doneSet ? doneSet.has(h.id) : isDone(h, date));
  const due = S().habits.filter((h) => !(h.createdAt && dayKey(new Date(h.createdAt)) > key) && (h.cadence.type === "weekly" ? did(h) : wasDue(h, date)));
  const areas = due.filter(did).map((h) => h.area);
  const study = S().tasks.filter((t) => (t.log || {})[key]).length + (S().reviews[key] ? 1 : 0);
  return { due: due.length, done: areas.length, areas: [...areas, ...Array(study).fill("study")] };
}

/**
 * How a day went. Good: 70% done, and at least one of them was real work at Short or Full
 * (a strict habit if any was due, and a camera skip doesn't count). Minimums alone are "kept going".
 */
export function dayResult(date) {
  const key = dayKey(date), r = dayRecord(date), logs = S().logs.filter((l) => l.date === key);
  const due = S().habits.filter((h) => (h.cadence.type === "weekly" ? isDone(h, date) : wasDue(h, date)));
  const strict = due.filter((h) => checkOf(h)), solid = due.filter((h) => !isTiny(h));
  const must = strict.length ? strict : solid.length ? solid : due;
  const real = logs.some((l) => must.some((h) => h.id === l.habitId) && l.size !== "M" && !(strict.length && l.pass));
  const enough = r.due > 0 && r.done / r.due >= 0.7;
  return { ...r, enough, real, strict: strict.length > 0, good: enough && real, need: Math.max(0, Math.ceil(r.due * 0.7) - r.done) };
}

/** Good days so far. Each day is settled when it happens, so later changes never take one away. */
export function goodDays() {
  const today = dayKey(currentDay());
  if (window.previewGood != null) return window.previewGood + (dayResult(currentDay()).good ? 1 : 0);
  const set = S().settings;
  if (set.goodBase === undefined) { // days from before: settle them once, with the old rule
    const byDay = new Map();
    for (const l of S().logs) if (l.date < today) (byDay.get(l.date) || byDay.set(l.date, new Set()).get(l.date)).add(l.habitId);
    let n = 0;
    for (const [key, ids] of byDay) { const r = dayRecord(fromKey(key), ids); if (r.due && r.done / r.due >= 0.7) { n++; S().days[key] = { date: key, ...S().days[key], good: true }; } }
    const now = dayRecord(currentDay());
    set.goodBase = Math.max(0, (set.goodDays || 0) - n - (now.due && now.done / now.due >= 0.7 ? 1 : 0)); // days the old total knew about and the logs don't
  }
  return set.goodBase + Object.entries(S().days).filter(([k, d]) => d.good && k !== today).length + (dayResult(currentDay()).good ? 1 : 0);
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
  const { wake, sleep, wakeMoved } = dayBounds(date);
  if (wakeMoved) out.push({ habitId: null, label: "WAKE UP", time: toHHMM(wake), kind: "main", sort: wake });
  for (const { h, at, noFit } of dueList(date)) {
    if (noFit) continue; // never ring in the middle of a class
    const label = alarmLabel(h);
    out.push({ habitId: h.id, label, time: toHHMM(at), kind: "main", sort: at });
    if (h.followUpMin > 0) {
      let f = at + h.followUpMin;
      const inSleep = f >= sleep;
      for (const b of busyFor(date, placeOf(h))) if (f >= b.from && f < b.to) f = b.to; // wait until class is over
      if (inSleep || f < sleep)
        out.push({ habitId: h.id, label: `${label}: proof missing`, time: toHHMM(f), kind: "followup", sort: f });
    }
  }
  for (const t of travelFor(date))
    if (t.go) out.push({ habitId: null, label: "LEAVE HOME", time: toHHMM(t.from), kind: "main", sort: t.from });
  for (const b of blocksFor(date))
    if (b.kind === "plan" && b.online) out.push({ habitId: null, label: b.name.toUpperCase(), time: toHHMM(b.from), kind: "main", sort: b.from });
  for (const x of studyFor(date))
    if (!x.done) out.push({ habitId: null, label: `STUDY: ${x.title}`, time: toHHMM(x.from), kind: "main", sort: x.from });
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
