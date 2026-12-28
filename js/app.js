import * as M from "./model.js";
import { ANCHOR, AUTHOR, WORK, lineFor } from "./quotes.js";
import * as P from "./proof.js";

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const D = () => M.state.data;
const MOODS = ["😞", "🙁", "😐", "🙂", "😄"];

const ui = {
  view: "today",
  weekOffset: 0,
  planDate: M.dayKey(new Date()),
  proof: null, // { habitId, code, analysed, file }
};

/** The "current" day: after midnight but before waking still counts as yesterday. */
function currentDay() {
  const d = new Date();
  const { wake } = M.dayBounds(d);
  return M.nowMin(d) < wake - 120 ? M.addDays(d, -1) : d;
}

async function commit() {
  await M.save();
  render();
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("show"), 2200);
}

// ======================= VIEWS =======================

function viewToday() {
  const day = currentDay();
  const key = M.dayKey(day);
  const items = M.dueList(day);
  const done = items.filter(({ h }) => M.isDone(h, day)).length;
  const pct = items.length ? done / items.length : 0;
  const entry = M.entryFor(day);
  const line = lineFor(day);
  const { profile } = M.dayBounds(day);
  const msg = pct === 1 ? "Everything done. Rest well." : pct >= 0.66 ? "Strong day. Finish it." : pct >= 0.33 ? "Halfway there. Keep moving." : pct > 0 ? "Started. One more." : "Begin with the smallest one.";

  return `
  <header class="top">
    <div>
      <div class="eyebrow">${day.toLocaleDateString(undefined, { weekday: "long" })}</div>
      <h1>${day.toLocaleDateString(undefined, { month: "long", day: "numeric" })}</h1>
    </div>
    <button class="chip" data-action="goto" data-view="schedule">${esc(profile.name)}</button>
  </header>

  <section class="anchor">
    <div class="eyebrow light">Start of day</div>
    <p class="quote">“${esc(ANCHOR.text)}”</p>
    <p class="cite">${AUTHOR}, ${WORK}, ${ANCHOR.source}</p>
    ${entry.committedAt
      ? `<p class="committed">✓ Committed at ${new Date(entry.committedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</p>`
      : `<button class="btn white" data-action="commit-day">I'll live by it today</button>`}
    <hr>
    <div class="eyebrow light">Today's line</div>
    <p class="line">“${esc(line.text)}”</p>
    <p class="cite">${line.source}</p>
  </section>

  <section class="card progress">
    <div class="ring" style="--p:${pct}"><span>${Math.round(pct * 100)}%</span></div>
    <div><strong>${done} of ${items.length} done</strong><p class="muted">${msg}</p></div>
  </section>

  <section class="card list">
    ${items.length ? items.map(({ h, at }) => habitRow(h, at, day)).join("") : `<p class="muted pad">Nothing due today. Add habits in the Habits tab.</p>`}
  </section>

  <form class="card reflect" data-form="reflect" data-date="${key}">
    <h3>Evening review</h3>
    <div class="moods">
      ${MOODS.map((m, i) => `<label><input type="radio" name="mood" value="${i + 1}" ${entry.mood === i + 1 ? "checked" : ""}><span>${m}</span></label>`).join("")}
    </div>
    <textarea name="wentWell" rows="2" placeholder="What did I do well today?">${esc(entry.wentWell)}</textarea>
    <textarea name="doBetter" rows="2" placeholder="What will I do better tomorrow?">${esc(entry.doBetter)}</textarea>
    <button class="btn">Save review</button>
  </form>`;
}

function habitRow(h, at, day) {
  const st = M.statusOf(h, day, at);
  const area = M.AREAS[h.area] || M.AREAS.mind;
  const pace = M.paceText(h, day);
  const s = M.streak(h);
  const badge = { done: "Done", now: "Now", late: "Late", upcoming: "", missed: "Missed" }[st];
  return `
  <button class="row ${st}" data-action="${st === "done" ? "view-proof" : "open-proof"}" data-id="${h.id}">
    <span class="dot" style="--c:${area.color}">${st === "done" ? "✓" : ""}</span>
    <span class="grow">
      <span class="title">${esc(h.title)}</span>
      <span class="sub">${M.fmtTime(at)}${pace ? " · " + pace : ""}${h.followUpMin ? "" : ""}</span>
    </span>
    ${s > 1 ? `<span class="streak">🔥${s}</span>` : ""}
    ${badge ? `<span class="badge ${st}">${badge}</span>` : ""}
  </button>`;
}

function viewHabits() {
  const groups = Object.entries(M.AREAS)
    .map(([key, a]) => ({ key, a, list: D().habits.filter((h) => h.area === key) }))
    .filter((g) => g.list.length);
  const pname = (id) => (D().profiles.find((p) => p.id === id) || {}).name || "?";
  return `
  <header class="top"><h1>Habits</h1><button class="btn small" data-action="new-habit">+ New</button></header>
  ${groups.map(({ a, list }) => `
    <h4 class="group" style="color:${a.color}">${a.label}</h4>
    <section class="card list">
      ${list.map((h) => `
        <div class="row static ${h.active ? "" : "paused"}">
          <button class="grow plain" data-action="edit-habit" data-id="${h.id}">
            <span class="title">${esc(h.title)}</span>
            <span class="sub">${M.cadenceLabel(h.cadence)} · ${M.timeLabel(h.time)}${h.followUpMin ? ` · follow-up +${h.followUpMin}m` : ""}</span>
            <span class="sub">${M.PROOF_TYPES[h.proof.type]}${h.profiles.length ? " · only: " + h.profiles.map(pname).map(esc).join(", ") : ""}</span>
          </button>
          <label class="switch"><input type="checkbox" data-action="toggle-active" data-id="${h.id}" ${h.active ? "checked" : ""}><span></span></label>
        </div>`).join("")}
    </section>`).join("")}`;
}

function viewSchedule() {
  const d = M.fromKey(ui.planDate);
  const o = D().overrides[ui.planDate] || {};
  const { wake, sleep, profile } = M.dayBounds(d);
  const alarms = M.alarmsFor(d);
  const candidates = D().habits.filter((h) => h.active && (!h.profiles.length || h.profiles.includes(profile.id)));
  return `
  <header class="top"><h1>Schedule</h1></header>

  <h4 class="group">Profiles</h4>
  <section class="card">
    <p class="muted">Each profile has its own wake and sleep time. Habits set "after waking" or "before sleep" move with it.</p>
    ${D().profiles.map((p) => `
      <form class="profile" data-form="profile" data-id="${p.id}">
        <label class="radio"><input type="radio" name="active" data-action="activate-profile" data-id="${p.id}" ${p.id === D().settings.activeProfileId ? "checked" : ""}><span>Use</span></label>
        <input name="name" value="${esc(p.name)}" aria-label="Profile name">
        <div class="pair">
          <label>Wake<input type="time" name="wake" value="${p.wake}"></label>
          <label>Sleep<input type="time" name="sleep" value="${p.sleep}"></label>
        </div>
        <div class="pair">
          <button class="btn small">Save</button>
          ${D().profiles.length > 1 ? `<button type="button" class="btn small ghost danger" data-action="delete-profile" data-id="${p.id}">Delete</button>` : ""}
        </div>
      </form>`).join("")}
    <button class="btn small ghost" data-action="add-profile">+ Add profile</button>
  </section>

  <h4 class="group">Plan a day</h4>
  <form class="card" data-form="override">
    <label>Date<input type="date" name="date" value="${ui.planDate}" data-action="plan-date"></label>
    <label>Profile for this day
      <select name="profileId">
        <option value="">Default (${esc((D().profiles.find((p) => p.id === D().settings.activeProfileId) || {}).name)})</option>
        ${D().profiles.map((p) => `<option value="${p.id}" ${o.profileId === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}
      </select>
    </label>
    <div class="pair">
      <label>Wake (optional)<input type="time" name="wake" value="${o.wake || ""}"></label>
      <label>Sleep (optional)<input type="time" name="sleep" value="${o.sleep || ""}"></label>
    </div>
    <details ${o.skip && o.skip.length ? "open" : ""}><summary>Skip habits this day (${(o.skip || []).length})</summary>
      <div class="checks">${candidates.map((h) => `<label><input type="checkbox" name="skip" value="${h.id}" ${(o.skip || []).includes(h.id) ? "checked" : ""}> ${esc(h.title)}</label>`).join("")}</div>
    </details>
    <div class="pair">
      <button class="btn small">Save day</button>
      ${D().overrides[ui.planDate] ? `<button type="button" class="btn small ghost" data-action="clear-override">Reset day</button>` : ""}
    </div>
  </form>

  <h4 class="group">Alarms for ${d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</h4>
  <section class="card">
    <p class="muted">Wake ${M.fmtTime(wake)} · sleep ${M.fmtTime(sleep)} · ${esc(profile.name)}</p>
    <table class="alarms">${alarms.map((a) => `<tr class="${a.kind}"><td>${M.fmtTime(M.toMin(a.time))}</td><td>${esc(a.label)}</td></tr>`).join("") || `<tr><td class="muted">No alarms</td></tr>`}</table>
    <div class="pair">
      <button class="btn small" data-action="copy-alarms">Copy list</button>
      <button class="btn small ghost" data-action="download-alarms">Download JSON</button>
    </div>
    <p class="muted tiny">The "Sync Alarms" shortcut will read this list automatically once the server is set up.</p>
  </section>`;
}

function viewWeek() {
  const anchor = M.addDays(new Date(), ui.weekOffset * 7);
  const start = M.weekStart(anchor);
  const days = [...Array(7)].map((_, i) => M.addDays(start, i));
  const today = M.dayKey(new Date());
  const scores = Object.entries(M.AREAS).map(([k, a]) => ({ a, s: M.areaScore(k, anchor) })).filter((x) => x.s !== null);
  return `
  <header class="top"><h1>Week</h1></header>
  <section class="card switcher">
    <button class="btn small ghost" data-action="week" data-delta="-1">‹</button>
    <strong>${start.toLocaleDateString(undefined, { month: "short", day: "numeric" })} to ${days[6].toLocaleDateString(undefined, { month: "short", day: "numeric" })}</strong>
    <button class="btn small ghost" data-action="week" data-delta="1" ${ui.weekOffset >= 0 ? "disabled" : ""}>›</button>
  </section>

  <section class="card">
    <h3>Balance</h3>
    ${scores.map(({ a, s }) => `<div class="bar"><span>${a.label}</span><div><i style="width:${Math.round(s * 100)}%;background:${a.color}"></i></div><b>${Math.round(s * 100)}%</b></div>`).join("")}
  </section>

  <section class="card grid">
    <div class="g-head"><span></span>${days.map((d) => `<span>${M.DAY_NAMES[d.getDay()][0]}</span>`).join("")}<span>🔥</span></div>
    ${D().habits.filter((h) => h.active).map((h) => `
      <div class="g-row"><span class="g-title">${esc(h.title)}</span>
        ${days.map((d) => {
          const k = M.dayKey(d);
          const done = M.isDone(h, d);
          const due = h.cadence.type === "weekly" || M.isDue(h, d);
          const cls = done ? "done" : due && k < today ? "miss" : due ? "due" : "off";
          return `<i class="${cls}" style="--c:${(M.AREAS[h.area] || M.AREAS.mind).color}"></i>`;
        }).join("")}
        <b>${M.streak(h)}</b></div>`).join("")}
  </section>

  <section class="card">
    <h3>Mood & commitment</h3>
    <div class="moodweek">${days.map((d) => {
      const e = M.entryFor(d);
      return `<div><span>${e.mood ? MOODS[e.mood - 1] : "·"}</span><small>${e.committedAt ? "✓" : "○"}</small><small>${M.DAY_NAMES[d.getDay()]}</small></div>`;
    }).join("")}</div>
  </section>`;
}

function viewMore() {
  const photos = D().logs.filter((l) => l.proofId).length;
  return `
  <header class="top"><h1>More</h1></header>
  <section class="card">
    <h3>Backup</h3>
    <p class="muted">Everything is saved on this device. Export a backup before clearing Safari data or changing phones.</p>
    <div class="pair">
      <button class="btn small" data-action="export">Export backup</button>
      <label class="btn small ghost file">Import<input type="file" accept="application/json" data-action="import" hidden></label>
    </div>
  </section>
  <section class="card">
    <h3>Proof photos</h3>
    <p class="muted">${photos} photo${photos === 1 ? "" : "s"} stored. Old photos can be removed; the log and streaks stay.</p>
    <button class="btn small ghost" data-action="clean-photos">Delete photos older than 30 days</button>
  </section>
  <section class="card">
    <h3>Coming next</h3>
    <ul class="muted">
      <li>Sign in, so it works for anyone (Supabase Auth)</li>
      <li>Server checks: challenge code, duplicates, time window</li>
      <li>Personal photo model per habit (embeddings)</li>
      <li>Sync Alarms + one Proof shortcut for iPhone</li>
      <li>Read-only page for an accountability friend</li>
    </ul>
  </section>
  <section class="card">
    <button class="btn small ghost danger" data-action="reset">Reset everything to the starter routine</button>
  </section>`;
}

const VIEWS = { today: viewToday, habits: viewHabits, schedule: viewSchedule, week: viewWeek, more: viewMore };

function render() {
  $("#main").innerHTML = VIEWS[ui.view]();
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.view === ui.view));
}

// ======================= MODALS =======================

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

// ---------- proof ----------

function openProof(habitId) {
  const h = D().habits.find((x) => x.id === habitId);
  const day = currentDay();
  const at = M.habitMinutes(h, day);
  const needsPhoto = ["photo", "selfie", "screenshot"].includes(h.proof.type);
  ui.proof = { habitId, code: h.proof.challenge && needsPhoto ? P.newChallenge() : null, analysed: null };
  const capture = h.proof.type === "photo" ? 'capture="environment"' : h.proof.type === "selfie" ? 'capture="user"' : "";
  openModal(`
    <header class="sheet-top"><h2>${esc(h.title)}</h2><button class="x" data-action="close">✕</button></header>
    <p class="muted">Scheduled ${M.fmtTime(at)} · ${M.PROOF_TYPES[h.proof.type]}</p>
    ${ui.proof.code ? `<div class="code"><small>Write this code on paper and keep it in the photo</small><b>${ui.proof.code}</b></div>` : ""}
    <form data-form="proof">
      ${needsPhoto ? `
        <label class="drop">
          <input type="file" accept="image/*" ${capture} data-action="proof-file" hidden>
          <span id="proof-preview">📷 ${h.proof.type === "screenshot" ? "Choose screenshot" : "Take photo"}</span>
        </label>
        <ul id="proof-checks" class="checks-list"></ul>` : ""}
      ${h.proof.type === "link" ? `<input name="link" type="url" placeholder="https://..." required>` : ""}
      ${h.proof.prompt && h.proof.type !== "none" ? `<label>${esc(h.proof.prompt)}<textarea name="answer" rows="3" ${h.proof.type === "text" || h.proof.type === "link" ? "required minlength='2'" : ""}></textarea></label>` : ""}
      <button class="btn" id="proof-save" ${needsPhoto ? "disabled" : ""}>${h.proof.type === "none" ? "Mark done" : "Save proof"}</button>
    </form>`);
}

async function onProofFile(input) {
  const file = input.files && input.files[0];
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
  if (ui.proof.code) rows.push([null, `Code ${ui.proof.code} saved with this proof (checked on the server later)`]);
  $("#proof-checks").innerHTML = rows.map(([ok, t]) => `<li class="${ok === null ? "info" : ok ? "ok" : "bad"}">${t}</li>`).join("");
  const pass = c.brightness.ok && c.sharpness.ok && c.duplicate.ok;
  $("#proof-save").disabled = !pass;
  $("#proof-save").textContent = pass ? "Save proof" : "Retake needed";
}

async function saveProof(form) {
  const h = D().habits.find((x) => x.id === ui.proof.habitId);
  const day = currentDay();
  const fd = new FormData(form);
  const a = ui.proof.analysed;
  let proofId = null;
  if (a) proofId = await P.storePhoto(a.blob);
  const at = M.habitMinutes(h, day);
  const late = M.statusOf(h, day, at) === "late";
  const answer = [fd.get("link"), fd.get("answer")].filter(Boolean).join(" | ");
  D().logs.push({
    id: M.uid(),
    habitId: h.id,
    date: M.dayKey(day),
    at: Date.now(),
    answer,
    proofId,
    hash: a ? a.hash : null,
    code: ui.proof.code,
    checks: a ? a.checks : null,
    status: late ? "late" : "ok",
    verified: false, // the server will set this
  });
  closeModal();
  await commit();
  toast(late ? `${h.title} logged (late)` : `${h.title} logged`);
}

async function viewProof(habitId) {
  const h = D().habits.find((x) => x.id === habitId);
  const day = currentDay();
  const log = M.logsFor(habitId, M.dayKey(day)).slice(-1)[0];
  if (!log) return;
  let img = "";
  if (log.proofId) {
    const blob = await P.getPhoto(log.proofId);
    if (blob) img = `<img class="proof-img" src="${URL.createObjectURL(blob)}" alt="Proof photo">`;
  }
  openModal(`
    <header class="sheet-top"><h2>${esc(h.title)}</h2><button class="x" data-action="close">✕</button></header>
    <p class="muted">Logged ${new Date(log.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${log.status === "late" ? " · late" : ""}${log.code ? ` · code ${log.code}` : ""}</p>
    ${img}
    ${log.answer ? `<p class="answer">${esc(log.answer)}</p>` : ""}
    <button class="btn ghost danger" data-action="undo-log" data-id="${log.id}">Undo this check-in</button>`);
}

// ---------- habit editor ----------

function openEditor(habitId) {
  const h = habitId ? D().habits.find((x) => x.id === habitId) : null;
  const v = h || { title: "", label: "", note: "", area: "mind", cadence: { type: "daily" }, time: { mode: "wake", minutes: 60 }, profiles: [], graceMin: 30, followUpMin: 60, proof: { type: "photo", prompt: "", challenge: true, aiCheck: false }, active: true };
  const c = v.cadence;
  const t = v.time;
  const order = [1, 2, 3, 4, 5, 6, 0];
  openModal(`
    <header class="sheet-top"><h2>${h ? "Edit habit" : "New habit"}</h2><button class="x" data-action="close">✕</button></header>
    <form data-form="habit" data-id="${h ? h.id : ""}" class="editor">
      <label>Name<input name="title" value="${esc(v.title)}" required></label>
      <label>Alarm label<input name="label" value="${esc(v.label || "")}" placeholder="e.g. READ (used for the Clock alarm)"></label>
      <label>Note<input name="note" value="${esc(v.note)}" placeholder="Optional"></label>
      <label>Area<select name="area">${Object.entries(M.AREAS).map(([k, a]) => `<option value="${k}" ${v.area === k ? "selected" : ""}>${a.label}</option>`).join("")}</select></label>

      <fieldset><legend>How often</legend>
        <select name="cadenceType" data-action="cadence-type">
          <option value="daily" ${c.type === "daily" ? "selected" : ""}>Every day</option>
          <option value="days" ${c.type === "days" ? "selected" : ""}>Specific days</option>
          <option value="weekly" ${c.type === "weekly" ? "selected" : ""}>X times a week</option>
        </select>
        <div class="days" data-show="days" ${c.type === "days" ? "" : "hidden"}>
          ${order.map((d) => `<label><input type="checkbox" name="days" value="${d}" ${(c.days || []).includes(d) ? "checked" : ""}><span>${M.DAY_NAMES[d]}</span></label>`).join("")}
        </div>
        <label data-show="weekly" ${c.type === "weekly" ? "" : "hidden"}>Times per week<input type="number" name="times" min="1" max="7" value="${c.times || 3}"></label>
      </fieldset>

      <fieldset><legend>When</legend>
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
        <div class="checks"><small class="muted">Only in these profiles (none ticked = all)</small>
          ${D().profiles.map((p) => `<label><input type="checkbox" name="profiles" value="${p.id}" ${v.profiles.includes(p.id) ? "checked" : ""}> ${esc(p.name)}</label>`).join("")}
        </div>
      </fieldset>

      <fieldset><legend>Proof</legend>
        <select name="proofType">${Object.entries(M.PROOF_TYPES).map(([k, l]) => `<option value="${k}" ${v.proof.type === k ? "selected" : ""}>${l}</option>`).join("")}</select>
        <label>Question to answer<input name="prompt" value="${esc(v.proof.prompt)}" placeholder="Optional"></label>
        <label class="inline"><input type="checkbox" name="challenge" ${v.proof.challenge ? "checked" : ""}> Ask for a challenge code in photos</label>
        <label class="inline muted"><input type="checkbox" name="aiCheck" ${v.proof.aiCheck ? "checked" : ""}> AI check (works once the server is set up)</label>
      </fieldset>

      <label class="inline"><input type="checkbox" name="active" ${v.active ? "checked" : ""}> Active</label>
      <button class="btn">${h ? "Save" : "Add habit"}</button>
      ${h ? `<button type="button" class="btn ghost danger" data-action="delete-habit" data-id="${h.id}">Delete habit</button>` : ""}
    </form>`);
}

function readHabitForm(form) {
  const fd = new FormData(form);
  const type = fd.get("cadenceType");
  const cadence = type === "days" ? { type, days: fd.getAll("days").map(Number) } : type === "weekly" ? { type, times: Math.max(1, Math.min(7, Number(fd.get("times")) || 1)) } : { type: "daily" };
  const mode = fd.get("timeMode");
  return {
    title: fd.get("title").trim(),
    label: fd.get("label").trim().toUpperCase(),
    note: fd.get("note").trim(),
    area: fd.get("area"),
    cadence,
    time: mode === "fixed" ? { mode, at: fd.get("at") } : { mode, minutes: Number(fd.get("minutes")) || 0 },
    profiles: fd.getAll("profiles"),
    graceMin: Number(fd.get("graceMin")) || 0,
    followUpMin: Number(fd.get("followUpMin")) || 0,
    proof: { type: fd.get("proofType"), prompt: fd.get("prompt").trim(), challenge: fd.get("challenge") === "on", aiCheck: fd.get("aiCheck") === "on" },
    active: fd.get("active") === "on",
  };
}

// ======================= EVENTS =======================

document.addEventListener("click", async (e) => {
  const el = e.target.closest("[data-action]");
  if (!el || el.tagName === "INPUT" || el.tagName === "SELECT") return;
  const id = el.dataset.id;
  switch (el.dataset.action) {
    case "goto": ui.view = el.dataset.view; render(); window.scrollTo(0, 0); break;
    case "close": closeModal(); break;
    case "commit-day": {
      const day = currentDay();
      D().days[M.dayKey(day)] = { ...M.entryFor(day), committedAt: Date.now() };
      await commit();
      break;
    }
    case "open-proof": openProof(id); break;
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
      if (confirm("Delete this habit and its history?")) {
        D().habits = D().habits.filter((h) => h.id !== id);
        D().logs = D().logs.filter((l) => l.habitId !== id);
        closeModal();
        await commit();
      }
      break;
    case "add-profile":
      D().profiles.push({ id: M.uid(), name: "New profile", wake: "07:00", sleep: "23:00" });
      await commit();
      break;
    case "delete-profile":
      if (confirm("Delete this profile?")) {
        D().profiles = D().profiles.filter((p) => p.id !== id);
        if (D().settings.activeProfileId === id) D().settings.activeProfileId = D().profiles[0].id;
        D().habits.forEach((h) => (h.profiles = h.profiles.filter((p) => p !== id)));
        await commit();
      }
      break;
    case "clear-override": delete D().overrides[ui.planDate]; await commit(); break;
    case "copy-alarms": {
      const list = M.alarmsFor(M.fromKey(ui.planDate)).map((a) => `${M.fmtTime(M.toMin(a.time))}  ${a.label}`).join("\n");
      try { await navigator.clipboard.writeText(list); toast("Alarm list copied"); } catch (_) { toast("Copy not allowed here"); }
      break;
    }
    case "download-alarms":
      download(`alarms-${ui.planDate}.json`, { date: ui.planDate, alarms: M.alarmsFor(M.fromKey(ui.planDate)) });
      break;
    case "week": ui.weekOffset = Math.min(0, ui.weekOffset + Number(el.dataset.delta)); render(); break;
    case "export": download(`steady-backup-${M.dayKey(new Date())}.json`, D()); break;
    case "clean-photos": {
      const cutoff = Date.now() - 30 * 86400000;
      let n = 0;
      for (const l of D().logs) if (l.proofId && l.at < cutoff) { await P.deletePhoto(l.proofId); l.proofId = null; n++; }
      await commit();
      toast(`${n} old photo${n === 1 ? "" : "s"} deleted`);
      break;
    }
    case "reset":
      if (confirm("Reset everything? Your habits, logs and photos on this device will be replaced.")) {
        M.state.data = M.starterState();
        await commit();
        toast("Reset to starter routine");
      }
      break;
  }
});

document.addEventListener("change", async (e) => {
  const el = e.target;
  switch (el.dataset.action) {
    case "toggle-active": {
      const h = D().habits.find((x) => x.id === el.dataset.id);
      h.active = el.checked;
      await commit();
      break;
    }
    case "activate-profile": D().settings.activeProfileId = el.dataset.id; await commit(); toast("Profile switched"); break;
    case "plan-date": ui.planDate = el.value || M.dayKey(new Date()); render(); break;
    case "proof-file": onProofFile(el); break;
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
        M.state.data = data;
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
      toast(id ? "Habit saved" : "Habit added");
      break;
    }
    case "profile": {
      const p = D().profiles.find((x) => x.id === f.dataset.id);
      Object.assign(p, { name: fd.get("name").trim() || p.name, wake: fd.get("wake") || p.wake, sleep: fd.get("sleep") || p.sleep });
      await commit();
      toast("Profile saved");
      break;
    }
    case "override": {
      const key = fd.get("date") || ui.planDate;
      const o = { profileId: fd.get("profileId") || null, wake: fd.get("wake") || null, sleep: fd.get("sleep") || null, skip: fd.getAll("skip") };
      if (!o.profileId && !o.wake && !o.sleep && !o.skip.length) delete D().overrides[key];
      else D().overrides[key] = o;
      ui.planDate = key;
      await commit();
      toast("Day saved");
      break;
    }
  }
});

$("#modal").addEventListener("close", () => (ui.proof = null));

function download(name, obj) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// refresh statuses every minute while open
setInterval(() => { if (!$("#modal").open && ui.view === "today") render(); }, 60000);

// ======================= START =======================

await M.load();
render();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
