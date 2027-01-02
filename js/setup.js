// The first two minutes: the user's own classes, day and habits. Ends by showing their real plan.
// The draft is saved as they go, so closing the app in the middle loses nothing.
import * as M from "./model.js";
import { rider } from "./jeep.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const DAYS = [1, 2, 3, 4, 5, 6, 0];
const OFTEN = { "0123456": "Every day", "12345": "Weekdays", "135": "M W F", "246": "T Th S", "06": "Weekends" };
const often = (d) => [...(d || [0, 1, 2, 3, 4, 5, 6])].sort().join("");
const draft = () => (M.state.data.draft ||= { step: 0, blocks: [], travel: 30, wake: "07:00", sleep: "23:00", picks: [] });
const checkable = () => draft().picks.filter((p) => p.check);
/** The strict step only shows when a picked habit can be checked. */
const steps = () => ["classes", "day", "habits", ...(checkable().length ? ["strict"] : []), "plan"];
const dayText = (days) => DAYS.filter((d) => days.includes(d)).map((d) => M.DAY_NAMES[d]).join(", ");
const time = (t) => M.fmtTime(M.toMin(t));

/** h = { road, route, stopsOf, install }: pieces of the main app this screen reuses. */
export function viewSetup(h) {
  const d = draft(), list = steps(), at = Math.min(d.step, list.length - 1), name = list[at];
  const on = d.picks.map((p) => ({ area: p.area || "mind" }));
  return `<section class="top-scene noon setup-scene">${h.road(600, on, Math.max(6, on.length + 1), null)}<header><div><h1>${{ classes: "Your week", day: "Your day", habits: "Your habits", strict: "Be strict?", plan: "Your first plan" }[name]}</h1><p>Step ${at + 1} of ${list.length}</p></div></header></section>
  <div class="setup">${{ classes, day, habits, strict, plan }[name](h)}</div>
  ${name === "plan" ? "" : `<div class="setup-nav">${at ? `<button class="btn ghost" data-setup="back">Back</button>` : ""}<button class="btn" data-setup="next">${name === "classes" && !d.blocks.length ? "I have no classes or work" : name === "habits" && !d.picks.length ? "Pick at least one" : "Next"}</button></div>`}`;
}

function classes() {
  const d = draft();
  return `<p>Add your classes and work. Habits will fit around them, including your travel time.</p>
  ${d.blocks.map((b, i) => `<div class="row"><span class="grow"><span class="title">${esc(b.name)}</span><span class="sub">${dayText(b.days)}, ${time(b.start)} to ${time(b.end)}${b.online ? ", online" : ""}</span></span><button class="link" data-setup="drop-block" data-i="${i}">Remove</button></div>`).join("")}
  <form data-setup-form="block" class="setup-form">
    <label>Name<input id="s-name" name="name" placeholder="e.g. CPE361 or Cafe shift" maxlength="40"></label>
    <div class="days" role="group" aria-label="Days">${DAYS.map((x) => `<label><input type="checkbox" name="days" value="${x}"><span>${M.DAY_NAMES[x]}</span></label>`).join("")}</div>
    <div class="pair"><label>Starts<input type="time" id="s-start" name="start" value="07:30"></label><label>Ends<input type="time" id="s-end" name="end" value="10:30"></label></div>
    <div class="pair"><label>Type<select id="s-kind" name="kind"><option value="class">Class</option><option value="work">Work</option></select></label></div>
    <label class="inline"><input type="checkbox" name="online"> Online, no travel</label>
    <p class="warn" data-err role="alert"></p>
    <button class="btn ghost">Add to my week</button>
  </form>
  <details><summary class="link">Paste a list instead</summary><form data-setup-form="paste"><label>One class per line<textarea id="s-paste" name="text" rows="4" placeholder="CPE361 Mon Thu 7:30 AM - 10:30 AM&#10;ES038 Mon Thu 3:00 PM - 4:30 PM online"></textarea></label><p class="warn" data-err role="alert"></p><button class="btn ghost">Add these</button></form></details>`;
}

function day() {
  const d = draft();
  return `<form data-setup-form="day" class="setup-form">
    ${d.blocks.some((b) => !b.online) ? `<label>Travel to school or work, one way (minutes)<input type="number" id="s-travel" name="travel" min="0" max="240" step="5" value="${d.travel}" inputmode="numeric"></label>` : ""}
    <div class="pair"><label>I usually wake at<input type="time" id="s-wake" name="wake" value="${d.wake}"></label><label>I usually sleep at<input type="time" id="s-sleep" name="sleep" value="${d.sleep}"></label></div>
    <p class="muted">Close is good enough. On early class days, Steady suggests an earlier time. You can change any of this later.</p></form>`;
}

function habits() {
  const d = draft(), has = (t) => d.picks.find((p) => p.title === t), n = d.picks.length;
  return `<p>Start with <b>3</b>. You can add more once these feel easy.${n > 5 ? ` <b class="warn">You picked ${n}. Most people keep a few and drop the rest.</b>` : ""}</p>
  ${d.picks.map((p, i) => `<div class="pick"><div class="row">${rider(p.area || "mind", i)}<span class="grow"><span class="title">${esc(p.title)}</span></span><button class="link" data-setup="drop-pick" data-i="${i}">Remove</button></div>
    ${p.count ? `<p class="sub">${p.count.goal} ${p.count.unit}, any time of the day</p>` : `<div class="pair"><label>When<select data-pick="when" data-i="${i}" id="p-when-${i}">${Object.entries(M.WHENS).map(([k, l]) => `<option value="${k}" ${k === p.when ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Days<select data-pick="days" data-i="${i}" id="p-days-${i}">${Object.entries(OFTEN).map(([k, l]) => `<option value="${k}" ${k === often(p.days) ? "selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>Minutes<input type="number" data-pick="min" data-i="${i}" id="p-min-${i}" min="1" max="300" value="${p.min}" inputmode="numeric"></label></div>`}</div>`).join("")}
  <form data-setup-form="own" class="own"><label>Type your own<input id="s-own" name="title" maxlength="60" placeholder="e.g. Practice guitar"></label><button class="btn ghost">Add</button></form>
  <h2>Ideas</h2><div class="ideas">${M.IDEAS.filter((x) => !has(x.title)).map((x) => `<button data-setup="idea" data-t="${esc(x.title)}">${esc(x.title)}</button>`).join("")}</div>`;
}

function strict() {
  const n = checkable().filter((p) => p.strict).length;
  return `<p>A strict habit needs the camera every time, even at its smallest. It's the one you can't talk your way out of.</p>
  ${checkable().map((p) => `<label class="row strict"><span class="grow"><span class="title">${esc(p.title)}</span><span class="sub">${p.check === "workout" ? "The camera counts your reps" : "A live photo, never from the gallery"}</span></span><span class="switch"><input type="checkbox" data-strict="${esc(p.title)}" ${p.strict ? "checked" : ""}><span></span></span></label>`).join("")}
  <p class="muted">${n > 3 ? `That means the camera ${n} times a day. Are you sure?` : "Everything else is one tap. You can change this any time."}</p>`;
}

/** Puts the draft into the real app, so the last step can show the real plan. */
export function applyDraft() {
  const d = draft(), D = M.state.data, p = D.profiles[0];
  D.blocks = d.blocks.map((b) => ({ ...b }));
  D.settings.travelMin = d.travel;
  Object.assign(p, { wake: d.wake, sleep: d.sleep });
  const seen = {};
  D.habits = d.picks.map((x) => M.fromIdea(x, (seen[x.when] = (seen[x.when] ?? -1) + 1)));
  M.refresh();
}

/** Picked habits that the route above can't show: all-day ones, and those on other days. */
function also(d, name) {
  const H = M.state.data.habits, all = H.filter((x) => x.count), other = H.filter((x) => !x.count && x.cadence.type === "days" && !x.cadence.days.includes(d.getDay()));
  return [...all.map((x) => `<b>${esc(x.title)}</b>: ${x.count.goal} ${esc(x.count.unit)}, all day`), ...other.map((x) => `<b>${esc(x.title)}</b>: ${dayText(x.cadence.days)}, not on ${name}`)].map((t) => `<p class="also">${t}</p>`).join("");
}

function plan(h) {
  const today = M.currentDay(), next = [1, 2, 3, 4, 5, 6, 7].map((i) => M.addDays(today, i)), d = next.find((x) => M.blocksFor(x).length) || next[0];
  const first = M.blocksFor(d).sort((a, b) => a.from - b.from)[0], go = M.travelFor(d).find((t) => t.go), name = d.toLocaleDateString("en-US", { weekday: "long" });
  return `<p class="big-line">${first ? `On ${name}, ${esc(first.name)} starts at ${M.fmtTime(first.from)}. ${go ? `Leave at <b>${M.fmtTime(go.from)}</b>, wake at <b>${M.fmtTime(M.dayBounds(d).wake)}</b>.` : ""} Here's where your habits fit.` : `Here's ${name}. Add classes or work later and everything moves around them.`}</p>
  ${h.route(d, h.stopsOf(d))}
  ${also(d, name)}
  ${h.install ? `<div class="tip"><b>Keep Steady on your phone</b><p>In Safari, tap Share, then Add to Home Screen, and use that icon from now on. It can keep its own data, so add it before you start.</p></div>` : ""}
  <button class="btn main" data-setup="done">Start today</button><button class="link wide" data-setup="back">Change something</button>`;
}

const readDay = () => { const f = document.querySelector('[data-setup-form="day"]'); if (!f) return; const d = draft(); if (f.travel) d.travel = Math.max(0, Math.min(240, Number(f.travel.value) || 0)); d.wake = f.wake.value || d.wake; d.sleep = f.sleep.value || d.sleep; };

/** Returns "done" when setup is finished, or true when the screen must be drawn again. */
export function setupClick(el) {
  const d = draft(), i = Number(el.dataset.i);
  switch (el.dataset.setup) {
    case "drop-block": d.blocks.splice(i, 1); return true;
    case "drop-pick": d.picks.splice(i, 1); return true;
    case "idea": { const x = M.IDEAS.find((y) => y.title === el.dataset.t); d.picks.push({ when: "morning", min: 15, ...structuredClone(x), strict: false }); return true; }
    case "back": readDay(); d.step = Math.max(0, Math.min(d.step, steps().length - 1) - 1); return "top";
    case "next": {
      readDay();
      const name = steps()[d.step], f = document.querySelector('[data-setup-form="block"]');
      if (f && f.name.value.trim() && !setupSubmit(f)) return false; // a class typed but not added yet
      if (name === "habits" && !d.picks.length) { document.getElementById("s-own").focus(); return false; }
      d.step++;
      if (steps()[d.step] === "plan") applyDraft();
      return "top";
    }
    case "done": {
      const D = M.state.data;
      for (const h of D.habits) h.createdAt = Date.now();
      Object.assign(D.settings, { setup: true, askStrict: false });
      delete D.draft;
      return "done";
    }
  }
  return false;
}
export function setupChange(el) {
  const d = draft();
  if (el.dataset.strict) { d.picks.find((p) => p.title === el.dataset.strict).strict = el.checked; return true; }
  const p = d.picks[Number(el.dataset.i)];
  if (!p) return false;
  if (el.dataset.pick === "days") p.days = [...el.value].map(Number);
  else if (el.dataset.pick === "min") p.min = Math.max(1, Math.min(300, Number(el.value) || p.min));
  else p.when = el.value;
  return false; // nothing else on the screen depends on it
}
export function setupSubmit(f) {
  const d = draft(), fd = new FormData(f), err = (t) => { f.querySelector("[data-err]").textContent = t; return false; };
  switch (f.dataset.setupForm) {
    case "block": {
      const b = { id: M.uid(), name: fd.get("name").trim(), kind: fd.get("kind"), days: fd.getAll("days").map(Number), start: fd.get("start"), end: fd.get("end"), online: fd.get("online") === "on" };
      if (!b.name) return err("Give it a name");
      if (!b.days.length) return err("Pick at least one day");
      if (!(b.end > b.start)) return err("The end time must be after the start");
      const hit = d.blocks.find((x) => x.days.some((y) => b.days.includes(y)) && x.start < b.end && b.start < x.end);
      if (hit) return err(`That overlaps with ${hit.name}`);
      d.blocks.push(b);
      return true;
    }
    case "paste": {
      const { blocks, bad } = M.parseBlocks(fd.get("text"));
      if (bad.length) return err(`Can't read: ${bad[0]}`);
      if (!blocks.length) return err("Paste at least one class");
      d.blocks.push(...blocks);
      return true;
    }
    case "own": {
      const title = fd.get("title").trim();
      if (!title) return false;
      if (!d.picks.some((p) => p.title.toLowerCase() === title.toLowerCase())) d.picks.push({ title, area: "mind", when: "evening", min: 15 });
      return true;
    }
    case "day": return setupClick({ dataset: { setup: "next" } });
  }
  return false;
}
