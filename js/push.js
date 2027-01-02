// Reminders. The phone works out its own next 7 days and uploads only those (time, title, short text).
// The server sends them on time, even when Steady is closed. It never gets check-ins, reviews or photos.
import * as M from "./model.js";
import { db } from "./db.js";

const SERVER = "https://glyihglrfpnpkdgpaeau.supabase.co/functions/v1/push";
export const KINDS = { leave: "Leaving home", habits: "Habits", study: "Study and plans", sleep: "Wake up and sleep" };
const DEFAULTS = { on: false, device: null, kinds: ["leave", "habits", "study", "sleep"], lead: 15, sent: "", state: "" };
export let prefs = { ...DEFAULTS };

const post = async (body) => {
  const res = await fetch(SERVER, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || out.ok === false) throw new Error(out.error || "The reminder server didn't answer");
  return out;
};
const store = () => db.put("kv", "push", prefs);

/** What this browser can do: "ready", "install" (iPhone, not on the Home Screen yet), "blocked" or "no". */
export function support() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !(matchMedia("(display-mode: standalone)").matches || navigator.standalone)) return "install";
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) return "no";
  return Notification.permission === "denied" ? "blocked" : "ready";
}

/** Every reminder for the next 7 days. Finished things are left out. */
export function upcoming(now = Date.now()) {
  const out = [], today = M.currentDay(), want = (k) => prefs.kinds.includes(k);
  const add = (date, min, title, body, tag) => {
    const at = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, min).getTime();
    if (at > now + 30000 && at < now + 7 * 864e5) out.push({ at: new Date(at).toISOString(), title: title.slice(0, 110), body: body.slice(0, 220), tag: tag.slice(0, 80) });
  };
  for (let i = 0; i < 8; i++) {
    const d = M.addDays(today, i), key = M.dayKey(d), b = M.dayBounds(d);
    if (want("sleep")) {
      add(d, b.wake, "Good morning", "Your first stop is waiting.", `wake-${key}`);
      add(d, b.sleep - 30, "Time to wind down", `Asleep by ${M.fmtTime(b.sleep)} keeps tomorrow easier.`, `sleep-${key}`);
    }
    if (want("leave")) for (const t of M.travelFor(d)) if (t.go) {
      if (prefs.lead > 0) add(d, t.from - prefs.lead, `Leave in ${prefs.lead} min`, `For ${t.first || "your next stop"}. Go at ${M.fmtTime(t.from)}.`, `leave-${key}-${t.from}`);
      add(d, t.from, "Time to leave", `Arrive by ${M.fmtTime(t.arrive || t.to)}.`, `leave-${key}-${t.from}`);
    }
    if (want("habits")) for (const x of M.dueList(d)) if (!x.noFit && !M.isDone(x.h, d)) {
      const s = x.h.sizes[M.sizeFor(x.h, d)], least = x.h.sizes.M.min;
      add(d, x.at, x.h.title, M.isTiny(x.h) ? "One tap and it's done." : M.checkOf(x.h) ? `${s.min} min today, with the camera.` : s.min > least ? `${s.min} min today. Even ${least} min counts.` : `Just ${s.min} min.`, `habit-${key}-${x.h.id}`);
    }
    // all-day counters: at most four nudges, only while behind, none in the last two hours
    if (want("habits")) for (const h of M.countersOn(d)) {
      const from = b.wake + 30, to = b.sleep - 120, have = M.countOf(h, d), goal = h.count.goal;
      for (let q = 1; q <= 4; q++) { const aim = Math.ceil((goal * q) / 4); if (have < aim) add(d, Math.round(from + ((to - from) * q) / 4), h.title, `Try to be at ${aim} of ${goal} ${h.count.unit} by now.`, `count-${key}-${h.id}`); }
    }
    if (want("study")) {
      for (const x of M.studyFor(d)) if (!x.done) add(d, x.from, `Study: ${x.title}`, `${x.len} min planned. Even 5 min counts.`, `study-${key}-${x.from}`);
      for (const p of M.blocksFor(d)) if (p.kind === "plan" && p.online) add(d, p.from, p.name, "Starting now.", `plan-${key}-${p.id}`);
    }
  }
  return out.sort((a, b) => a.at.localeCompare(b.at)).slice(0, 300);
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
async function subscription() {
  const reg = await navigator.serviceWorker.ready, old = await reg.pushManager.getSubscription();
  if (old) return old;
  const { publicKey } = await post({ action: "key" });
  return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
}
async function upload() {
  const reminders = upcoming(), sub = (await subscription()).toJSON();
  // also send again once a day, so the server knows this phone is still in use
  const mark = JSON.stringify([M.dayKey(new Date()), sub.endpoint, reminders]);
  if (mark === prefs.sent) return;
  await post({ action: "save", device: prefs.device, subscription: { endpoint: sub.endpoint, keys: sub.keys }, reminders });
  prefs.sent = mark;
}

/** Must be called from a tap, because the phone shows its own permission question. */
export async function turnOn() {
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notifications weren't allowed");
  prefs.device ||= [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
  prefs.sent = "";
  await upload();
  Object.assign(prefs, { on: true, state: "ok" });
  await store();
  await test();
}
export async function turnOff() {
  await post({ action: "off", device: prefs.device });
  const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription();
  if (sub) await sub.unsubscribe();
  Object.assign(prefs, { on: false, sent: "", state: "", device: null });
  await store();
}
export const test = () => post({ action: "test", device: prefs.device });
export async function setPrefs(patch) { Object.assign(prefs, patch); await store(); sync(0); }

let timer = 0;
/** Upload again shortly after anything changes. A failed upload is retried on the next change or when the app is opened. */
export function sync(wait = 500) {
  if (!prefs.on || window.previewMode) return;
  clearTimeout(timer);
  timer = setTimeout(async () => {
    try { await upload(); prefs.state = "ok"; } catch (e) { console.warn("Reminders not updated", e); prefs.state = "waiting"; }
    store();
  }, wait);
}
export async function init() {
  if (window.previewMode) return;
  prefs = { ...DEFAULTS, ...(await db.get("kv", "push").catch(() => null)) };
  sync();
}
