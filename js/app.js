import * as M from "./model.js";
import { AUTHOR, lineFor } from "./quotes.js";
import * as P from "./proof.js";
import { icon } from "./icons.js";
import * as Push from "./push.js";
import * as R from "./reps.js";
import { takePhoto } from "./camera.js";
import { runWorkout } from "./workout.js";
import { viewSetup, setupClick, setupChange, setupSubmit } from "./setup.js";
import { jeep, rider, partArt, PARTS, PAINTS, FOLK_NAMES } from "./jeep.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const D = () => M.state.data;
const MOODS = ["Awful", "Low", "Okay", "Good", "Great"];
const TABS = [["today", "Today"], ["plan", "Plan"], ["study", "Calendar"], ["habits", "Habits"], ["jeep", "My jeep"]];

const ui = {
  view: "today",
  planDate: null, // day shown in Plan, today when empty
  calDate: null, // selected day in the calendar, today when empty
  calMonth: null, // first day of the month on screen
  calSubject: "", // only show this subject, "@school" or "@me"
  board: null, // the thing on the signboard, when the user picked one
  size: {}, // size picked for a study session
  aboard: null, // what was already on the jeep, so only new passengers hop on
  open: new Set(), // which folded sections are open
  proof: null, // { habitId, code, analysed, file }
};

const currentDay = M.currentDay;
const planKey = () => ui.planDate || M.dayKey(currentDay());

async function commit() {
  M.snapshotToday();
  await M.save();
  Push.sync();
  render();
}

/** Short message at the bottom. Pass undo to offer taking the last action back. */
function toast(msg, undo = null, art = "") {
  const t = $("#toast");
  t.innerHTML = `${art}<span>${esc(msg)}</span>${undo ? `<button data-action="undo-toast">Undo</button>` : ""}`;
  toast.undo = undo;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.classList.remove("show"); toast.undo = null; }, undo ? 6000 : 2600);
}

/** Do something that removes data, and keep a copy so it can be taken back. */
async function withUndo(msg, fn) {
  const before = JSON.stringify(D());
  fn();
  closeModal();
  await commit();
  toast(msg, () => { M.state.data = JSON.parse(before); });
}

/** Change one date without touching the normal week. */
function setDay(date, patch) {
  const k = M.dayKey(date);
  D().overrides[k] = { ...D().overrides[k], ...patch };
}

/** End of a plan in minutes; a plan that ends after midnight runs into the next day. */
const planEnd = (p) => M.toMin(p.end) + (M.toMin(p.end) <= M.toMin(p.start) ? 1440 : 0);

const dur = (m) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}` : `${m}m`);
const shortDate = (k) => M.fromKey(k).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

/** Say what the session is for, so study time is never mistaken for the exam itself. */
const fullName = (x) => (x.subject && M.isTest(x) ? `${x.subject} ${x.title}` : x.title);
const sessionName = (x) => (!x.taskId ? x.title : M.isTest(x) ? `Study for ${fullName(x)}` : `Work on ${x.title}`);

const kindTile = (t) => `<span class="tile" style="${tint(t.subject)};background:var(--tint)">${icon(t.kind)}</span>`;
const kindLine = (t) => (t.subject ? `${esc(t.subject)} ${M.TASK_KINDS[t.kind].toLowerCase()}` : M.TASK_KINDS[t.kind]);
const planTile = `<span class="tile mine">${icon("plan")}</span>`;
const planTime = (p) => (p.allDay ? "All day" : `${M.fmtTime(M.toMin(p.start))} to ${M.fmtTime(M.toMin(p.end))}${p.online ? ", at home" : ""}`);
const daysUntil = (key) => Math.round((M.fromKey(key) - M.fromKey(M.dayKey(currentDay()))) / 86400000);
const untilText = (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n < 0 ? `${-n} ${n === -1 ? "day" : "days"} late` : `In ${n} days`);

/** Each subject keeps its own soft color, in the order the subjects were added. */
function tint(name) {
  const names = [...new Set(D().blocks.filter((b) => b.kind === "class").map((b) => b.name))];
  const i = names.indexOf(name);
  return i < 0 ? "--tint:var(--line)" : `--tint:var(--c${i % 8})`;
}
/** Let long codes such as CPEPE361 wrap between the letters and the number. */
const codeName = (n) => esc(n).replace(/([A-Za-z]{2,})(\d{2,})/g, "$1<wbr>$2");

// ======================= THE ROAD =======================
// Everything finished is a passenger. The next one waits at the stop.

const phaseOf = (now) => { const m = now % 1440; return m < 315 || m >= 1110 ? "night" : m < 480 ? "dawn" : m < 1005 ? "noon" : "dusk"; };
const wave = (f, H) => `M0 ${H}` + [...Array(61)].map((_, i) => `L${((i * 1000) / 60).toFixed(0)} ${(H - f(i / 60)).toFixed(1)}`).join("") + `L1000 ${H}Z`;
const LAND = `<svg class="land" viewBox="0 0 1000 150" preserveAspectRatio="none">
  <path class="far" d="${wave((x) => 92 + Math.max(0, 44 * Math.sin(x * 17 + 1) * Math.sin(x * 3.1 + 0.2)) + Math.max(0, 14 * Math.sin(x * 41)), 150)}"/>
  <path class="sea" d="M0 60H1000V150H0Z"/><path class="sand" d="${wave((x) => 44 + 5 * Math.sin(x * 9 + 2), 150)}"/><path class="near" d="${wave((x) => 32 + 6 * Math.sin(x * 7), 150)}"/></svg>`;

/** How many parts are on the jeep now. A new part waits until the user puts it on. */
const partsOn = () => Math.min(D().settings.welcomed || 0, PARTS.length);
const partsEarned = () => PARTS.filter((p) => p.days <= M.goodDays()).length;

function road(now, on, seats, next) {
  const { name, paint } = D().settings.jeep;
  const phase = phaseOf(now), t = Math.min(1, Math.max(0, (now - 315) / 795));
  const go = on.some((p) => p.fresh);
  return `<div class="scene ${go ? "go" : ""}" aria-hidden="true">
    <i class="sun" style="left:${(12 + t * 76).toFixed(0)}%;top:${(58 - Math.sin(Math.PI * t) * 27).toFixed(0)}%"></i>
    ${phase === "night" ? [[6, 38], [17, 46], [31, 33], [42, 41], [71, 36], [82, 45], [93, 32]].map(([x, y]) => `<i class="star" style="left:${x}%;top:${y}%"></i>`).join("") : `<i class="cloud" style="left:44%;top:26%"></i><i class="cloud b" style="left:76%;top:40%"></i>`}
    ${LAND}<i class="asphalt"></i>
    <div class="ride">${jeep({ on, seats, parts: partsOn(), name, paint })}${next ? `<span class="wait">${rider(next, on.length)}<i></i></span>` : ""}</div></div>`;
}

// ======================= TODAY =======================

const studyMin = (x) => ({ F: x.len, S: Math.min(25, x.len), M: 5 });
const STUDY_WHAT = { F: "", S: "One focused round.", M: "Open it and do one item." };

/** Habits and study sessions of a day as one list of stops. */
function stopsOf(day) {
  return [
    ...M.dueList(day).map((x) => {
      const size = M.sizeFor(x.h, day), done = M.isDone(x.h, day);
      return { ...x, key: x.h.id, title: x.h.title, area: x.h.area, size, mins: Object.fromEntries(Object.entries(x.h.sizes).map(([k, v]) => [k, v.min])), what: x.h.sizes[size].what, done, to: x.at + x.h.sizes[size].min, back: !done && M.comeback(x.h, day) };
    }),
    ...M.studyFor(day).map((x, i) => {
      const key = `study-${i}`, size = ui.size[key] || "F", mins = studyMin(x);
      return { study: x, key, title: sessionName(x), area: "study", size, mins, what: STUDY_WHAT[size], done: x.done, at: x.from, to: x.from + x.len, sub: x.taskId && x.subject && !M.isTest(x) ? x.subject : "" };
    }),
  ].sort((a, b) => a.at - b.at);
}
const isLate = (s, day, now) => !s.done && !s.noFit && (s.h ? M.statusOf(s.h, day, s.at) === "late" : now > s.to + 30);
const fixedOf = (day) => [
  ...M.blocksFor(day).map((b) => ({ at: b.from, to: b.to, title: b.name, kind: b.kind, online: b.online })),
  ...M.travelFor(day).map((t) => ({ at: t.from, to: t.to, title: t.go ? "On the way" : "Going home", travel: true, go: t.go, arrive: t.arrive || t.to })),
].sort((a, b) => a.at - b.at);

function goalText(day) {
  const r = M.dayResult(day);
  if (!r.due) return "";
  if (r.need > 0) return `${r.need} more ${r.need === 1 ? "habit" : "habits"} for a good day`;
  if (!r.real) return r.strict ? "Now one strict habit at Short or Full" : "Now one habit at Short or Full";
  return "Good day reached";
}

/** Habits counted all day, like glasses of water. */
const counters = (day) => M.countersOn(day).map((h) => {
  const n = M.countOf(h, day), goal = h.count.goal, m = M.marks(h);
  return `<div class="counter">${rider(h.area)}<span class="grow"><span class="title">${esc(h.title)}</span><span class="sub">${n} of ${goal} ${esc(h.count.unit)}${n >= goal ? ", done" : n >= m.M ? ", counts already" : ""}</span>
    <span class="dots" aria-hidden="true">${[...Array(goal)].map((_, i) => `<i class="${i < n ? "y" : ""}"></i>`).join("")}</span></span>
    ${n < goal ? `<button class="plus" data-action="count-add" data-id="${h.id}" aria-label="Add one to ${esc(h.title)}">+</button>` : ""}</div>`;
}).join("");

function viewToday() {
  const day = currentDay(), now = M.nowOf(), key = M.dayKey(day);
  const stops = stopsOf(day), fixed = fixedOf(day), all = M.countersOn(day), res = M.dayResult(day);
  const todo = stops.filter((s) => !s.done && !s.noFit), late = todo.filter((s) => isLate(s, day, now));
  const busy = fixed.find((f) => f.at <= now && now < f.to);
  const ahead = todo.filter((s) => !late.includes(s));
  const cur = ahead.find((s) => s.at <= now && now < s.to) || (busy ? null : ahead[0]) || (busy ? null : late[0]);
  const picked = todo.find((s) => s.key === ui.board);
  const main = picked || cur;
  const was = ui.aboard, on = [...stops.filter((s) => s.done), ...all.filter((h) => M.isDone(h, day)).map((h) => ({ area: h.area, key: h.id }))].map((s) => ({ area: s.area, key: s.key, fresh: !!was && was.day === key && !was.set.has(s.key) }));
  ui.aboard = { day: key, set: new Set(on.map((p) => p.key)) };
  const leave = M.travelFor(day).find((t) => t.go && t.from > now && t.from - now <= 180);
  const nextArea = (main || ahead[0] || late[0] || {}).area;
  const off = M.isDayOff(day) && M.plansOn(key).find((p) => p.allDay);

  // everything still open, once: what passed first, then what is coming
  const left = [...late, ...ahead].filter((s) => s !== main), seats = stops.length + all.length, wide = matchMedia("(min-width: 860px)").matches;
  const row = (s) => `<button class="row" data-action="open-stop" data-id="${s.key}"><span class="tile">${icon(s.area)}</span><span class="grow"><span class="title">${esc(s.title)}</span><span class="sub">${late.includes(s) ? `Was ${M.fmtTime(s.at)}` : M.fmtTime(s.at)}</span></span><span class="when">${s.h && M.isTiny(s.h) ? "1 tap" : dur(s.mins[s.size])}</span></button>`;

  return `
  <section class="top-scene ${phaseOf(now)}">
    ${road(now, on, seats, nextArea)}
    <header>
      <div><h1>${day.toLocaleDateString("en-US", { weekday: "long" })}</h1><p>${day.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${M.fmtTime(now)}</p></div>
      <div class="head-right">${leave ? `<p class="leave"><b>${dur(leave.from - now)}</b> until you leave</p>` : D().profiles.length > 1 ? `<button class="chip" data-action="open-mode">${esc(M.profileFor(day).name)}</button>` : ""}<button class="gear" data-action="goto" data-view="more" aria-label="Settings">${icon("gear")}</button></div>
    </header>
  </section>
  <p class="goal"><b>${res.due ? `${res.done} of ${res.due} habits` : ""}</b><span>${goalText(day)}</span></p>
  <div class="cols today">
    <div class="side">
      <section class="board">${off ? `<p class="when">All day</p><h2>${esc(off.title)}</h2><p>Habits and study are paused. Today never counts as a miss.</p>`
    : main ? boardBody(main, day, now, late.includes(main))
    : busy ? busyBody(busy, ahead[0] || late[0])
    : all.some((h) => !M.isDone(h, day)) ? `<p class="when">All stops done</p><h2>${esc(all.find((h) => !M.isDone(h, day)).title)}</h2><p>That's what's left, a little at a time until bed.</p>`
    : seats ? `<p class="when">Last stop</p><h2>${on.length === seats ? "Full jeep" : "That's the day"}</h2><p>${on.length} of ${seats} rode with you today. Close it with your evening review, then rest.</p>`
    : D().habits.length ? `<h2>Nothing due today</h2><p>Your next habits are in Plan.</p>` : `<h2>Your jeep is empty</h2><p>Start with one habit so small you could do it half asleep.</p><button class="btn main" data-action="new-habit">Add a habit</button>`}</section>
      ${off ? "" : counters(day)}
      ${(!D().settings.askStrict && newPart()) || asks()}
      ${left.length && !off ? `<section class="todo"><h2>Left today</h2>${left.slice(0, 4).map(row).join("")}${left.length > 4 ? fold("more", `${left.length - 4} more`, "", left.slice(4).map(row).join("")) : ""}</section>` : ""}
    </div>
    <div class="route-col">
      ${fullNote(day)}
      <div class="folds">${fold("route", "Full day", `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`, `<p class="muted">Tap a time to change it.</p>${route(day, stops, now)}`, wide)}${endOfDay(day, key, now)}</div>
      ${comingUp()}
      ${quote(day)}
    </div>
  </div>`;
}

/** One small request at a time: choosing strict habits once, or backing up every two weeks. */
function asks() {
  const set = D().settings, ago = (k) => (k ? (Date.now() - k) / 864e5 : 999);
  if (set.askStrict) return `<section class="ask"><h2>Which habits should be strict?</h2><p>Strict means the camera checks it every time, even at Minimum. Everything else is now one tap.</p><button class="btn small" data-action="ask-strict">Choose</button></section>`;
  if (!window.previewMode && D().logs.length >= 15 && ago(set.exportedAt) > 14 && ago(set.askedBackup) > 5) return `<section class="ask"><h2>Keep your progress safe</h2><p>Everything is only on this device. If it's lost, so are your ${D().logs.length} check-ins.</p><div class="pair"><button class="btn small" data-action="export">Export backup</button><button class="btn small ghost" data-action="backup-later">Later</button></div></section>`;
  return "";
}

/** The signboard: one thing, three sizes, one button. Also used in the sheet for any other stop. */
function boardBody(s, day, now, late) {
  const wait = s.at - now, check = s.h && M.checkOf(s.h), tiny = s.h && M.isTiny(s.h), passes = M.passesLeft();
  const when = late ? `Was ${M.fmtTime(s.at)}` : wait > 0 ? `Next stop in ${dur(wait)}, ${M.fmtTime(s.at)}` : now < s.to ? `Now, until ${M.fmtTime(s.to)}` : `Now, planned for ${M.fmtTime(s.at)}`;
  const work = check === "workout" && s.h.workout ? s.h.workout : null;
  const text = s.back && !tiny ? `Missed last time, so start small. ${s.size === "M" && s.what ? `${s.what}, and` : "Any size, and"} you're back on the route.` : work ? workText(work, s.size) : s.what || (s.ride ? "Do this one while you travel." : s.sub || "");
  return `
  <p class="when">${when}${check ? ` <span class="badge">Strict</span>` : ""}</p>
  <h2>${esc(s.title)}</h2>
  ${text ? `<p>${esc(text)}</p>` : ""}
  ${tiny ? "" : `<div class="sizes" role="radiogroup" aria-label="Size">${Object.entries(M.SIZES).map(([k, l]) => `<button role="radio" aria-checked="${k === s.size}" data-action="size" data-id="${s.key}" data-size="${k}"><b>${dur(s.mins[k])}</b>${l}</button>`).join("")}</div>`}
  <button class="btn main" data-action="finish" data-id="${s.key}">${work ? "Start workout" : check ? "Take photo and finish" : "Done"}</button>
  <div class="links">
    ${s.h ? `${late ? `<button class="link" data-action="later" data-id="${s.key}">Later today</button>` : `<button class="link" data-action="open-time" data-what="habit" data-id="${s.key}">Change time</button>`}<button class="link" data-action="skip" data-id="${s.key}">Not today (${passes} left)</button>`
    : s.study.taskId ? `<button class="link" data-action="open-study" data-id="${s.study.taskId}" data-len="${s.study.len}">Log a different time</button>` : ""}
  </div>`;
}

function busyBody(b, next) {
  return `<p class="when">${b.travel && b.go && b.arrive < b.to ? `Arrive by ${M.fmtTime(b.arrive)}` : `Until ${M.fmtTime(b.to)}`}</p>
  <h2>${esc(b.title)}</h2>
  <p>${next ? `Next stop: ${esc(next.title)}, ${M.fmtTime(next.at)}` : "Nothing else is waiting."}</p>
  ${next ? `<button class="btn main quiet" data-action="open-stop" data-id="${next.key}">Do it early</button>` : ""}`;
}

function newPart() {
  const n = partsOn();
  if (partsEarned() <= n) return "";
  const p = PARTS[n];
  return `<section class="newpart">${partArt(n, D().settings.jeep)}<div><h2>${p.name}</h2><p>You earned this with ${p.days} good ${p.days === 1 ? "day" : "days"}. It stays, even after a bad week.</p><button class="btn small" data-action="welcome">Put it on my jeep</button></div></section>`;
}

const timeBtn = (min, what, id = "", date) => {
  const [t, half] = M.fmtTime(min).split(" ");
  return `<button class="time" data-action="open-time" data-what="${what}" data-id="${id}" data-date="${M.dayKey(date)}" aria-label="Change ${M.fmtTime(min)}">${t}<small>${half}</small></button>`;
};
const timeText = (min) => { const [t, half] = M.fmtTime(min).split(" "); return `<span class="time">${t}<small>${half}</small></span>`; };

/** The day as one line from waking to sleeping. now is null when it is not today. */
function route(day, stops, now = null) {
  const live = now !== null, b = M.dayBounds(day), sp = M.sleepPlan(day), lunch = M.lunchFor(day), trips = M.travelFor(day), key = M.dayKey(day);
  const home = trips.find((t) => !t.go && t.from >= 720);
  const noLunch = !lunch && !M.lunchPlanned(day) && home && D().settings.lunchMin > 0;
  const stop = (at, to, cls, time, inner, extra = "") => ({ at, to, cls, html: `<li class="${cls}">${time}<i class="dot"></i>${inner}${extra}</li>` });
  const text = (title, sub = "", warn = "") => `<span class="grow"><span class="title">${title}</span>${sub ? `<span class="sub">${sub}</span>` : ""}${warn ? `<span class="sub warn">${warn}</span>` : ""}</span>`;
  const need = M.latestWake(day);
  let firstGo = true;
  const rows = [
    stop(b.wake, b.wake, "end", timeBtn(b.wake, "wake", "", day), text("Wake up", b.own ? "Your own time" : b.wakeMoved ? `${b.wake < b.usualWake ? "Earlier" : "Later"} than your usual ${M.fmtTime(b.usualWake)}` : "", b.own && b.wake > need && need < 1440 ? `${dur(b.wake - need)} less than you need to get ready and leave` : "")),
    ...trips.map((t) => { const own = t.go && firstGo; if (t.go) firstGo = false; return stop(t.from, t.to, "small", own ? timeBtn(t.from, "leave", "", day) : timeText(t.from), text(t.go ? "Leave home" : "Travel home", t.go ? `Arrive ${M.fmtTime(t.arrive)}` : `Home ${M.fmtTime(t.to)}`, t.clash ? `${esc(t.clash)} starts while you are travelling` : "")); }),
    ...(lunch ? [stop(lunch.from, lunch.to, "small", timeText(lunch.from), text("Lunch", `Until ${M.fmtTime(lunch.to)}`))] : []),
    ...(noLunch ? [stop(home.from - 1, home.from, "small", timeText(home.from), text("Lunch", "", "No time to sit down. Bring food."))] : []),
    ...stops.map((s) => {
      const habitSub = s.done ? (s.size === "F" ? "" : `${M.SIZES[s.size]} size`) : [s.h && M.isTiny(s.h) ? "" : dur(s.mins[s.size]), s.ride ? "on the way" : "", !live && s.moved ? `usually ${M.fmtTime(s.from)}` : ""].filter(Boolean).join(", ");
      const body = `<${live ? `button data-action="${s.done ? "view-proof" : "open-stop"}" data-id="${s.key}"` : "span"} class="grow"><span class="title">${esc(s.title)}</span>${habitSub ? `<span class="sub">${habitSub}</span>` : ""}${!s.done && s.noFit ? `<span class="sub warn">No free time. Pick a smaller size or skip it.</span>` : !s.done && s.clash ? `<span class="sub warn">Clashes with ${esc(s.clash)}</span>` : ""}</${live ? "button" : "span"}>`;
      return { todo: !s.done, ...stop(s.at, s.to, `stop ${s.done ? "done" : ""}`, s.noFit ? `<span class="time">None</span>` : s.h ? timeBtn(s.at, "habit", s.key, day) : timeText(s.at), body, s.done ? rider(s.area) : `<span class="tile">${icon(s.area)}</span>`) };
    }),
    ...M.tasksOn(key).filter((t) => !t.done).map((t) => ({ todo: !M.isTest(t), ...stop(M.toMin(t.dueTime), M.toMin(t.dueTime), "stop", timeText(M.toMin(t.dueTime)), text(M.isTest(t) ? esc(t.title) : `Submit ${esc(t.title)}`, kindLine(t)), kindTile(t)) })),
    ...M.blocksFor(day).map((x) => stop(x.from, x.to, "class", timeText(x.from), `<button class="slotcard ${x.kind === "plan" ? "mine" : ""}" style="${tint(x.name)}" data-action="${x.kind === "plan" ? "edit-plan" : "edit-block"}" data-id="${x.id}" data-date="${key}"><b>${esc(x.name)}</b><span>Until ${M.fmtTime(x.to)}${x.online ? (x.kind === "plan" ? ", at home" : ", online") : ""}${x.changed ? ", moved today" : ""}</span></button>`)),
    stop(b.sleep, b.sleep, "end", timeBtn(b.sleep, "sleep", "", day), text("Asleep", `${dur(sp.hours)} until ${M.fmtTime(sp.up)}`, sp.short ? (sp.possible ? "" : `You get home late, so ${dur(sp.most)} is the most you can sleep`) : ""), sp.short && sp.possible && sp.best > (live ? now : 0) ? `<button class="btn small ghost" data-action="use-sleep" data-date="${key}">Use ${M.fmtTime(sp.best)}</button>` : ""),
  ].sort((x, y) => x.at - y.at || (x.cls === "end" ? -1 : 1));
  const past = live ? rows.filter((r) => !r.todo && r.to < now) : [], rest = rows.filter((r) => !past.includes(r));
  if (live) for (const r of rest) if (r.at <= now && now < r.to) r.html = r.html.replace('<li class="', '<li class="current ');
  return `${past.length ? fold("past", "Earlier today", String(past.length), `<ol class="route">${past.map((r) => r.html).join("")}</ol>`) : ""}<ol class="route">${rest.map((r) => r.html).join("")}</ol>`;
}

/** On a full day, say plainly what moved or got smaller, and let the user take it back. */
function fullNote(d) {
  const f = M.fullDay(d), key = M.dayKey(d), day = (k) => M.fromKey(k).toLocaleDateString("en-US", { weekday: "long" });
  if (!f.left.length && !f.small.length && !f.came.length) return "";
  const parts = [f.left.length ? `${f.left.length} moved to another day` : "", f.small.length ? `${f.small.length} made smaller` : "", f.came.length ? `${f.came.length} added from a full day` : ""].filter(Boolean);
  const line = (text, btn) => `<li><span>${text}</span>${btn}</li>`;
  return `<div class="fullday"><p><b>${f.left.length || f.small.length ? "This day is full." : "Helping out a full day."}</b> ${parts.join(", ").replace(/^./, (c) => c.toUpperCase())}.</p>
    <details data-fold="full-${key}" ${ui.open.has(`full-${key}`) ? "open" : ""}><summary>See what changed</summary><ul>
    ${f.left.map((x) => line(`<b>${esc(x.h.title)}</b> ${x.weekly ? "can wait for another day this week" : `moved to ${day(x.to)}`}`, `<button class="link" data-action="stay" data-id="${x.h.id}" data-date="${key}">Keep it here</button>`)).join("")}
    ${f.small.map((x) => line(`<b>${esc(x.h.title)}</b> is ${M.SIZES[x.size]}, ${dur(x.h.sizes[x.size].min)}`, `<button class="link" data-action="full-size" data-id="${x.h.id}" data-date="${key}">Use Full</button>`)).join("")}
    ${f.came.map((x) => line(`<b>${esc(x.h.title)}</b> came from ${day(x.from)}`, M.fromKey(x.from) >= M.fromKey(M.dayKey(currentDay())) ? `<button class="link" data-action="stay" data-id="${x.h.id}" data-date="${x.from}">Move it back</button>` : "")).join("")}
    </ul></details></div>`;
}

function endOfDay(day, key, now) {
  const entry = M.entryFor(day);
  return fold("review", "Evening review", entry.mood ? MOODS[entry.mood - 1] : "", `
    <form data-form="reflect" data-date="${key}">
      <div class="days moods">${MOODS.map((m, i) => `<label><input type="radio" name="mood" value="${i + 1}" ${entry.mood === i + 1 ? "checked" : ""}><span>${m}</span></label>`).join("")}</div>
      <label>What went well<textarea name="wentWell" rows="2">${esc(entry.wentWell)}</textarea></label>
      <label>What to do better tomorrow<textarea name="doBetter" rows="2">${esc(entry.doBetter)}</textarea></label>
      <button class="btn">Save review</button>
    </form>`, now >= 1140);
}
const quote = (day) => { const l = lineFor(day); return `<figure class="quote"><blockquote>${esc(l.text)}</blockquote><figcaption>${AUTHOR}, ${l.source}</figcaption></figure>`; };

/** A section that stays folded until it is needed. */
function fold(id, title, note, body, open = false) {
  return `<details class="fold" data-fold="${id}" ${ui.open.has(id) || (open && !ui.open.has(`-${id}`)) ? "open" : ""}><summary><span>${title}</span><span class="note">${note}</span></summary><div class="inner">${body}</div></details>`;
}

/** The next few dates, shown on Today. */
function comingUp() {
  const list = [
    ...M.openTasks().map((t) => ({ date: t.due, at: t.dueTime, title: t.title, sub: kindLine(t), tile: kindTile(t), school: true })),
    ...D().plans.filter((p) => daysUntil(p.date) >= 0).map((p) => ({ date: p.date, at: p.allDay ? "" : p.start, title: p.title, sub: planTime(p), tile: planTile })),
  ].filter((x) => daysUntil(x.date) <= 7).sort((a, b) => (a.date + a.at).localeCompare(b.date + b.at)).slice(0, 3);
  if (!list.length) return "";
  return `<section><h2>Coming up</h2>${list.map((t) => `
    <button class="row" data-action="open-date" data-date="${t.date}">${t.tile}<span class="grow"><span class="title">${esc(t.title)}</span><span class="sub">${t.sub}</span></span><span class="when ${t.school && daysUntil(t.date) <= 1 ? "warn" : ""}">${untilText(daysUntil(t.date))}</span></button>`).join("")}</section>`;
}

const pageTop = (title, right = "") => `<header class="top"><h1>${title}</h1><div>${right}<button class="gear" data-action="goto" data-view="more" aria-label="Settings">${icon("gear")}</button></div></header>`;

// ======================= CALENDAR =======================

function calendar(plan) {
  const todayKey = M.dayKey(currentDay());
  const sel = ui.calDate || todayKey;
  const first = ui.calMonth ? M.fromKey(ui.calMonth) : new Date(M.fromKey(sel).getFullYear(), M.fromKey(sel).getMonth(), 1);
  const start = M.weekStart(first);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
  const cells = Math.ceil((Math.round((last - start) / 86400000) + 1) / 7) * 7;
  const subjects = [...new Set([...D().blocks.filter((b) => b.kind === "class").map((b) => b.name), ...D().tasks.map((t) => t.subject)])].filter(Boolean);
  const f = ui.calSubject;
  const shown = (key) => (f === "@me" ? [] : M.tasksOn(key).filter((t) => !f || f === "@school" || t.subject === f));
  const mine = (key) => (!f || f === "@me" ? M.plansOn(key) : []);
  const sessionsOn = (key) => (f === "@me" ? [] : (plan.days[key] || []).filter((x) => x.taskId && (!f || f === "@school" || x.subject === f)));
  const cell = (d) => {
    const key = M.dayKey(d), list = shown(key), own = mine(key);
    const study = sessionsOn(key).length > 0;
    const marks = [...list.map((t) => `<span class="mark ${t.done ? "over" : ""}" style="${tint(t.subject)}">${icon(t.kind)}<em>${codeName(t.subject || t.title)}</em></span>`), ...own.map((p) => `<span class="mark mine">${icon("plan")}<em>${esc(p.title)}</em></span>`)];
    const cls = ["cell", d.getMonth() !== first.getMonth() && "out", key === todayKey && "istoday", key === sel && "sel", list.some((t) => t.kind === "exam" && !t.done) && "major"].filter(Boolean).join(" ");
    const label = `${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}${[...list.map((t) => `${t.title} ${kindLine(t)}`), ...own.map((p) => `${p.title}, personal plan`)].map((x) => `, ${x}`).join("")}${study ? ", study planned" : ""}`;
    return `<button class="${cls}" data-action="pick-date" data-date="${key}" aria-label="${esc(label)}" aria-pressed="${key === sel}">
      <span class="num">${d.getDate()}</span>
      <span class="marks">${marks.slice(0, 4).join("")}${marks.length > 4 ? `<small>+${marks.length - 4}</small>` : ""}</span>
      ${study ? `<i class="planned"></i>` : ""}</button>`;
  };
  const day = M.fromKey(sel);
  const onDay = shown(sel);
  const own = mine(sel);
  const sessions = sessionsOn(sel);
  const moved = own.length ? M.movedByPlans(day) : [];
  const overlap = (p) => (p.allDay ? "" : (M.blocksFor(day).find((b) => b.id !== p.id && b.from < planEnd(p) && b.to > M.toMin(p.start)) || {}).name);
  return `
  <section class="cal">
    <div class="calhead">
      <h2>${first.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</h2>
      <div class="steps">
        ${M.dayKey(first).slice(0, 7) !== todayKey.slice(0, 7) ? `<button class="link" data-action="cal-today">Today</button>` : ""}
        <button class="step back" data-action="cal-month" data-to="${M.dayKey(new Date(first.getFullYear(), first.getMonth() - 1, 1))}" aria-label="Previous month"></button>
        <button class="step" data-action="cal-month" data-to="${M.dayKey(new Date(first.getFullYear(), first.getMonth() + 1, 1))}" aria-label="Next month"></button>
      </div>
    </div>
    <select class="filter" data-action="cal-subject" aria-label="Show">${[["", "Show everything"], ["@school", "School only"], ["@me", "Personal plans only"], ...subjects.map((n) => [n, `${n} only`])].map(([v, l]) => `<option value="${esc(v)}" ${v === f ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>
    <div class="month">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<b>${M.DAY_NAMES[d]}</b>`).join("")}${[...Array(cells)].map((_, i) => cell(M.addDays(start, i))).join("")}</div>
    <p class="legend">${Object.entries(M.TASK_KINDS).map(([k, l]) => `<span>${icon(k)}${l}</span>`).join("")}<span>${icon("plan")}Personal</span><span><i class="planned"></i>Study planned</span></p>
  </section>
  <section class="dayinfo">
    <div class="calhead"><h2>${day.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</h2>
      ${sel >= todayKey ? `<button class="btn small ghost" data-action="new-task" data-date="${sel}">Add to this day</button>` : ""}</div>
    ${own.map((p) => `<button class="row go" data-action="edit-plan" data-id="${p.id}">${planTile}<span class="grow"><span class="title">${esc(p.title)}</span><span class="sub">${planTime(p)}${p.allDay ? ", habits and study paused" : ""}</span>${overlap(p) ? `<span class="sub warn">Overlaps ${esc(overlap(p))}</span>` : ""}</span></button>`).join("")}
    ${onDay.map((t) => `<button class="row go ${t.done ? "done" : ""}" data-action="edit-task" data-id="${t.id}">${kindTile(t)}<span class="grow"><span class="title">${esc(t.title)}</span><span class="sub">${kindLine(t)}, ${M.fmtTime(M.toMin(t.dueTime))}</span></span></button>`).join("")}
    ${sessions.map((x) => `<div class="row"><span class="tile">${icon("study")}</span><span class="grow"><span class="title">${esc(sessionName(x))}</span><span class="sub">${M.fmtTime(x.from)}, ${dur(x.len)}</span></span></div>`).join("")}
    ${onDay.length || sessions.length || own.length ? "" : `<p class="muted">Nothing on this day.</p>`}
    ${moved.length ? `<div class="moved"><h3>Moved to make room</h3>${moved.map((m) => `<p><span>${esc(m.taskId ? sessionName(m) : m.title)}</span><span>${m.from === null ? "" : `<s>${M.fmtTime(m.from)}</s> `}${m.to === null ? (m.taskId ? "another day" : "no free time") : `<b>${M.fmtTime(m.to)}</b>`}</span></p>`).join("")}</div>` : ""}
  </section>`;
}

function viewStudy() {
  const plan = M.studyPlan();
  const { short } = plan;
  const start = currentDay();
  const week = [...Array(7)].map((_, i) => M.addDays(start, i)).map((d) => ({ d, list: M.studyFor(d) }));
  const f = ui.calSubject;
  const open = f === "@me" ? [] : M.openTasks().filter((t) => !f || f === "@school" || t.subject === f);
  const finished = D().tasks.filter((t) => !M.isOpen(t));
  const nextStudy = (t) => Object.keys(plan.days).find((k) => plan.days[k].some((x) => x.taskId === t.id && !x.done));
  const card = (t) => {
    const doneMin = Math.min(t.minutes, M.minutesDone(t));
    const n = daysUntil(t.due), late = n < 0, next = nextStudy(t);
    return `<button class="row task go" data-action="edit-task" data-id="${t.id}"><span class="left ${n <= 1 ? "warn" : ""}" style="${tint(t.subject)}"><b>${Math.abs(n)}</b> ${Math.abs(n) === 1 ? "day" : "days"}${late ? " late" : ""}</span><span class="grow">
      <span class="title">${esc(t.title)}</span>
      <span class="sub">${kindLine(t)}, ${shortDate(t.due)}, ${M.fmtTime(M.toMin(t.dueTime))}</span>
      ${t.minutes ? `<span class="meter"><i style="width:${(doneMin / t.minutes) * 100}%"></i></span>
      <span class="sub">${dur(doneMin)} of ${dur(t.minutes)} done${next && daysUntil(next) > 1 ? `, study starts ${shortDate(next)}` : ""}</span>` : ""}
      ${late ? `<span class="sub warn">Past due</span>` : short[t.id] ? `<span class="sub warn">${dur(short[t.id])} doesn't fit before then. Start early or free up time.</span>` : ""}
    </span></button>`;
  };
  return `
  ${pageTop("Calendar", `<button class="btn small" data-action="new-task" data-date="${ui.calDate && daysUntil(ui.calDate) >= 0 ? ui.calDate : ""}">Add</button>`)}
  <div class="cols cals"><div>${calendar(plan)}</div>
  <div>
  <section>
  <h2 class="group">School deadlines</h2>
  <div class="table">${open.length ? open.slice(0, 5).map(card).join("") : `<p class="muted">Nothing yet. Add a submission, quiz or exam and Steady will plan study time for it.</p>`}</div>
  ${open.length > 5 ? fold("later", "Later", String(open.length - 5), open.slice(5).map(card).join("")) : ""}
  </section>
  <section>
  <h2 class="group">Study plan, next 7 days</h2>
  <div class="table">${week.map(({ d, list }) => `
    <div class="row"><span class="time">${d.toLocaleDateString("en-US", { weekday: "short", day: "numeric" })}</span><span class="grow">
      ${list.length ? list.map((x) => `<span class="slotline ${x.done ? "struck" : ""}" style="${tint(x.subject)}"><i></i>${M.fmtTime(x.from)} ${esc(fullName(x))}<small>${dur(x.len)}</small></span>`).join("") : `<span class="muted">No study planned</span>`}</span></div>`).join("")}</div>
  </section>
  </div></div>
  <div class="folds">
  ${finished.length ? fold("finished", "Finished and past", String(finished.length), finished.map((t) => `<button class="row" data-action="edit-task" data-id="${t.id}">${kindTile(t)}<span class="grow"><span class="title">${esc(t.title)}</span><span class="sub">${kindLine(t)}, ${shortDate(t.due)}</span></span></button>`).join("")) : ""}
  </div>`;
}

// ======================= PLAN =======================

function viewPlan() {
  const key = planKey(), d = M.fromKey(key), o = D().overrides[key] || {}, set = D().settings, isToday = key === M.dayKey(currentDay());
  const alarms = M.alarmsFor(d), profile = M.profileFor(d);
  const candidates = D().habits.filter((h) => h.active && (!h.profiles.length || h.profiles.includes(profile.id)));
  const changed = Object.values(o).some((v) => v && (typeof v !== "object" || Object.keys(v).length));
  return `
  ${pageTop("Plan", `<button class="btn small" data-action="new-block">Add class</button>`)}
  <div class="modes" role="radiogroup" aria-label="Mode">${D().profiles.map((p) => `<button role="radio" aria-checked="${p.id === set.activeProfileId}" data-action="use-mode" data-id="${p.id}">${esc(p.name)}</button>`).join("")}</div>
  <div class="cols plan">
  <section>
    ${D().blocks.length ? `<p class="muted">Tap a class to change it, or an empty space to add one.</p>${weekGrid()}` : `<p>No classes yet. Add them one at a time, or paste the whole list. Habits and study move around them.</p>`}
    <p><button class="link" data-action="paste-blocks">Paste a class list</button></p>
    <div class="folds">${fold("profiles", "Edit modes", "Wake, sleep and habit size", `
      ${D().profiles.map((p) => `
        <form class="profile" data-form="profile" data-id="${p.id}">
          <label>Name<input name="name" value="${esc(p.name)}"></label>
          <div class="pair">
            <label>Wake<input type="time" name="wake" value="${p.wake}"></label>
            <label>Sleep<input type="time" name="sleep" value="${p.sleep}"></label>
            <label>Habits start at<select name="size">${Object.entries(M.SIZES).map(([k, l]) => `<option value="${k}" ${(p.size || "F") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          </div>
          <div class="end">${D().profiles.length > 1 ? `<button type="button" class="link danger" data-action="delete-profile" data-id="${p.id}">Delete</button>` : ""}<button class="btn small">Save</button></div>
        </form>`).join("")}
      <button class="link" data-action="add-profile">Add a mode</button>`)}</div>
  </section>
  <section>
    <div class="daynav">
      <button class="step back" data-action="plan-step" data-delta="-1" aria-label="Previous day"></button>
      <h2>${isToday ? "Today" : d.toLocaleDateString("en-US", { weekday: "long" })}<small>${d.toLocaleDateString("en-US", { month: "long", day: "numeric" })}</small></h2>
      <button class="step" data-action="plan-step" data-delta="1" aria-label="Next day"></button>
    </div>
    ${changed ? `<p class="changed">This day has its own changes. <button class="link" data-action="clear-override">Back to the normal week</button></p>` : ""}
    ${fullNote(d)}
    ${route(d, stopsOf(d))}
    <div class="folds">
      ${fold("change", "Only this day", "", `
        <form data-form="override">
          <label class="inline"><input type="checkbox" name="noClass" ${o.noClass ? "checked" : ""}> No classes (holiday, suspended)</label>
          <label>Mode for this day<select name="profileId"><option value="">Same as usual</option>${D().profiles.map((p) => `<option value="${p.id}" ${o.profileId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
          <p class="lab">Not on this day (${M.passesLeft()} ${M.passesLeft() === 1 ? "pass" : "passes"} left)</p>
          <div class="checks">${candidates.map((h) => `<label><input type="checkbox" name="skip" value="${h.id}" ${(o.skip || []).includes(h.id) ? "checked" : ""}> ${esc(h.title)}</label>`).join("")}</div>
          <button class="btn">Save this day</button>
        </form>`)}
      ${fold("alarms", "Alarms", String(alarms.length), `
        <table class="alarms">${alarms.map((a) => `<tr class="${a.kind}"><td>${M.fmtTime(M.toMin(a.time))}</td><td>${esc(a.label)}</td></tr>`).join("") || `<tr><td class="muted">No alarms</td></tr>`}</table>
        <div class="end"><button class="link" data-action="download-alarms">Download JSON</button><button class="btn small" data-action="copy-alarms">Copy list</button></div>`)}
    </div>
  </section>
  </div>`;
}

/** The class week as a grid, like the one the school gives you. Tap a class to change it. */
function weekGrid() {
  const blocks = D().blocks.map((b) => {
    const from = M.toMin(b.start), to = M.toMin(b.end);
    return { ...b, from, to: to <= from ? 1440 : to };
  });
  const cols = [1, 2, 3, 4, 5, 6, 0].filter((d) => (d > 0 && d < 6) || blocks.some((b) => b.days.includes(d)));
  const first = Math.floor(Math.min(...blocks.map((b) => b.from)) / 60), last = Math.ceil(Math.max(...blocks.map((b) => b.to)) / 60);
  const H = 40, today = M.fromKey(planKey()).getDay();
  const hours = [...Array(last - first)].map((_, i) => first + i);
  return `<div class="wgrid" style="--cols:${cols.length};--h:${H}px">
    <span></span>${cols.map((d) => `<button class="gday ${d === today ? "on" : ""}" data-action="plan-dow" data-d="${d}">${M.DAY_NAMES[d]}</button>`).join("")}
    <div class="hours">${hours.map((h) => `<span>${((h + 11) % 12) + 1} ${h < 12 || h === 24 ? "AM" : "PM"}</span>`).join("")}</div>
    ${cols.map((d) => `<div class="col" data-d="${d}" data-first="${first}" style="height:${hours.length * H}px">${blocks.filter((b) => b.days.includes(d)).map((b) => `
      <button class="slot ${b.kind === "class" ? "" : "other"}" data-action="edit-block" data-id="${b.id}" data-d="${d}" style="${tint(b.name)};top:${((b.from - first * 60) / 60) * H}px;height:${((b.to - b.from) / 60) * H - 2}px" aria-label="${esc(b.name)}, ${M.DAY_NAMES[d]}, ${M.fmtTime(b.from)} to ${M.fmtTime(b.to)}">
        <span>${codeName(b.name)}</span><small>${M.fmtTime(b.from).replace(/ (.M)/, "<i>&nbsp;$1</i>")}</small></button>`).join("")}</div>`).join("")}
  </div>`;
}

// ======================= HABITS =======================

const strip = (list) => `<span class="strip" aria-hidden="true">${list.map((x) => `<i class="${x === 1 ? "y" : x === 0 ? "n" : ""}"></i>`).join("")}</span>`;

function viewHabits() {
  const groups = Object.entries(M.AREAS).map(([key, a]) => ({ key, a, list: D().habits.filter((h) => h.area === key) })).filter((g) => g.list.length);
  const offers = D().habits.map((h) => ({ h, o: M.offerFor(h) })).filter((x) => x.o).slice(0, 1);
  return `
  ${pageTop("Habits", `<button class="btn small" data-action="new-habit">Add habit</button>`)}
  ${offers.length ? `<section class="offers">${offers.map(({ h, o }) => `<div>${rider(h.area)}<div><h2>${o.up ? `Ready for ${dur(o.to)}?` : `Try ${dur(o.to)} for now`}</h2><p>${esc(h.title)}: ${o.done} of ${o.due} in the last 2 weeks. ${o.up ? `That's steady. You could go from ${dur(h.sizes.F.min)} to ${dur(o.to)}.` : "A smaller size is easier to keep. You can grow it back later."}</p>
    <div class="pair"><button class="btn small" data-action="offer" data-id="${h.id}" data-to="${o.to}">${o.up ? "Level up" : "Make it smaller"}</button><button class="btn small ghost" data-action="offer" data-id="${h.id}">Keep ${dur(h.sizes.F.min)}</button></div></div></div>`).join("")}</section>` : ""}
  <div class="masonry">${groups.map(({ key, a, list }) => `
    <section class="area"><header>${rider(key)}<div><h2>${a.label}</h2><p class="muted">${FOLK_NAMES[key]}</p></div></header>
      ${list.map((h) => { const c = M.consistency(h); return `
        <div class="row ${h.active ? "" : "paused"}">
          <button class="grow" data-action="edit-habit" data-id="${h.id}">
            <span class="title">${esc(h.title)}</span>
            <span class="sub">${M.cadenceLabel(h.cadence)}, ${h.count ? `${h.count.goal} ${esc(h.count.unit)}` : `${M.whenLabel(h)}, ${dur(h.sizes.F.min)}`}${M.checkOf(h) ? ` <span class="badge">Strict</span>` : ""}</span>
            ${c.due ? `${strip(c.list)}<span class="sub">${c.done} of ${c.due} in the last 30 days</span>` : ""}
          </button>
          <label class="switch"><input type="checkbox" data-action="toggle-active" data-id="${h.id}" aria-label="${esc(h.title)} on" ${h.active ? "checked" : ""}><span></span></label>
        </div>`; }).join("")}
    </section>`).join("")}</div>`;
}

// ======================= MY JEEP =======================

function viewJeep() {
  const day = currentDay(), now = M.nowOf(), stops = stopsOf(day), good = M.goodDays(), n = partsOn(), set = D().settings;
  const next = PARTS.find((p) => p.days > good), prev = [...PARTS].reverse().find((p) => p.days <= good), from = prev ? prev.days : 0;
  const start = M.weekStart(day), week = [...Array(7)].map((_, i) => M.addDays(start, i)), today = M.dayKey(day);
  const scores = Object.entries(M.AREAS).map(([k, a]) => ({ k, a, s: M.areaScore(k, day) })).filter((x) => x.s !== null).sort((x, y) => y.s - x.s);
  return `
  <section class="top-scene garage ${phaseOf(now)}">${road(now, stops.filter((s) => s.done).map((s) => ({ area: s.area })), stops.length, null)}
    <header><div><h1>${good} good ${good === 1 ? "day" : "days"}</h1><p>${next ? `${next.name} in ${next.days - good} more` : "Every part is yours"}</p></div><button class="gear" data-action="goto" data-view="more" aria-label="Settings">${icon("gear")}</button></header></section>
  ${next ? `<div class="toNext"><span class="meter"><i style="width:${((good - from) / (next.days - from)) * 100}%"></i></span></div>` : ""}
  <p class="muted lead">A good day is 70% of your habits, with at least one at Short or Full${D().habits.some((h) => M.checkOf(h)) ? " that is strict" : ""}. Only Minimums means you kept going: no part, but nothing lost.</p>
  ${newPart()}
  <section><h2>Parts</h2><div class="parts">${PARTS.map((p, i) => `<figure class="${i < n ? "" : p.days <= good ? "ready" : "locked"}">${partArt(i, set.jeep)}<figcaption><b>${p.name}</b><span>${p.days <= good ? (i < n ? "On your jeep" : "Ready to put on") : `${p.days} good ${p.days === 1 ? "day" : "days"}`}</span></figcaption></figure>`).join("")}</div></section>
  <div class="cols">
  <section><h2>This week's passengers</h2>
    <div class="weekriders">${week.map((d) => { const k = M.dayKey(d), r = k <= today ? M.dayRecord(d) : null; return `<div class="${k === today ? "on" : ""}"><span class="pile">${r ? r.areas.map((a, i) => rider(a, i)).join("") : ""}</span><b>${M.DAY_NAMES[d.getDay()]}</b><small>${r ? `${r.done}/${r.due}` : ""}</small>${r && r.done ? `<small class="${M.entryFor(d).good || (k === today && M.dayResult(d).good) ? "good" : ""}">${M.entryFor(d).good || (k === today && M.dayResult(d).good) ? "Good" : "Going"}</small>` : ""}</div>`; }).join("")}</div>
    <h2>Balance</h2>${scores.map(({ k, a, s }) => `<div class="bar">${rider(k)}<span>${a.label}</span><span class="meter"><i style="width:${Math.round(s * 100)}%"></i></span><b>${Math.round(s * 100)}%</b></div>`).join("")}
  </section>
  <section><h2>Make it yours</h2>
    <form data-form="jeep"><label>Name on the signboard<input name="name" maxlength="14" value="${esc(set.jeep.name)}"></label>
      <p class="lab">Paint</p><div class="paints">${Object.entries(PAINTS).map(([k, [l, c]]) => `<label><input type="radio" name="paint" value="${k}" aria-label="${l}" ${k === set.jeep.paint ? "checked" : ""}><span style="background:${c}"></span></label>`).join("")}</div>
      <button class="btn">Save</button></form>
    <h2>Mood</h2><div class="moodweek">${week.map((d) => { const e = M.entryFor(d); return `<div><small>${M.DAY_NAMES[d.getDay()]}</small><b>${e.mood ? MOODS[e.mood - 1] : ""}</b></div>`; }).join("")}</div>
  </section></div>`;
}

// ======================= SETTINGS =======================

function viewMore() {
  const set = D().settings, photos = D().logs.filter((l) => l.proofId).length;
  const num = (name, label, max = 600) => `<label>${label}<input type="number" name="${name}" min="0" max="${max}" step="5" value="${set[name]}"></label>`;
  return `
  <header class="top"><h1>Settings</h1><button class="btn small ghost" data-action="goto" data-view="today">Back</button></header>
  <form class="settings" data-form="settings">
    <h2>Travel and mornings</h2>
    <div class="pair">${num("travelMin", "Usual travel, one way (min)", 240)}${num("bufferMin", "Arrive early by (min)", 120)}${num("readyMin", "Morning routine (min)", 240)}${num("lunchMin", "Lunch break (min)", 180)}</div>
    <h2>Full days</h2>
    <p class="muted">Classes never move. On a full day, habits change time first, then day, then size.</p>
    <label class="inline"><input type="checkbox" name="fullDays" ${set.fullDays === false ? "" : "checked"}> Adjust habits on full days</label>
    <div class="pair">${num("freeMin", "Keep this much free time a day (min)", 240)}</div>
    <h2>Passes</h2>
    <p class="muted">Not today uses one. You have ${M.passesLeft()} of ${M.PASSES}.${M.passIn() ? ` The next one comes back after ${M.passIn()} more good ${M.passIn() === 1 ? "day" : "days"}.` : ""} One comes back after every ${M.PASS_DAYS} good days, in total, not in a row.</p>
    <h2>Sleep and day end</h2>
    <div class="pair"><label>Sleep goal (hours)<input type="number" name="sleepHours" min="4" max="12" step="0.25" value="${set.sleepGoal / 60}"></label><label>My day ends at<input type="time" name="dayEnd" value="${set.dayEnd}"></label></div>
    <p class="muted">Anything you finish before this time still counts for the day before, which helps after a late shift.</p>
    <h2>Study</h2>
    <div class="pair">${num("studyMin", "On class days (min)", 360)}${num("studyMax", "Most per day (min)")}</div>
    <h2>Semester</h2>
    <div class="pair"><label>Starts<input type="date" name="semStart" value="${set.semStart}"></label><label>Ends<input type="date" name="semEnd" value="${set.semEnd}"></label></div>
    <button class="btn">Save settings</button>
  </form>
  ${remindersSection()}
  <section><h2>Backup</h2><p class="muted">Everything is saved on this device. Export a copy before clearing Safari data or changing phones.</p>
    <div class="pair"><button class="btn small" data-action="export">Export backup</button><label class="btn small ghost file">Import<input type="file" accept="application/json" data-action="import" hidden></label></div></section>
  <section><h2>Proof photos</h2><p class="muted">${photos} stored on this device.</p>
    <div class="pair"><button class="btn small ghost" data-action="clean-photos">Delete photos older than 30 days</button><button class="btn small ghost danger" data-action="reset">Start over</button></div></section>`;
}

function remindersSection() {
  const p = Push.prefs, can = window.previewMode ? "preview" : Push.support();
  const say = {
    preview: "Reminders work in the real app only.",
    install: "On iPhone, add Steady to your Home Screen first: tap Share, then Add to Home Screen. Open it from the new icon and come back here.",
    blocked: "Notifications are blocked. Allow them for Steady in your phone or browser settings, then come back here.",
    no: "This browser can't show notifications. On iPhone you need iOS 16.4 or later.",
  }[can];
  return `<section id="reminders"><h2>Reminders</h2>
    ${say ? `<p class="muted">${say}</p>` : !p.on ? `<p class="muted">Get a notification even when Steady is closed. The times and names of your next 7 days of reminders are sent to Steady's server. Check-ins, reviews and photos stay on this device.</p><button class="btn small" data-action="push-on">Turn on reminders</button>`
    : `<p class="muted">${p.state === "waiting" ? "The last change hasn't reached the server yet. It will try again when you open Steady online." : "On for this device. Open Steady at least once a week to keep them coming."}</p>
      <form data-form="push"><div class="checks">${Object.entries(Push.KINDS).map(([k, l]) => `<label><input type="checkbox" name="kinds" value="${k}" ${p.kinds.includes(k) ? "checked" : ""}> ${l}</label>`).join("")}</div>
      <label>Heads-up before leaving (min)<input type="number" name="lead" min="0" max="120" step="5" value="${p.lead}"></label>
      <button class="btn">Save reminders</button></form>
      <div class="pair"><button class="btn small ghost" data-action="push-test">Send a test</button><button class="btn small ghost danger" data-action="push-off">Turn off</button></div>`}
  </section>`;
}

const VIEWS = { today: viewToday, plan: viewPlan, study: viewStudy, habits: viewHabits, jeep: viewJeep, more: viewMore };

function render() {
  M.snapshotToday();
  const fresh = !D().settings.setup;
  $("#tabs").hidden = fresh;
  document.body.classList.toggle("in-setup", fresh);
  if (fresh) {
    $("#main").dataset.view = "setup";
    $("#main").innerHTML = viewSetup({ road, route, stopsOf, install: !window.previewMode && Push.support() === "install" });
    return;
  }
  $("#main").innerHTML = VIEWS[ui.view]();
  $("#main").dataset.view = ui.view;
  document.querySelectorAll("nav button").forEach((b) => { const on = b.dataset.view === ui.view; b.classList.toggle("on", on); on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current"); });
}

// ======================= SHEETS =======================

function openModal(html) {
  const dlg = $("#modal");
  dlg.innerHTML = `<div class="sheet">${html}</div>`;
  if (!dlg.open) dlg.showModal();
}
const closeModal = () => {
  const dlg = $("#modal");
  if (dlg.open) dlg.close();
  ui.proof = null;
};
const sheetTop = (title) => `<header class="sheet-top"><h2>${title}</h2><button class="x" data-action="close">Close</button></header>`;

function openStop(key) {
  const day = currentDay(), now = M.nowOf(), s = stopsOf(day).find((x) => x.key === key);
  if (!s) return closeModal();
  openModal(`<div class="end"><button class="x" data-action="close">Close</button></div><div class="board">${boardBody(s, day, now, isLate(s, day, now))}</div>`);
}

function openMode() {
  openModal(`${sheetTop("Mode")}<p class="muted">Each mode has its own wake time, sleep time and habit size.</p><div class="modelist">${D().profiles.map((p) => `<button data-action="use-mode" data-id="${p.id}" aria-pressed="${p.id === D().settings.activeProfileId}"><b>${esc(p.name)}</b><span>${M.fmtTime(M.toMin(p.wake))} to ${M.fmtTime(M.toMin(p.sleep))}, ${M.SIZES[p.size || "F"].toLowerCase()} size</span></button>`).join("")}</div>`);
}

/** Change any time: only this day, every week on this day, or every day. */
function openTime(what, id, dateKey) {
  const key = dateKey || M.dayKey(currentDay()), d = M.fromKey(key), b = M.dayBounds(d), name = d.toLocaleDateString("en-US", { weekday: "long" }), o = D().overrides[key] || {}, dow = d.getDay(), p = M.profileFor(d);
  const h = what === "habit" && D().habits.find((x) => x.id === id);
  const at = h ? M.plannedMinutes(h, d) : what === "leave" ? (M.travelFor(d).find((t) => t.go) || {}).from : b[what];
  const own = h ? (o.times || {})[id] || (h.dayTimes || {})[dow] || h.autoTime : what === "leave" ? o.leave : o[what] || ((p.days || {})[dow] || {})[what];
  const title = h ? esc(h.title) : { wake: "Wake up", sleep: "Asleep", leave: "Leave home" }[what];
  openModal(`${sheetTop(title)}
    <form data-form="time" data-what="${what}" data-id="${id || ""}" data-date="${key}">
      <label>Time<input type="time" name="at" value="${M.toHHMM(at)}" required></label>
      <div class="scope"><label><input type="radio" name="scope" value="day" checked><span>Only ${name}, ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span></label>
      ${what === "leave" ? "" : `<label><input type="radio" name="scope" value="week"><span>Every ${name}</span></label><label><input type="radio" name="scope" value="all"><span>${h ? "Every day" : `Every day in ${esc(p.name)}`}</span></label>`}</div>
      <p class="muted">${what === "leave" ? "To change it every week, edit the class and set its travel time." : "Your time stays where you put it. Steady won't move it."}</p>
      <button class="btn">Save time</button>
      ${own ? `<button type="button" class="btn ghost" data-action="auto-time" data-what="${what}" data-id="${id || ""}" data-date="${key}">Use the suggested time</button>` : ""}
    </form>`);
}

/** Finish something. Minimum never asks for proof, so a hard day stays easy. */
async function finish(key) {
  const day = currentDay(), s = stopsOf(day).find((x) => x.key === key), k = M.dayKey(day);
  if (!s) return;
  const check = s.h && M.checkOf(s.h); // strict habits are checked at every size
  if (check === "workout" && s.h.workout) return openWorkout(s.h.id);
  if (check) return openProof(s.h.id);
  const before = JSON.stringify(D());
  if (s.h) {
    const late = M.statusOf(s.h, day, s.at) === "late";
    D().logs.push({ id: M.uid(), habitId: s.h.id, date: k, at: Date.now(), size: s.size, min: s.mins[s.size], answer: "", proofId: null, hash: null, code: null, checks: null, status: late ? "late" : "ok", verified: false });
  } else if (!s.study.taskId) D().reviews[k] = true;
  else {
    const t = D().tasks.find((x) => x.id === s.study.taskId);
    t.log = { ...t.log, [k]: ((t.log || {})[k] || 0) + s.mins[s.size] };
    t.sat = { ...t.sat, [k]: ((t.sat || {})[k] || 0) + 1 };
  }
  await boarded(s.area, () => { M.state.data = JSON.parse(before); });
}
async function boarded(area, undo) {
  closeModal();
  ui.board = null;
  if (ui.view === "today") window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  await commit();
  const g = goalText(currentDay());
  toast(`${FOLK_NAMES[area]} is on board. ${g ? `${g}.` : ""}`, undo, rider(area));
}

// ---------- strict habits and counters ----------

/** Areas where a camera can show that it really happened. */
const canCheck = (area) => ["home", "body", "hygiene"].includes(area);

function openStrict() {
  const list = D().habits.filter((h) => h.active && !h.count && canCheck(h.area) && M.CHECKS[h.proof.type]);
  openModal(`${sheetTop("Strict habits")}<p>The camera checks these every time, even at Minimum. One to three is plenty.</p>
    <form data-form="strict">${list.map((h) => `<label class="row strict"><span class="grow"><span class="title">${esc(h.title)}</span><span class="sub">${M.CHECKS[h.proof.type]}</span></span><span class="switch"><input type="checkbox" name="strict" value="${h.id}" ${h.strict ? "checked" : ""}><span></span></span></label>`).join("") || `<p class="muted">None of your habits can be checked by a camera yet. You can turn Strict on inside a habit.</p>`}
    <p class="muted">A good day then needs at least one of them at Short or Full.</p><button class="btn">Save</button></form>`);
}

/** Too soon for the next one: say when, and offer the forgotten ones twice a day. */
function openForgot(h, wait) {
  const day = currentDay(), used = ((D().days[M.dayKey(day)] || {}).forgot || {})[h.id] || 0, left = h.count.goal - M.countOf(h, day);
  openModal(`${sheetTop(esc(h.title))}<p>You can add the next one in <b>${wait} min</b>. The gap keeps the count real.</p>
    ${used < 2 ? `<p>Forgot to add some earlier? You can do this ${2 - used === 2 ? "twice" : "once more"} today.</p><div class="pair"><button class="btn small ghost" data-action="count-forgot" data-id="${h.id}" data-n="1">Add 1</button>${left > 1 ? `<button class="btn small ghost" data-action="count-forgot" data-id="${h.id}" data-n="2">Add 2</button>` : ""}</div>` : `<p class="muted">You've already added forgotten ones twice today.</p>`}`);
}
async function addGlass(h, n) {
  const day = currentDay(), before = JSON.stringify(D()), had = M.isDone(h, day);
  M.addCount(h, day, n);
  const undo = () => { M.state.data = JSON.parse(before); }, c = M.countOf(h, day);
  if (!had && M.isDone(h, day)) return boarded(h.area, undo);
  await commit();
  toast(c >= h.count.goal ? `All ${c} ${h.count.unit}. Done for today` : `${c} of ${h.count.goal} ${h.count.unit}`, undo, rider(h.area));
}

// ---------- workouts ----------

/** "2 x 10 squats, 2 x 20 sec plank" */
function workText(w, size) {
  const seen = {};
  for (const x of R.setsFor(w, size)) (seen[x.id] ||= { ...x, n: 0 }).n++;
  return Object.values(seen).map((x) => `${x.n > 1 ? `${x.n} x ` : ""}${x.reps}${R.MOVES[x.id].hold ? " sec" : ""} ${R.MOVES[x.id].name.toLowerCase()}`).join(", ");
}
/** Two check-ins in 7 days may skip the camera, for when it breaks or there is no space. */
const cameraSkips = () => { const from = M.dayKey(M.addDays(currentDay(), -6)); return Math.max(0, 2 - D().logs.filter((l) => l.pass && l.date >= from).length); };

function openWorkout(habitId) {
  const h = D().habits.find((x) => x.id === habitId), size = M.sizeFor(h, currentDay()), sets = R.setsFor(h.workout, size), left = cameraSkips();
  const items = sets.filter((x) => x.set === 1);
  openModal(`${sheetTop(esc(h.title))}
    ${items.map((x) => `<div class="move"><b>${x.of > 1 ? `${x.of} x ` : ""}${R.amount(x)}</b><span><span class="title">${R.MOVES[x.id].name}${x.weight ? `, ${esc(x.weight)}` : ""}</span><span class="sub">${R.MOVES[x.id].place}</span></span></div>`).join("")}
    <p class="muted">Lean your phone on something steady. Steady watches through the front camera, counts out loud, and saves only your numbers. No video is recorded or sent.</p>
    <p class="warn" id="work-error" role="alert"></p>
    <button class="btn main" data-action="start-workout" data-id="${h.id}">Start camera</button>
    ${left ? `<button class="link wide" data-action="skip-camera" data-id="${h.id}">Finish without the camera (${left} left this week)</button>` : `<p class="muted">You've used both camera skips this week. A smaller size still counts.</p>`}`);
}
async function startWorkout(habitId) {
  const h = D().habits.find((x) => x.id === habitId), size = M.sizeFor(h, currentDay()), at = Date.now();
  let got = null;
  if (window.previewMode) return toast("The live counter works in the real app only");
  try { got = await runWorkout(R.setsFor(h.workout, size), h.workout.rest); }
  catch (e) { const p = $("#work-error"); if (p) p.textContent = e.message; return; }
  if (!got || !got.length) return;
  // the size saved is the biggest one that was really finished
  const did = (want) => R.setsFor(h.workout, want).every((x) => got.filter((y) => y.id === x.id && y.reps >= x.reps).length >= x.set);
  const real = ["F", "S", "M"].find((k) => ["F", "S", "M"].indexOf(k) >= ["F", "S", "M"].indexOf(size) && did(k));
  if (!real) return toast("Not enough for a check-in yet. One set of the first exercise is the minimum.");
  await saveWorkout(h, real, { live: true, work: got.map(({ id, reps, weight }) => ({ id, reps, ...(weight ? { weight } : {}) })), took: Math.round((Date.now() - at) / 1000) });
}
async function saveWorkout(h, size, extra) {
  const day = currentDay(), late = M.statusOf(h, day, M.plannedMinutes(h, day)) === "late", before = JSON.stringify(D());
  D().logs.push({ id: M.uid(), habitId: h.id, date: M.dayKey(day), at: Date.now(), size, min: h.sizes[size].min, answer: "", proofId: null, hash: null, code: null, checks: null, status: late ? "late" : "ok", verified: false, ...extra });
  await boarded(h.area, () => { M.state.data = JSON.parse(before); });
}

// ---------- proof ----------

function openProof(habitId) {
  const h = D().habits.find((x) => x.id === habitId);
  const day = currentDay();
  const plan = M.dueList(day).find((x) => x.h.id === h.id);
  const at = M.plannedMinutes(h, day);
  const left = cameraSkips();
  ui.proof = { habitId, analysed: null, live: true };
  openModal(`
    ${sheetTop(esc(h.title))}
    <p class="muted">${M.fmtTime(at)}${plan && plan.moved ? `, moved from ${M.fmtTime(plan.from)}${plan.why ? ` because of ${esc(plan.why)}` : ""}` : ""}. Take it now, with the live camera.</p>
    <form data-form="proof">
      <button type="button" class="drop" data-action="live-photo"><span id="proof-preview">Open camera</span></button>
      <ul id="proof-checks" class="checks-list"></ul>
      <button class="btn main" id="proof-save" disabled>Save proof</button>
      ${left ? `<button type="button" class="link wide" data-action="skip-camera" data-id="${h.id}">Camera not working? Finish without it (${left} left this week)</button>` : ""}
    </form>`);
}

/** Photos come from the live camera only, so an old picture can't be picked. */
async function livePhoto() {
  if (window.previewMode) return toast("The live camera works in the real app only");
  const h = D().habits.find((x) => x.id === ui.proof.habitId);
  try {
    const got = await takePhoto({ facing: h.proof.type === "selfie" ? "user" : "environment", title: h.title, fingers: h.proof.challenge });
    if (!got || !ui.proof) return;
    ui.proof.fingers = got.fingers;
    await onProofFile(got.blob);
  } catch (e) { $("#proof-checks").innerHTML = `<li class="bad">${esc(e.message)}</li>`; }
}

async function onProofFile(file) {
  if (!file) return;
  $("#proof-preview").textContent = "Checking…";
  const a = await P.analysePhoto(file);
  ui.proof.analysed = a;
  const url = URL.createObjectURL(a.blob);
  $("#proof-preview").innerHTML = `<img src="${url}" alt="Proof preview">`;
  const c = a.checks;
  const rows = [
    [c.brightness.ok, c.brightness.ok ? "Bright enough" : "Too dark, retake with more light"],
    [c.sharpness.ok, c.sharpness.ok ? "Sharp enough" : "Too blurry, hold still and retake"],
    [c.duplicate.ok, c.duplicate.ok ? "New photo" : `Looks like a photo already used on ${c.duplicate.matchDate}`],
  ];
  if (ui.proof.live) rows.unshift([true, ui.proof.fingers ? `Taken live, showing ${ui.proof.fingers} ${ui.proof.fingers === 1 ? "finger" : "fingers"}` : "Taken live"]);
  $("#proof-checks").innerHTML = rows.map(([ok, t]) => `<li class="${ok === null ? "info" : ok ? "ok" : "bad"}">${t}</li>`).join("");
  const pass = c.brightness.ok && c.sharpness.ok && c.duplicate.ok;
  $("#proof-save").disabled = !pass;
  $("#proof-save").textContent = pass ? "Save proof" : "Retake needed";
}

async function saveProof(form) {
  const h = D().habits.find((x) => x.id === ui.proof.habitId), day = currentDay(), fd = new FormData(form), a = ui.proof.analysed;
  const proofId = a ? await P.storePhoto(a.blob) : null, size = M.sizeFor(h, day);
  const late = M.statusOf(h, day, M.plannedMinutes(h, day)) === "late", before = JSON.stringify(D());
  D().logs.push({
    id: M.uid(), habitId: h.id, date: M.dayKey(day), at: Date.now(), size, min: h.sizes[size].min,
    answer: [fd.get("link"), fd.get("answer")].filter(Boolean).join(" | "),
    proofId, hash: a ? a.hash : null, code: null, live: ui.proof.live, fingers: ui.proof.fingers || null, checks: a ? a.checks : null,
    status: late ? "late" : "ok",
    verified: false, // the server will set this
  });
  await boarded(h.area, () => { M.state.data = JSON.parse(before); });
}

async function viewProof(habitId) {
  const h = D().habits.find((x) => x.id === habitId);
  if (!h) return;
  const day = currentDay();
  const log = M.logsFor(habitId, M.dayKey(day)).slice(-1)[0];
  if (!log) return;
  let img = "";
  if (log.proofId) {
    const blob = await P.getPhoto(log.proofId);
    if (blob) img = `<img class="proof-img" src="${URL.createObjectURL(blob)}" alt="Proof photo">`;
  }
  openModal(`
    ${sheetTop(esc(h.title))}
    <p class="muted">Logged ${new Date(log.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${log.status === "late" ? ", late" : ""}${log.size && log.size !== "F" ? `, ${M.SIZES[log.size].toLowerCase()} size` : ""}${log.code ? `, code ${log.code}` : ""}</p>
    ${log.work ? `<ul class="checks-list">${log.work.map((x) => `<li class="ok">${R.MOVES[x.id] ? R.MOVES[x.id].name : x.id}: ${R.MOVES[x.id] ? R.amount(x) : x.reps}${x.weight ? `, ${esc(x.weight)}` : ""}</li>`).join("")}</ul><p class="muted">Counted live in ${dur(Math.max(1, Math.round(log.took / 60)))}.</p>` : log.pass ? `<p>Finished without the camera.</p>` : ""}
    ${img}
    ${log.answer ? `<p class="answer">${esc(log.answer)}</p>` : ""}
    <button class="btn ghost danger" data-action="undo-log" data-id="${log.id}">Undo this check-in</button>`);
}

// ---------- assignments ----------

const TITLE_HINT = { assignment: "e.g. Lab report 3", quiz: "e.g. Quiz 2", exam: "e.g. Midterm", project: "e.g. Final project" };

const kindPicker = (on) => `<div class="kinds" role="radiogroup" aria-label="Type"><label class="wide"><input type="radio" name="kind" value="plan" ${on === "plan" ? "checked" : ""}><span>${icon("plan")}Personal plan</span></label>${Object.entries(M.TASK_KINDS).map(([k, l]) => `<label><input type="radio" name="kind" value="${k}" ${on === k ? "checked" : ""}><span>${icon(k)}${l}</span></label>`).join("")}</div>`;

function openPlan(id, date, title = "") {
  const p = D().plans.find((x) => x.id === id) || { title, date: date || M.dayKey(currentDay()), allDay: false, start: "14:00", end: "16:00", online: false, travel: 30 };
  openModal(`
    <header class="sheet-top"><h2>${id ? "Edit plan" : "Add to calendar"}</h2><button class="x" data-action="close">Close</button></header>
    <form data-form="plan" data-id="${id || ""}">
      ${id ? "" : kindPicker("plan")}
      <label>What's the plan?<input name="title" value="${esc(p.title)}" placeholder="e.g. Lunch with friends" required></label>
      <label>Date<input type="date" name="date" value="${p.date}" required></label>
      <label class="inline"><input type="checkbox" name="allDay" ${p.allDay ? "checked" : ""}> The whole day</label>
      <p class="muted tiny" data-allday ${p.allDay ? "" : "hidden"}>Habits and study pause that day. Your streaks are kept.</p>
      <div data-timed ${p.allDay ? "hidden" : ""}>
        <div class="pair">
          <label>Starts<input type="time" name="start" value="${p.start}" required></label>
          <label>Ends<input type="time" name="end" value="${p.end}" required></label>
        </div>
        <label class="inline"><input type="checkbox" name="online" ${p.online ? "checked" : ""}> At home (no travel)</label>
        <label data-travel ${p.online ? "hidden" : ""}>Travel, one way (min)<input type="number" name="travel" min="0" max="600" step="5" value="${p.travel}" required></label>
        <p class="muted tiny">Habits and study move to other free times that day.</p>
      </div>
      <button class="btn">Save</button>
      ${id ? `<button type="button" class="btn ghost danger" data-action="delete-plan" data-id="${id}">Delete</button>` : ""}
    </form>`);
}

function openTask(id, date, title = "", kind = "assignment") {
  const t = D().tasks.find((x) => x.id === id) || { title, subject: ui.calSubject.startsWith("@") ? "" : ui.calSubject, kind, due: date || M.dayKey(M.addDays(currentDay(), 3)), dueTime: "23:59", minutes: M.KIND_HOURS[kind] * 60, done: false };
  const names = [...new Set(D().blocks.filter((b) => b.kind === "class").map((b) => b.name))];
  const other = !!t.subject && !names.includes(t.subject);
  openModal(`
    <header class="sheet-top"><h2>${id ? "Edit date" : "Add to calendar"}</h2><button class="x" data-action="close">Close</button></header>
    <form data-form="task" data-id="${id || ""}">
      ${id ? `<div class="kinds">${Object.entries(M.TASK_KINDS).map(([k, l]) => `<label><input type="radio" name="kind" value="${k}" ${t.kind === k ? "checked" : ""}><span>${icon(k)}${l}</span></label>`).join("")}</div>` : kindPicker(t.kind)}
      ${names.length ? `<p class="lab">Subject</p>
      <div class="days subjects">${names.map((n) => `<label style="${tint(n)}"><input type="radio" name="subject" value="${esc(n)}" ${t.subject === n ? "checked" : ""}><span>${esc(n)}</span></label>`).join("")}<label><input type="radio" name="subject" value="" ${other || !t.subject ? "checked" : ""}><span>Other</span></label></div>` : ""}
      <label data-other ${names.length && !other && t.subject ? "hidden" : ""}>${names.length ? "Other subject (optional)" : "Subject (optional)"}<input name="subjectOther" value="${other ? esc(t.subject) : ""}"></label>
      <label>Name<input name="title" value="${esc(t.title)}" placeholder="${TITLE_HINT[t.kind]}"></label>
      <div class="pair">
        <label>Date<input type="date" name="due" value="${t.due}" required></label>
        <label><span data-timelabel>${M.isTest(t) ? "Starts at" : "Due by"}</span><input type="time" name="dueTime" value="${t.dueTime}" required></label>
      </div>
      <label>Hours you need to ${`<span data-verb>${M.isTest(t) ? "study" : "work on it"}</span>`}<input type="number" name="hours" min="0" max="100" step="0.25" value="${t.minutes / 60}" required></label>
      <p class="muted tiny">Steady splits this into sessions before the date. Use 0 if you only want it on the calendar.</p>
      ${id ? `<label class="inline"><input type="checkbox" name="done" ${t.done ? "checked" : ""}> Finished</label>` : ""}
      <button class="btn">Save</button>
      ${id ? `<button type="button" class="btn ghost danger" data-action="delete-task" data-id="${id}">Delete</button>` : ""}
    </form>`);
}

/** Keep the form sensible as type, subject and date change, without touching what was typed. */
function syncTask(f) {
  if (f.kind.value === "plan") return openPlan(null, f.due.value, f.title.value);
  const kind = f.kind.value, test = kind === "quiz" || kind === "exam";
  const subject = f.subject ? f.subject.value : "";
  if (f.subject) f.querySelector("[data-other]").hidden = !!subject;
  f.title.placeholder = TITLE_HINT[kind];
  f.querySelector("[data-timelabel]").textContent = test ? "Starts at" : "Due by";
  f.querySelector("[data-verb]").textContent = test ? "study" : "work on it";
  if (f.dataset.id) return;
  if (!f.hours.dataset.typed) f.hours.value = M.KIND_HOURS[kind];
  if (!f.dueTime.dataset.typed && f.due.value) f.dueTime.value = test ? M.classTime(subject, M.fromKey(f.due.value)) || "08:00" : "23:59";
}

/** For when the session was longer or shorter than planned. */
function openStudy(taskId, len) {
  const t = D().tasks.find((x) => x.id === taskId);
  openModal(`${sheetTop(esc(t.title))}
    <p class="muted">${dur(M.minutesLeft(t))} left, due ${shortDate(t.due)}</p>
    <form data-form="study" data-id="${taskId}">
      <label>Minutes you worked<input type="number" name="minutes" min="5" max="600" step="5" value="${len}" required></label>
      <label class="inline"><input type="checkbox" name="done"> The whole thing is finished</label>
      <button class="btn">Save</button>
    </form>`);
}

// ---------- classes ----------

function openBlock(id, seed = {}, dateKey = planKey()) {
  const old = D().blocks.find((x) => x.id === id), d = M.fromKey(dateKey), meets = old && old.days.includes(d.getDay());
  const b = { name: "", kind: "class", days: [], start: "07:30", end: "10:30", online: false, ...seed, ...old };
  const nice = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  openModal(`
    <header class="sheet-top"><h2>${id ? "Edit" : "Add class or busy time"}</h2><button class="x" data-action="close">Close</button></header>
    <form data-form="block" data-id="${id || ""}" data-date="${dateKey}">
      ${meets ? `<div class="scope"><label><input type="radio" name="scope" value="week" checked><span>Every week</span></label><label><input type="radio" name="scope" value="day"><span>Only ${nice}</span></label></div>` : ""}
      <div data-weekly>
      <label>Name<input name="name" value="${esc(b.name)}" placeholder="e.g. CPE361" required></label>
      <label>Type<select name="kind">${[["class", "Class (only during the semester)"], ["work", "Work"], ["other", "Other"]].map(([k, l]) => `<option value="${k}" ${b.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <div class="days">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<label><input type="checkbox" name="days" value="${d}" ${b.days.includes(d) ? "checked" : ""}><span>${M.DAY_NAMES[d]}</span></label>`).join("")}</div>
      </div>
      <div class="pair">
        <label>Starts<input type="time" name="start" value="${b.start}" required></label>
        <label>Ends<input type="time" name="end" value="${b.end}" required></label>
      </div>
      <div data-weekly>
      <label class="inline"><input type="checkbox" name="online" ${b.online ? "checked" : ""}> Online or at home (no travel)</label>
      <label data-travel ${b.online ? "hidden" : ""}>Travel, one way (min)<input type="number" name="travel" min="0" max="600" step="5" value="${b.travel ?? D().settings.travelMin}"></label>
      </div>
      <button class="btn">Save</button>
      ${meets ? `<button type="button" class="btn ghost" data-action="cancel-block" data-id="${id}" data-date="${dateKey}">No class on ${nice}</button>` : ""}
      ${id ? `<button type="button" class="btn ghost danger" data-action="delete-block" data-id="${id}">Delete from every week</button>` : ""}
    </form>`);
}

function openPaste() {
  openModal(`
    <header class="sheet-top"><h2>Paste your classes</h2><button class="x" data-action="close">Close</button></header>
    <form data-form="paste-blocks">
      <p class="muted">One class per line: name, days, time. Add "online" at the end if there is no travel.</p>
      <textarea name="text" rows="9" placeholder="CPE361 Mon Thu 7:30 AM - 10:30 AM&#10;ES038 Mon Thu 3:00 PM - 4:30 PM online" required></textarea>
      <label class="inline"><input type="checkbox" name="replace"> Replace my current classes</label>
      <button class="btn">Add classes</button>
    </form>`);
}

// ---------- habit editor ----------

function openEditor(habitId) {
  const h = habitId ? D().habits.find((x) => x.id === habitId) : null;
  const v = h || { ...M.fromIdea({ title: "", area: "mind", when: "morning", min: 15 }) };
  const c = v.cadence, t = v.time, order = [1, 2, 3, 4, 5, 6, 0], n = v.count || { goal: 8, unit: "glasses", gap: 30 };
  const check = M.CHECKS[v.proof.type] ? v.proof.type : v.area === "body" ? "workout" : "photo";
  openModal(`
    ${sheetTop(h ? "Edit habit" : "New habit")}
    <form data-form="habit" data-id="${h ? h.id : ""}" class="editor">
      <label>Name<input name="title" value="${esc(v.title)}" required maxlength="80"></label>
      <div class="pair"><label>Area<select name="area">${Object.entries(M.AREAS).map(([k, a]) => `<option value="${k}" ${v.area === k ? "selected" : ""}>${a.label}</option>`).join("")}</select></label>
      <label>Type<select name="kind"><option value="once" ${v.count ? "" : "selected"}>Do it once</option><option value="count" ${v.count ? "selected" : ""}>Count all day</option></select></label></div>
      <label>How often<select name="cadenceType" data-action="cadence-type">
          <option value="daily" ${c.type === "daily" ? "selected" : ""}>Every day</option>
          <option value="days" ${c.type === "days" ? "selected" : ""}>Specific days</option>
          <option value="weekly" ${c.type === "weekly" ? "selected" : ""}>X times a week</option>
        </select></label>
        <div class="days" data-show="days" ${c.type === "days" ? "" : "hidden"}>
          ${order.map((d) => `<label><input type="checkbox" name="days" value="${d}" ${(c.days || []).includes(d) ? "checked" : ""}><span>${M.DAY_NAMES[d]}</span></label>`).join("")}
        </div>
        <label data-show="weekly" ${c.type === "weekly" ? "" : "hidden"}>Times per week<input type="number" name="times" min="1" max="7" value="${c.times || 3}"></label>

      <div data-kind="count" ${v.count ? "" : "hidden"}><div class="pair"><label>Goal<input type="number" name="goal" min="2" max="40" value="${n.goal}" inputmode="numeric"></label><label>Of what<input name="unit" maxlength="20" value="${v.count ? esc(n.unit) : ""}" placeholder="glasses"></label><label>Minutes between<input type="number" name="gap" min="0" max="240" step="5" value="${n.gap}" inputmode="numeric"></label></div>
        <p class="muted">Half the goal is Minimum, three quarters is Short, all of it is Full.</p></div>
      <div data-kind="once" ${v.count ? "hidden" : ""}>
        <div class="pair"><label>When<select name="when">${h ? `<option value="">${M.whenLabel(v)}</option>` : ""}${Object.entries(M.WHENS).filter(([, l]) => !h || l !== M.whenLabel(v)).map(([k, l]) => `<option value="${k}" ${!h && k === "morning" ? "selected" : ""}>${l}</option>`).join("")}<option value="exact">Exact time</option></select></label>
        <label>Minutes<input type="number" name="minF" min="1" max="600" value="${v.sizes.F.min}" required inputmode="numeric"></label></div>
        <label data-exact hidden>Time<input type="time" name="exactAt" value="${t.at || "08:00"}"></label>
        <p class="muted" data-tiny ${v.sizes.F.min <= 5 ? "" : "hidden"}>5 minutes or less is just one tap, without sizes.</p>
        <div data-strict-box ${canCheck(v.area) ? "" : "hidden"}><label class="row strict"><span class="grow"><span class="title">Strict</span><span class="sub">The camera checks it every time</span></span><span class="switch"><input type="checkbox" name="strict" ${v.strict ? "checked" : ""}><span></span></span></label>
          <div data-strict-how ${v.strict ? "" : "hidden"}><label>How<select name="proofType">${Object.entries(M.CHECKS).map(([k, l]) => `<option value="${k}" ${check === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
          <div data-workout ${check === "workout" ? "" : "hidden"}>${workoutEditor(v.workout || R.STARTER)}</div>
          <label class="inline" data-photo ${check === "workout" ? "hidden" : ""}><input type="checkbox" name="challenge" ${v.proof.challenge ? "checked" : ""}> Ask me to hold up fingers in the photo</label></div></div>
        <p class="muted" data-nocheck ${canCheck(v.area) ? "hidden" : ""}>A camera can't prove this kind of habit, so it's one tap.</p>
      </div>
      <details class="more"><summary class="link">More options</summary>
        <div data-kind="once" ${v.count ? "hidden" : ""}>
        <fieldset><legend>Sizes</legend><p class="muted">Make the minimum so small you could do it on your worst day.</p>
          <label>Full looks like<input name="whatF" value="${esc(v.sizes.F.what)}" placeholder="Optional"></label>
          ${["S", "M"].map((k) => `<div class="sizerow"><b>${M.SIZES[k]}</b><label>Minutes<input type="number" name="min${k}" min="1" max="600" value="${v.sizes[k].min}"></label><label>What it looks like<input name="what${k}" value="${esc(v.sizes[k].what)}" placeholder="${k === "S" ? "e.g. Brisk walk" : "e.g. Ten squats"}"></label></div>`).join("")}</fieldset>
        <fieldset><legend>Exact timing</legend>
        <select name="timeMode" data-action="time-mode">
          <option value="wake" ${t.mode === "wake" ? "selected" : ""}>Minutes after waking</option>
          <option value="sleep" ${t.mode === "sleep" ? "selected" : ""}>Minutes before sleep</option>
          <option value="fixed" ${t.mode === "fixed" ? "selected" : ""}>Fixed clock time</option>
        </select>
        <label data-show="rel" ${t.mode === "fixed" ? "hidden" : ""}>Minutes<input type="number" name="minutes" min="0" max="1200" step="5" value="${t.minutes ?? 60}"></label>
        <label data-show="fixed" ${t.mode === "fixed" ? "" : "hidden"}>Time<input type="time" name="at" value="${t.at || "08:00"}"></label>
        <div class="pair">
          <label>Grace (min)<input type="number" name="graceMin" min="0" max="240" step="5" value="${v.graceMin}"></label>
          <label>Follow-up after (min, 0 = none)<input type="number" name="followUpMin" min="0" max="600" step="5" value="${v.followUpMin}"></label>
        </div>
        <label class="inline"><input type="checkbox" name="auto" ${M.isAuto(v) ? "checked" : ""}> Move automatically around my classes</label>
        <div class="pair">
          <label>Can be done<select name="place">
            <option value="home" ${h && M.placeOf(v) === "home" ? "selected" : ""}>At home only</option>
            <option value="anywhere" ${!h || M.placeOf(v) === "anywhere" ? "selected" : ""}>Anywhere, even at school</option>
            <option value="commute" ${h && M.placeOf(v) === "commute" ? "selected" : ""}>On the way, while travelling</option>
          </select></label>
        </div>
        <label>When a day is full<select name="full">${Object.entries(M.FULL_DAY).map(([k, l]) => `<option value="${k}" ${(v.full || "") === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <label>Best part of the day<select name="best">
          ${[["", "Closest to its usual time"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]].map(([k, l]) => `<option value="${k}" ${(v.best || "") === k ? "selected" : ""}>${l}</option>`).join("")}
        </select></label>
        <details ${Object.keys(v.dayTimes || {}).length ? "open" : ""}><summary>Set my own time on some days</summary>
          <p class="muted tiny">Leave a day empty to keep it automatic. A time you set here never moves.</p>
          <div class="daytimes">${order.map((d) => `<label>${M.DAY_NAMES[d]}<input type="time" name="day${d}" value="${(v.dayTimes || {})[d] || ""}"></label>`).join("")}</div>
        </details>
        <div class="checks"><small class="muted">Only in these modes (none ticked = all)</small>
          ${D().profiles.map((p) => `<label><input type="checkbox" name="profiles" value="${p.id}" ${v.profiles.includes(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`).join("")}
        </div>
      </fieldset></div>
        <div class="pair"><label>Alarm label<input name="label" value="${esc(v.label || "")}" placeholder="e.g. READ"></label><label>Note<input name="note" value="${esc(v.note)}" placeholder="Optional"></label></div>
        <label class="inline"><input type="checkbox" name="active" ${v.active ? "checked" : ""}> Active</label>
        ${h ? `<button type="button" class="link danger" data-action="delete-habit" data-id="${h.id}">Delete habit</button>` : ""}
      </details>
      <button class="btn main">${h ? "Save" : "Add habit"}</button>
    </form>`);
}

/** Show only what fits the choices made so far. */
function syncHabit(f, el) {
  const count = f.kind.value === "count", ok = canCheck(f.area.value), show = (q, on) => f.querySelectorAll(q).forEach((x) => (x.hidden = !on));
  show('[data-kind="count"]', count); show('[data-kind="once"]', !count);
  show("[data-exact]", f.when.value === "exact");
  show("[data-tiny]", Number(f.minF.value) <= 5);
  show("[data-strict-box]", ok); show("[data-nocheck]", !ok);
  show("[data-strict-how]", f.strict.checked);
  if (el.name === "area" && !f.strict.checked) f.proofType.value = f.area.value === "body" ? "workout" : f.area.value === "hygiene" ? "selfie" : "photo";
  show("[data-workout]", f.proofType.value === "workout"); show("[data-photo]", f.proofType.value !== "workout");
  show('[data-show="days"]', f.cadenceType.value === "days"); show('[data-show="weekly"]', f.cadenceType.value === "weekly");
  if (["minS", "minM"].includes(el.name)) f.dataset.sized = "1";
  if (el.name === "minF" && !f.dataset.sized) { // the smaller sizes follow until they are set by hand
    const d = M.defaultSizes({ durationMin: Math.max(1, Number(f.minF.value) || 1) });
    f.minS.value = d.S.min; f.minM.value = d.M.min;
  }
}

const moveRow = (x) => `<div class="moverow">
  <label>Exercise<select name="wId">${Object.entries(R.MOVES).map(([k, m]) => `<option value="${k}" ${k === x.id ? "selected" : ""}>${m.name}</option>`).join("")}</select></label>
  <label>Sets<input type="number" name="wSets" min="1" max="10" value="${x.sets}"></label>
  <label><span data-unit>${R.MOVES[x.id].hold ? "Seconds" : "Reps"}</span><input type="number" name="wReps" min="1" max="300" value="${x.reps}"></label>
  <label>Weight or band<input name="wWeight" maxlength="20" value="${esc(x.weight || "")}" placeholder="Optional"></label>
  <button type="button" class="link danger" data-action="remove-move">Remove</button></div>`;
const workoutEditor = (w) => `<p class="muted">Full is everything below. Short is one set of each. Minimum is one set of the first exercise, up to 10 reps.</p>
  <div data-moves>${w.items.filter((x) => R.MOVES[x.id]).map(moveRow).join("")}</div>
  <button type="button" class="link" data-action="add-move">Add an exercise</button>
  <label>Rest between sets (sec)<input type="number" name="wRest" min="0" max="300" step="5" value="${w.rest}"></label>`;
function readWorkout(fd) {
  const num = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(v)) || lo)), sets = fd.getAll("wSets"), reps = fd.getAll("wReps"), weight = fd.getAll("wWeight");
  return { rest: num(fd.get("wRest"), 0, 300), items: fd.getAll("wId").map((id, i) => ({ id, sets: num(sets[i], 1, 10), reps: num(reps[i], 1, 300), ...(weight[i].trim() ? { weight: weight[i].trim() } : {}) })) };
}

function readHabitForm(form) {
  const fd = new FormData(form);
  const type = fd.get("cadenceType");
  const cadence = type === "days" ? { type, days: fd.getAll("days").map(Number) } : type === "weekly" ? { type, times: Math.max(1, Math.min(7, Number(fd.get("times")) || 1)) } : { type: "daily" };
  const mode = fd.get("timeMode");
  const num = (k, lo, hi) => Math.max(lo, Math.min(hi, Math.round(Number(fd.get(k))) || lo)), when = fd.get("when"), strict = fd.get("strict") === "on" && canCheck(fd.get("area")), once = fd.get("kind") !== "count";
  return {
    title: fd.get("title").trim(),
    label: fd.get("label").trim().toUpperCase(),
    note: fd.get("note").trim(),
    area: fd.get("area"),
    cadence,
    time: mode === "fixed" ? { mode, at: fd.get("at") } : { mode, minutes: Number(fd.get("minutes")) || 0 },
    auto: fd.get("auto") === "on",
    sizes: Object.fromEntries(["F", "S", "M"].map((k) => [k, { min: Math.max(1, Number(fd.get("min" + k)) || 1), what: fd.get("what" + k).trim() }])),
    place: fd.get("place"),
    best: fd.get("best"),
    full: fd.get("full"),
    dayTimes: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].filter((d) => fd.get("day" + d)).map((d) => [d, fd.get("day" + d)])),
    profiles: fd.getAll("profiles"),
    graceMin: Number(fd.get("graceMin")) || 0,
    followUpMin: Number(fd.get("followUpMin")) || 0,
    strict: strict && once,
    proof: { type: fd.get("proofType"), prompt: "", challenge: fd.get("challenge") === "on", aiCheck: false },
    ...(fd.get("proofType") === "workout" ? { workout: readWorkout(fd) } : {}),
    count: once ? null : { goal: num("goal", 2, 40), unit: fd.get("unit").trim() || "times", gap: num("gap", 0, 240) },
    active: fd.get("active") === "on",
    // the simple choice wins over the exact fields under More options
    ...(M.WHENS[when] ? { ...M.timing(when), dayTimes: {}, ...(when === "ride" || when === "bed" ? {} : { place: fd.get("place") === "commute" ? "anywhere" : fd.get("place") }) } : when === "exact" ? { time: { mode: "fixed", at: fd.get("exactAt") }, auto: false, dayTimes: {} } : {}),
  };
}

// ======================= EVENTS =======================

async function setupStep(result) {
  if (!result) return;
  await M.save();
  if (result === "done") { ui.view = "today"; await commit(); toast("Your jeep is ready. Start with the first stop."); }
  else render();
  if (result !== true) window.scrollTo(0, 0);
}
document.addEventListener("click", (e) => { const b = e.target.closest("button[data-setup]"); if (b) setupStep(setupClick(b)); });
document.addEventListener("submit", (e) => { if (e.target.dataset.setupForm) { e.preventDefault(); setupStep(setupSubmit(e.target)); } });

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "INPUT" || el.tagName === "SELECT") return;
  const id = el.dataset.id;
  switch (el.dataset.action) {
    case "goto": ui.view = el.dataset.view; ui.planDate = ui.board = null; render(); window.scrollTo(0, 0); break;
    case "close": closeModal(); break;
    case "push-on": case "push-off": case "push-test": {
      const [job, done] = { "push-on": [Push.turnOn, "Reminders are on"], "push-off": [Push.turnOff, "Reminders are off"], "push-test": [Push.test, "Test sent"] }[el.dataset.action];
      el.disabled = true;
      try { await job(); toast(done); } catch (e) { toast(navigator.onLine ? `${e.message}. Try again.` : "You're offline. Try again when you're connected."); }
      if (ui.view === "more") render();
      break;
    }
    case "open-stop": openStop(id); break;
    case "finish": await finish(id); break;
    case "size": {
      const inSheet = !!el.closest("dialog"), day = currentDay();
      if (id.startsWith("study-")) ui.size[id] = el.dataset.size;
      else setDay(day, { size: { ...(M.overrideFor(day) || {}).size, [id]: el.dataset.size } });
      if (!inSheet) ui.board = id;
      await commit();
      if (inSheet) openStop(id);
      (document.querySelector(`${inSheet ? "dialog" : ".board"} [data-size="${el.dataset.size}"]`) || document.body).focus({ preventScroll: true });
      break;
    }
    case "start-workout": await startWorkout(id); break;
    case "skip-camera": {
      const h = D().habits.find((x) => x.id === id);
      if (cameraSkips()) await saveWorkout(h, M.sizeFor(h, currentDay()), { pass: true });
      break;
    }
    case "live-photo": await livePhoto(); break;
    case "add-move": { const box = el.closest("form").querySelector("[data-moves]"); box.insertAdjacentHTML("beforeend", moveRow({ id: "curl", sets: 2, reps: 10 })); break; }
    case "remove-move": { const box = el.closest("[data-moves]"); if (box.children.length > 1) el.closest(".moverow").remove(); else toast("A workout needs at least one exercise"); break; }
    case "stay": {
      const d = M.fromKey(el.dataset.date);
      await withUndo(`Kept on ${d.toLocaleDateString("en-US", { weekday: "long" })}`, () => setDay(d, { stay: [...((M.overrideFor(d) || {}).stay || []), id] }));
      break;
    }
    case "full-size": {
      const d = M.fromKey(el.dataset.date);
      await withUndo("Back to Full", () => setDay(d, { size: { ...(M.overrideFor(d) || {}).size, [id]: "F" } }));
      break;
    }
    case "just-min": {
      const day = currentDay();
      setDay(day, { size: { ...(M.overrideFor(day) || {}).size, [id]: "M" } });
      await finish(id);
      break;
    }
    case "skip": {
      const day = currentDay(), h = D().habits.find((x) => x.id === id);
      if (!M.passesLeft()) return toast(`No passes left. One comes back in ${M.passIn()} good ${M.passIn() === 1 ? "day" : "days"}. The smallest size still counts.`);
      await withUndo(`Pass used. ${M.passesLeft() - 1} left`, () => M.usePass(h, day));
      break;
    }
    case "count-add": {
      const day = currentDay(), h = D().habits.find((x) => x.id === id), wait = M.waitFor(h, day);
      if (wait) { openForgot(h, wait); break; }
      await addGlass(h, 1);
      break;
    }
    case "count-forgot": {
      const day = currentDay(), h = D().habits.find((x) => x.id === id), e = (D().days[M.dayKey(day)] ||= { date: M.dayKey(day) });
      closeModal();
      (e.forgot ||= {})[id] = (e.forgot[id] || 0) + 1;
      await addGlass(h, Number(el.dataset.n));
      break;
    }
    case "ask-strict": openStrict(); break;
    case "backup-later": D().settings.askedBackup = Date.now(); await commit(); break;
    case "later": {
      const day = currentDay(), h = D().habits.find((x) => x.id === id), at = M.nextFree(h, day, M.nowOf());
      if (at === null) return toast("No free time left today. Try the minimum now.");
      await withUndo(`Moved to ${M.fmtTime(at)}`, () => setDay(day, { times: { ...(M.overrideFor(day) || {}).times, [id]: M.toHHMM(at) } }));
      break;
    }
    case "open-time": openTime(el.dataset.what, id, el.dataset.date); break;
    case "auto-time": {
      const { what, date } = el.dataset, d = M.fromKey(date), o = D().overrides[date] || {}, dow = d.getDay();
      await withUndo("Using the suggested time", () => {
        if (what === "habit") {
          const h = D().habits.find((x) => x.id === id);
          if (o.times) delete o.times[id];
          if (h.dayTimes) delete h.dayTimes[dow];
          if (h.autoTime) { h.time = h.autoTime.time; h.auto = h.autoTime.auto; delete h.autoTime; }
        } else {
          delete o[what];
          const p = M.profileFor(d);
          if (p.days && p.days[dow]) delete p.days[dow][what];
        }
      });
      break;
    }
    case "use-sleep": {
      const d = M.fromKey(el.dataset.date), at = M.sleepPlan(d).best;
      await withUndo(`Asleep by ${M.fmtTime(at)}`, () => setDay(d, { sleep: M.toHHMM(at) }));
      break;
    }
    case "open-mode": openMode(); break;
    case "use-mode":
      await withUndo(`${D().profiles.find((p) => p.id === id).name} is on`, () => { D().settings.activeProfileId = id; });
      break;
    case "offer": {
      const h = D().habits.find((x) => x.id === id), to = Number(el.dataset.to);
      await withUndo(to ? `Now ${dur(to)}` : `Staying at ${dur(h.sizes.F.min)}`, () => {
        h.offerAt = M.dayKey(currentDay());
        if (to) { h.sizes.F.min = to; h.sizes.S.min = Math.max(h.sizes.M.min, Math.round(to / 2)); }
      });
      break;
    }
    case "welcome": {
      D().settings.welcomed = partsOn() + 1;
      await commit();
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast(PARTS[partsOn() - 1].line);
      break;
    }
    case "undo-toast": {
      const undo = toast.undo;
      $("#toast").classList.remove("show");
      toast.undo = null;
      if (undo) { await undo(); await commit(); }
      break;
    }
    case "view-proof": viewProof(id); break;
    case "undo-log": {
      const log = D().logs.find((l) => l.id === id);
      if (log && log.proofId) await P.deletePhoto(log.proofId);
      D().logs = D().logs.filter((l) => l.id !== id);
      closeModal();
      await commit();
      break;
    }
    case "new-habit": openEditor(null); break;
    case "edit-habit": openEditor(id); break;
    case "delete-habit":
      await withUndo("Habit deleted", () => {
        D().habits = D().habits.filter((h) => h.id !== id);
        D().logs = D().logs.filter((l) => l.habitId !== id);
      });
      break;
    case "new-task": openPlan(null, el.dataset.date); break;
    case "edit-plan": openPlan(id); break;
    case "delete-plan":
      await withUndo("Plan deleted. Habits moved back.", () => {
        D().plans = D().plans.filter((p) => p.id !== id);
      });
      break;
    case "pick-date": {
      ui.calDate = el.dataset.date;
      ui.calMonth = `${ui.calDate.slice(0, 7)}-01`;
      render();
      document.querySelector(".cell.sel").focus({ preventScroll: true });
      break;
    }
    case "open-date":
      ui.view = "study";
      ui.calDate = el.dataset.date;
      ui.calMonth = `${ui.calDate.slice(0, 7)}-01`;
      ui.calSubject = "";
      render();
      window.scrollTo(0, 0);
      break;
    case "cal-month": ui.calMonth = el.dataset.to; render(); break;
    case "cal-today": ui.calMonth = ui.calDate = null; render(); break;
    case "edit-task": openTask(id); break;
    case "open-study": openStudy(id, el.dataset.len); break;
    case "delete-task":
      await withUndo("Deleted", () => {
        D().tasks = D().tasks.filter((t) => t.id !== id);
      });
      break;
    case "new-block": openBlock(null); break;
    case "edit-block": {
      const w = M.weekStart(M.fromKey(planKey()));
      openBlock(id, {}, el.dataset.date || M.dayKey(M.addDays(w, (Number(el.dataset.d) + 6) % 7)));
      break;
    }
    case "paste-blocks": openPaste(); break;
    case "delete-block":
      await withUndo("Class deleted", () => { D().blocks = D().blocks.filter((b) => b.id !== id); });
      break;
    case "cancel-block": {
      const d = M.fromKey(el.dataset.date);
      await withUndo("Cancelled for that day only", () => setDay(d, { off: [...((M.overrideFor(d) || {}).off || []), id] }));
      break;
    }
    case "plan-dow": {
      const d = M.fromKey(planKey());
      ui.planDate = M.dayKey(M.addDays(M.weekStart(d), (Number(el.dataset.d) + 6) % 7));
      render();
      break;
    }
    case "add-profile":
      D().profiles.push({ id: M.uid(), name: "New mode", wake: "07:00", sleep: "23:00" });
      await commit();
      break;
    case "delete-profile":
      await withUndo("Mode deleted", () => {
        D().profiles = D().profiles.filter((p) => p.id !== id);
        if (D().settings.activeProfileId === id) D().settings.activeProfileId = D().profiles[0].id;
        D().habits.forEach((h) => (h.profiles = h.profiles.filter((p) => p !== id)));
      });
      break;
    case "plan-step": ui.planDate = M.dayKey(M.addDays(M.fromKey(planKey()), Number(el.dataset.delta))); render(); break;
    case "clear-override": await withUndo("Back to the normal week", () => { const d = M.fromKey(planKey()); if (planKey() >= M.dayKey(currentDay())) for (const x of [...(D().overrides[planKey()].skip || [])]) { const h = D().habits.find((y) => y.id === x); if (h) M.returnPass(h, d); } delete D().overrides[planKey()]; }); break;
    case "copy-alarms": {
      const list = M.alarmsFor(M.fromKey(planKey())).map((a) => `${M.fmtTime(M.toMin(a.time))}  ${a.label}`).join("\n");
      try { await navigator.clipboard.writeText(list); toast("Alarm list copied"); } catch (_) { toast("Copy not allowed here"); }
      break;
    }
    case "download-alarms":
      download(`alarms-${planKey()}.json`, { date: planKey(), alarms: M.alarmsFor(M.fromKey(planKey())) });
      break;
    case "export":
      D().settings.exportedAt = Date.now();
      await commit();
      download(`steady-backup-${M.dayKey(new Date())}.json`, D());
      break;
    case "clean-photos": {
      const cutoff = Date.now() - 30 * 86400000;
      let n = 0;
      for (const l of D().logs) if (l.proofId && l.at < cutoff) { await P.deletePhoto(l.proofId); l.proofId = null; n++; }
      await commit();
      toast(`${n} old photo${n === 1 ? "" : "s"} deleted`);
      break;
    }
    case "reset":
      await withUndo("Starting over. Undo brings everything back", () => { M.state.data = M.normalize(M.newState()); });
      break;
  }
});

document.addEventListener("input", (e) => {
  if (e.target.form && e.target.form.dataset.form === "habit" && ["minF", "minS", "minM"].includes(e.target.name)) syncHabit(e.target.form, e.target);
  if (["hours", "dueTime", "end"].includes(e.target.name)) e.target.dataset.typed = "1";
});

document.addEventListener("toggle", (e) => {
  const id = e.target.dataset && e.target.dataset.fold;
  if (!id) return;
  ui.open[e.target.open ? "add" : "delete"](id);
  ui.open[e.target.open ? "delete" : "add"](`-${id}`); // remember when the user closed it
}, true);

document.addEventListener("change", async (e) => {
  const el = e.target;
  if (el.form && el.form.dataset.form === "task") return syncTask(el.form);
  if (el.name === "wId") el.closest(".moverow").querySelector("[data-unit]").textContent = R.MOVES[el.value].hold ? "Seconds" : "Reps";
  if (el.form && el.form.dataset.form === "habit") syncHabit(el.form, el);
  if (el.dataset.pick || el.dataset.strict) { if (setupChange(el)) render(); M.save(); return; }
  if (el.form && el.form.dataset.form === "block") {
    const f = el.form, one = f.scope && f.scope.value === "day";
    f.querySelectorAll("[data-weekly]").forEach((x) => (x.hidden = one));
    f.querySelector("[data-travel]").hidden = f.online.checked;
    return;
  }
  if (el.form && el.form.dataset.form === "plan") {
    const f = el.form;
    if (f.kind && f.kind.value !== "plan") {
      openTask(null, f.date.value, f.title.value, f.kind.value);
      return syncTask($("#modal form"));
    }
    f.querySelector("[data-timed]").hidden = f.allDay.checked;
    f.querySelector("[data-allday]").hidden = !f.allDay.checked;
    f.querySelector("[data-travel]").hidden = f.online.checked;
    if (el.name === "start" && !f.end.dataset.typed) f.end.value = M.toHHMM(M.toMin(f.start.value) + 120);
    return;
  }
  switch (el.dataset.action) {
    case "cal-subject": ui.calSubject = el.value; render(); break;
    case "toggle-active": {
      const h = D().habits.find((x) => x.id === el.dataset.id);
      h.active = el.checked;
      await commit();
      break;
    }
    case "proof-file": onProofFile(el.files && el.files[0]); break;
    case "cadence-type": {
      const f = el.form;
      f.querySelector('[data-show="days"]').hidden = el.value !== "days";
      f.querySelector('[data-show="weekly"]').hidden = el.value !== "weekly";
      break;
    }
    case "time-mode": {
      const f = el.form;
      f.querySelector('[data-show="rel"]').hidden = el.value === "fixed";
      f.querySelector('[data-show="fixed"]').hidden = el.value !== "fixed";
      break;
    }
    case "import": {
      const file = el.files[0];
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (!data.habits || !data.profiles) throw new Error("not a backup");
        M.state.data = M.normalize(data);
        await commit();
        toast("Backup imported");
      } catch (_) {
        toast("That file is not a Steady backup");
      }
      break;
    }
  }
});

document.addEventListener("submit", async (e) => {
  const f = e.target;
  if (!f.dataset.form) return;
  e.preventDefault();
  const fd = new FormData(f);
  switch (f.dataset.form) {
    case "reflect": {
      const key = f.dataset.date;
      D().days[key] = { ...(D().days[key] || { date: key }), mood: Number(fd.get("mood")) || null, wentWell: fd.get("wentWell"), doBetter: fd.get("doBetter") };
      await commit();
      toast("Review saved");
      break;
    }
    case "proof": await saveProof(f); break;
    case "habit": {
      const data = readHabitForm(f);
      if (data.cadence.type === "days" && !data.cadence.days.length) return toast("Pick at least one day");
      const id = f.dataset.id;
      if (id) Object.assign(D().habits.find((h) => h.id === id), data);
      else D().habits.push({ id: M.uid(), createdAt: Date.now(), ...data });
      closeModal();
      await commit();
      const strict = D().habits.filter((h) => h.active && M.checkOf(h)).length;
      toast(data.strict && strict > 3 ? `Saved. ${strict} strict habits means the camera up to ${strict} times a day` : id ? "Habit saved" : "Habit added");
      break;
    }
    case "profile": {
      const p = D().profiles.find((x) => x.id === f.dataset.id);
      Object.assign(p, { name: fd.get("name").trim() || p.name, wake: fd.get("wake") || p.wake, sleep: fd.get("sleep") || p.sleep, size: fd.get("size") });
      await commit();
      toast("Mode saved");
      break;
    }
    case "time": {
      const { what, id, date } = f.dataset, at = fd.get("at"), scope = fd.get("scope"), d = M.fromKey(date), dow = d.getDay(), o = M.overrideFor(d) || {};
      await withUndo(`Set to ${M.fmtTime(M.toMin(at))}`, () => {
        if (what === "habit") {
          const h = D().habits.find((x) => x.id === id);
          if (scope === "day") return setDay(d, { times: { ...o.times, [id]: at } });
          if (o.times) delete o.times[id];
          if (scope === "week") h.dayTimes = { ...h.dayTimes, [dow]: at };
          else { h.autoTime ||= { time: h.time, auto: h.auto }; h.time = { mode: "fixed", at }; h.auto = false; h.dayTimes = {}; }
        } else {
          if (scope === "day") return setDay(d, { [what]: at });
          const p = M.profileFor(d);
          delete o[what];
          if (scope === "week") p.days = { ...p.days, [dow]: { ...(p.days || {})[dow], [what]: at } };
          else { p[what] = at; for (const x of Object.values(p.days || {})) delete x[what]; }
        }
      });
      break;
    }
    case "push": {
      await Push.setPrefs({ kinds: fd.getAll("kinds"), lead: Math.max(0, Math.min(120, Number(fd.get("lead")) || 0)) });
      toast("Reminders saved");
      break;
    }
    case "jeep": {
      D().settings.jeep = { name: (fd.get("name").trim() || "STEADY").toUpperCase(), paint: fd.get("paint") };
      await commit();
      window.scrollTo({ top: 0, behavior: "smooth" });
      toast("Fresh paint");
      break;
    }
    case "settings": {
      const num = (k, max) => Math.max(0, Math.min(max, Number(fd.get(k)) || 0)), semStart = fd.get("semStart"), semEnd = fd.get("semEnd");
      if (semStart && semEnd && semEnd < semStart) return toast("The semester ends before it starts");
      Object.assign(D().settings, { semStart, semEnd, travelMin: num("travelMin", 240), bufferMin: num("bufferMin", 120), readyMin: num("readyMin", 240), lunchMin: num("lunchMin", 180), freeMin: num("freeMin", 240), fullDays: fd.get("fullDays") === "on", studyMin: num("studyMin", 360), studyMax: Math.max(30, num("studyMin", 360), num("studyMax", 600)), sleepGoal: Math.round(num("sleepHours", 12) * 60) || 480, dayEnd: fd.get("dayEnd") || "03:00" });
      await commit();
      toast("Settings saved");
      break;
    }
    case "block": {
      if (fd.get("scope") === "day") {
        const d = M.fromKey(f.dataset.date), start = fd.get("start"), end = fd.get("end");
        if (end <= start) return toast("The end time must be after the start");
        await withUndo("Moved for that day only", () => setDay(d, { moved: { ...(M.overrideFor(d) || {}).moved, [f.dataset.id]: { start, end } } }));
        break;
      }
      const b = { name: fd.get("name").trim(), kind: fd.get("kind"), days: fd.getAll("days").map(Number), start: fd.get("start"), end: fd.get("end"), online: fd.get("online") === "on", travel: Math.max(0, Number(fd.get("travel")) || 0) };
      if (b.travel === D().settings.travelMin) delete b.travel; // follow the usual travel time
      if (!b.days.length) return toast("Pick at least one day");
      if (b.start === b.end || (b.kind === "class" && b.end < b.start)) return toast("The end time must be after the start");
      const old = D().blocks.find((x) => x.id === f.dataset.id);
      if (old) { delete old.travel; Object.assign(old, b); }
      else D().blocks.push({ id: M.uid(), ...b });
      closeModal();
      await commit();
      toast("Saved. Habits moved to fit.");
      break;
    }
    case "paste-blocks": {
      const { blocks, bad } = M.parseBlocks(fd.get("text"));
      if (bad.length) return toast(`Can't read: ${bad[0]}`);
      if (fd.get("replace")) D().blocks = D().blocks.filter((b) => b.kind !== "class");
      D().blocks.push(...blocks);
      closeModal();
      await commit();
      toast(`${blocks.length} added. Habits moved to fit.`);
      break;
    }
    case "task": {
      const old = D().tasks.find((x) => x.id === f.dataset.id);
      const kind = fd.get("kind");
      const t = { title: fd.get("title").trim() || M.TASK_KINDS[kind], subject: fd.get("subject") || fd.get("subjectOther").trim(), kind, due: fd.get("due"), dueTime: fd.get("dueTime"), minutes: Math.max(0, Math.round(Number(fd.get("hours")) * 60)), done: fd.get("done") === "on" };
      if (!old && t.due < M.dayKey(currentDay())) return toast("That date has passed");
      if (old) Object.assign(old, t);
      else D().tasks.push({ id: M.uid(), createdAt: Date.now(), log: {}, ...t });
      ui.calDate = t.due;
      ui.calMonth = `${t.due.slice(0, 7)}-01`;
      if (ui.calSubject && ui.calSubject !== "@school" && ui.calSubject !== t.subject) ui.calSubject = "";
      closeModal();
      await commit();
      toast(t.done ? "Marked finished" : t.minutes ? "Saved. Study time planned." : "Saved to your calendar");
      break;
    }
    case "plan": {
      const old = D().plans.find((x) => x.id === f.dataset.id);
      const p = { title: fd.get("title").trim(), date: fd.get("date"), allDay: fd.get("allDay") === "on", start: fd.get("start"), end: fd.get("end"), online: fd.get("online") === "on", travel: Math.max(0, Number(fd.get("travel")) || 0) };
      if (!p.title) return toast("Give the plan a name");
      if (!old && p.date < M.dayKey(currentDay())) return toast("That date has passed");
      if (!p.allDay && (p.start === p.end || (p.end < p.start && p.start < "15:00"))) return toast("The end time must be after the start");
      if (old) Object.assign(old, p);
      else D().plans.push({ id: M.uid(), ...p });
      ui.calDate = p.date;
      ui.calMonth = `${p.date.slice(0, 7)}-01`;
      if (ui.calSubject && ui.calSubject !== "@me") ui.calSubject = "";
      closeModal();
      await commit();
      const n = M.movedByPlans(M.fromKey(p.date)).length;
      toast(p.allDay ? "Saved. Habits and study pause that day." : n ? `Saved. ${n} thing${n === 1 ? "" : "s"} moved to make room.` : "Saved. Nothing had to move.");
      break;
    }
    case "study": {
      const t = D().tasks.find((x) => x.id === f.dataset.id), key = M.dayKey(currentDay()), before = JSON.stringify(D());
      t.log = { ...t.log, [key]: ((t.log || {})[key] || 0) + Number(fd.get("minutes")) };
      t.sat = { ...t.sat, [key]: ((t.sat || {})[key] || 0) + 1 };
      if (fd.get("done") === "on") t.done = true;
      await boarded("study", () => { M.state.data = JSON.parse(before); });
      break;
    }
    case "override": {
      const key = planKey(), d = M.fromKey(key), had = (D().overrides[key] || {}).skip || [], want = fd.getAll("skip"), add = want.filter((x) => !had.includes(x)), back = had.filter((x) => !want.includes(x));
      if (key < M.dayKey(currentDay()) && (add.length || back.length)) return toast("That day is already over");
      const find = (id) => D().habits.find((h) => h.id === id);
      if (add.length > Math.min(M.PASSES, M.passesLeft() + back.length)) return toast(`You have ${M.passesLeft()} ${M.passesLeft() === 1 ? "pass" : "passes"} left`);
      D().overrides[key] = { ...D().overrides[key], profileId: fd.get("profileId") || null, noClass: fd.get("noClass") === "on" };
      back.forEach((x) => (find(x) ? M.returnPass(find(x), d) : 0));
      add.forEach((x) => M.usePass(find(x), d));
      await commit();
      toast("Day saved");
      break;
    }
    case "strict": {
      const on = fd.getAll("strict");
      for (const h of D().habits) if (!h.count && canCheck(h.area) && M.CHECKS[h.proof.type]) h.strict = on.includes(h.id);
      D().settings.askStrict = false;
      closeModal();
      await commit();
      toast(on.length ? `${on.length} strict ${on.length === 1 ? "habit" : "habits"}. The rest is one tap` : "No strict habits. Everything is one tap");
      break;
    }
  }
});

// tap an empty space in the week to add a class there
document.addEventListener("click", (e) => {
  if (!e.target.classList.contains("col")) return;
  const col = e.target, start = (Number(col.dataset.first) + Math.floor((e.offsetY / 40) * 2) / 2) * 60;
  openBlock(null, { days: [Number(col.dataset.d)], start: M.toHHMM(start), end: M.toHHMM(Math.min(1435, start + 90)) });
});
// tap outside a sheet to close it
$("#modal").addEventListener("click", (e) => { if (e.target.id === "modal") closeModal(); });
$("#modal").addEventListener("close", () => (ui.proof = null));

function download(name, obj) {
  if (window.previewMode) return toast("Downloads work in the real app only");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// refresh statuses every minute while open
// Skipped while a sheet is open or a review is half written, so nothing typed is lost.
function followClock() {
  if (document.hidden || $("#modal").open || ui.view !== "today" || !D().settings.setup) return;
  const review = $('form[data-form="reflect"]');
  const typing = review && [...review.querySelectorAll("textarea")].some((t) => t === document.activeElement || t.value !== t.defaultValue);
  const picked = review && [...review.querySelectorAll("input")].some((r) => r.checked !== r.defaultChecked);
  if (!typing && !picked) render();
}
setInterval(followClock, 60000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) Push.sync(); });
document.addEventListener("visibilitychange", followClock); // catch up right away when the app is opened again

// ======================= START =======================

$("#tabs").innerHTML = TABS.map(([v, l]) => `<button data-action="goto" data-view="${v}">${icon({ study: "tasks", plan: "schedule" }[v] || v)}${l}</button>`).join("");
await M.load();
await Push.init();
if (window.previewMode) (await import("./sample.js")).seed(M, render, ui);
render();
M.save(); // keep today's list of what was due, even if nothing gets finished

if ("serviceWorker" in navigator && window.isSecureContext && !window.previewMode) navigator.serviceWorker.register("./sw.js").catch(() => {});

