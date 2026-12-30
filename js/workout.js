// A live workout: get in view, prove it is live, then count every set out loud.
import { MOVES, SIGNALS, Counter, inView, pickSignals, armsDown, amount } from "./reps.js";
import { openCamera, tracker, toScreen } from "./camera.js";

const BONES = [[11, 13], [13, 15], [12, 14], [14, 16], [11, 12], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;

let voice = true;
function speak(text) {
  if (!voice || !window.speechSynthesis) return;
  speechSynthesis.cancel(); // never fall behind the reps
  const u = new SpeechSynthesisUtterance(String(text));
  u.lang = "en-US"; u.rate = 1.15;
  speechSynthesis.speak(u);
}

/** Runs the sets. Resolves with the finished sets [{ id, reps, set, of }], or null when the user leaves without saving. */
export async function runWorkout(sets, rest) {
  if (window.speechSynthesis) speak(" "); // phones only allow sound that starts from a tap
  let finish;
  const result = new Promise((r) => (finish = r));
  const cam = await openCamera("user", () => { if (window.speechSynthesis) speechSynthesis.cancel(); finish(null); });
  const done = [];
  let i = 0, phase = "load", since = 0, counter = null, signals = pickSignals(), left = 0, held = 0, last = 0, paused = false, spoken = "", lastSaid = 0;

  cam.ui.innerHTML = `<header><b id="w-title">Getting ready</b><button class="cam-x">Stop</button></header>
    <div class="cam-count" id="w-count" aria-live="off"></div>
    <div class="cam-low"><p class="cam-say" id="w-say" role="status"></p><p class="cam-tip" id="w-tip"></p>
    <div class="cam-row"><button class="cam-flip">Flip camera</button><button id="w-skip" hidden>Skip rest</button><button id="w-voice" aria-pressed="true">Voice on</button></div></div>
    <div class="cam-ask" id="w-ask" hidden></div>`;
  const q = (s) => cam.ui.querySelector(s);
  const put = (s, t) => { const e = q(s); if (e.textContent !== String(t)) e.textContent = t; };
  const say = (t, aloud = false) => { put("#w-say", t); if (aloud && t && (t !== spoken || performance.now() - lastSaid > 6000)) { spoken = t; lastSaid = performance.now(); speak(t); } };
  const now = () => sets[i], move = () => MOVES[now().id];
  const heading = () => put("#w-title", `${move().name}${now().of > 1 ? `, set ${now().set} of ${now().of}` : ""}`);

  function go(next, t) {
    phase = next; since = t; held = 0;
    cam.box.dataset.phase = next;
    q("#w-skip").hidden = next !== "rest";
    put("#w-tip", "");
    if (next === "frame") { heading(); put("#w-count", ""); put("#w-tip", move().place); }
    if (next === "ready") { counter = new Counter(now().id); say(`Get into position for ${move().name.toLowerCase()}`, true); }
    if (next === "count") { put("#w-count", 0); say("", false); speak("Go"); }
    if (next === "rest") { left = rest * 1000; put("#w-tip", `Next: ${move().name}, ${amount(now())}. ${sets[i - 1].id === now().id ? "" : move().place}`); say("Rest", true); }
  }
  function setDone(t) {
    done.push({ ...now(), reps: counter.count });
    i++;
    if (i >= sets.length) { phase = "done"; speak("Workout done"); finish(done); setTimeout(() => cam.close(), 900); put("#w-count", "Done"); say("Nice work"); return; }
    speak(rest ? "Set done. Rest" : "Set done");
    if (rest) go("rest", t); else go("frame", t);
  }

  function tick(f, t) {
    const gap = Math.min(250, t - (last || t));
    last = t;
    const lost = phase === "rest" || phase === "done" ? "" : inView(move(), f);
    draw(f, lost);
    if (paused || phase === "done") return;
    if (phase === "frame") {
      held = lost ? 0 : held + gap;
      say(lost || "Good, stay there", !!lost && t - since > 2500);
      if (held > 1000) go(signals.length ? "signal" : "ready", t);
    } else if (phase === "signal") {
      const [text, shown] = SIGNALS[signals[0]];
      if (lost) { say(lost); held = 0; return; }
      say(text, true);
      put("#w-tip", "A quick check that this is live.");
      held = shown(f) ? held + gap : 0;
      if (held > 500) { signals.shift(); held = 0; if (!signals.length) go("lower", t); }
    } else if (phase === "lower") {
      say("Great, lower your hands");
      if (f && f.l && armsDown(f)) go("ready", t);
    } else if (phase === "ready") {
      const s = 5 - Math.floor((t - since) / 1000);
      if (q("#w-count").textContent !== String(s) && s > 0) { put("#w-count", s); if (s <= 3) speak(s); }
      if (s <= 0) go("count", t);
    } else if (phase === "count") {
      const e = counter.push(f || { l: null }, t);
      put("#w-count", counter.count);
      put("#w-tip", `Goal: ${amount(now())}`);
      if (e === "rep") {
        q("#w-count").classList.remove("pop"); void q("#w-count").offsetWidth; q("#w-count").classList.add("pop");
        const n = counter.count, goal = now().reps;
        if (!move().hold) speak(n); else if (goal - n <= 5 || n % 10 === 0) speak(n);
        if (n >= goal) return setDone(t);
      } else if (e === "short") speak(counter.hint);
      if (counter.hint) say(counter.hint, e !== "short" && t - since > 1500); else say(move().hold ? "Hold it" : "Keep going");
    } else if (phase === "rest") {
      left -= gap;
      put("#w-count", Math.max(0, Math.ceil(left / 1000)));
      if (left <= 0) { speak("Next set"); go("frame", t); }
    }
  }

  function draw(f, lost) {
    const { g, at } = toScreen(cam);
    if (!f || !f.l) return;
    g.lineWidth = 6; g.lineCap = "round"; g.strokeStyle = lost ? "#ffffff" : "#5fe08e"; g.globalAlpha = 0.9;
    for (const [a, b] of BONES) {
      if (Math.min(f.l[a].visibility ?? 1, f.l[b].visibility ?? 1) < 0.5) continue;
      g.beginPath(); g.moveTo(...at(f.l[a])); g.lineTo(...at(f.l[b])); g.stroke();
    }
  }

  // stopping early keeps what was really done
  cam.onBack = () => {
    if (phase === "done") return;
    paused = true;
    const ask = q("#w-ask");
    ask.hidden = false;
    ask.innerHTML = `<h2>Stop here?</h2><p>${done.length ? `You finished ${plural(done.length, "set")} of ${sets.length}.` : "No set is finished yet."}</p><button data-a="on">Keep going</button>${done.length ? `<button data-a="save">Save what I did</button>` : ""}<button data-a="out">Leave without saving</button>`;
    ask.onclick = (e) => {
      const a = e.target.dataset.a;
      if (!a) return;
      ask.hidden = true; paused = false; last = 0;
      if (a === "save") finish(done);
      if (a !== "on") cam.close();
    };
    ask.querySelector("button").focus();
  };
  q(".cam-x").onclick = () => cam.onBack();
  q(".cam-flip").onclick = () => cam.flip().catch((e) => say(e.message));
  q("#w-skip").onclick = () => { left = 0; };
  q("#w-voice").onclick = (e) => { voice = !voice; e.target.textContent = voice ? "Voice on" : "Voice off"; e.target.setAttribute("aria-pressed", voice); if (!voice && window.speechSynthesis) speechSynthesis.cancel(); };
  q("#w-voice").textContent = voice ? "Voice on" : "Voice off";
  heading();
  say("Getting the counter ready");
  tracker("pose", (p) => { if (phase === "load") say(`Getting the counter ready, ${Math.round(p * 100)}%. Only the first time.`); }).then((see) => {
    if (!cam.open) return;
    go("frame", performance.now());
    cam.loop((video, t) => tick(see(video, t), t));
  }).catch((e) => { console.error(e); if (cam.open) say("The counter couldn't load. Check your internet, then tap Stop and try again."); });
  return result;
}
