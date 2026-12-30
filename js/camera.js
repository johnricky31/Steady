// The live camera: a full screen view, the trackers, and taking a photo that can only be from right now.
// Nothing is recorded. Pictures are read frame by frame on the phone and thrown away.
import { showsFingers } from "./reps.js";

const TRACK = new URL("../track/", import.meta.url).href;
const SIZE = { "vision_wasm_internal.wasm": 14754812, "pose.task": 5776998, "hand.task": 4054762 };
const made = {};

export class CameraError extends Error {}
const why = (e) => ({
  NotAllowedError: "Steady can't use the camera. Allow it for Steady in your phone or browser settings, then try again.",
  NotFoundError: "No camera found on this device.",
  NotReadableError: "Another app is using the camera. Close it, then try again.",
}[e.name] || "The camera didn't start. Close Steady, open it again, and try once more.");

/** Opens the full screen camera. facing: "user" (front) or "environment" (back). */
export async function openCamera(facing, onClose) {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new CameraError("This browser can't use the camera here.");
  const box = document.createElement("dialog");
  box.id = "cam";
  box.innerHTML = `<video playsinline muted autoplay></video><canvas></canvas><div class="cam-ui"></div>`;
  const video = box.querySelector("video"), canvas = box.querySelector("canvas"), ui = box.querySelector(".cam-ui");
  let stream = null, lock = null, open = true, frame = 0;
  const cam = {
    box, video, canvas, ui, get mirrored() { return facing === "user"; }, get open() { return open; },
    async start() {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30 } } }); }
      catch (e) { cam.close(); throw new CameraError(why(e)); }
      if (!open) return stream.getTracks().forEach((t) => t.stop());
      video.srcObject = stream;
      box.classList.toggle("mirror", facing === "user");
      await video.play().catch(() => {});
    },
    flip() { facing = facing === "user" ? "environment" : "user"; return cam.start(); },
    /** Calls fn(video, time) for every new picture until the camera closes. */
    loop(fn) {
      let last = -1;
      const tick = () => {
        if (!open) return;
        if (video.readyState >= 2 && video.currentTime !== last && !document.hidden) { last = video.currentTime; fn(video, performance.now()); }
        frame = requestAnimationFrame(tick);
      };
      tick();
    },
    close() {
      if (!open) return;
      open = false;
      cancelAnimationFrame(frame);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (lock) lock.release().catch(() => {});
      document.removeEventListener("visibilitychange", wake);
      if (box.open) box.close();
      box.remove();
      if (onClose) onClose();
    },
  };
  // keep the screen on while the camera is open
  const wake = () => { if (!document.hidden && open && navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => (open ? (lock = l) : l.release())).catch(() => {}); };
  document.addEventListener("visibilitychange", wake);
  box.addEventListener("cancel", (e) => { e.preventDefault(); if (cam.onBack) cam.onBack(); else cam.close(); });
  document.body.append(box);
  box.showModal();
  wake();
  await cam.start();
  return cam;
}

/** Loads a file while reporting how much has arrived. The offline cache keeps it for next time. */
async function load(name, onBytes) {
  const res = await fetch(TRACK + name);
  if (!res.ok) throw new Error(name);
  const reader = res.body.getReader(), parts = [];
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); onBytes(value.length); }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

/** The body ("pose") or hand ("hand") tracker. The first time it downloads about 20 MB. */
export function tracker(kind, onProgress = () => {}) {
  made[kind] ||= (async () => {
    const files = ["vision_wasm_internal.wasm", `${kind}.task`], total = files.reduce((n, f) => n + SIZE[f], 0);
    let got = 0;
    const add = (n) => onProgress(Math.min(0.97, (got += n) / total));
    const [V, wasm, model] = await Promise.all([import(TRACK + "vision_bundle.mjs"), load(files[0], add), load(files[1], add)]);
    const wasmUrl = URL.createObjectURL(new Blob([wasm], { type: "application/wasm" }));
    const Type = kind === "pose" ? V.PoseLandmarker : V.HandLandmarker;
    const t = await Type.createFromOptions({ wasmLoaderPath: TRACK + "vision_wasm_internal.js", wasmBinaryPath: wasmUrl }, { baseOptions: { modelAssetBuffer: model, delegate: "CPU" }, runningMode: "VIDEO" });
    let last = 0;
    return (video, time) => {
      last = Math.max(last + 1, Math.round(time)); // time must always go up
      const r = t.detectForVideo(video, last);
      return { l: r.landmarks[0] || null, w: r.worldLandmarks[0] || null, ratio: video.videoWidth / video.videoHeight };
    };
  })().catch((e) => { delete made[kind]; throw e; });
  return made[kind];
}

/** Where a point of the picture is on the screen (the picture fills the screen, so its edges are cut). */
export function toScreen(cam) {
  const { video, canvas } = cam, W = canvas.clientWidth, H = canvas.clientHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
  const s = Math.max(W / video.videoWidth, H / video.videoHeight), dx = (W - video.videoWidth * s) / 2, dy = (H - video.videoHeight * s) / 2;
  const g = canvas.getContext("2d");
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  return { g, at: (p) => [p.x * video.videoWidth * s + dx, p.y * video.videoHeight * s + dy] };
}

/** Take a live photo. With fingers, it only fires while the right number of fingers is in the picture. Returns a Blob or null. */
export async function takePhoto({ facing, title, fingers }) {
  let done;
  const result = new Promise((r) => (done = r));
  const cam = await openCamera(facing, () => done(null));
  const n = fingers ? 1 + Math.floor(Math.random() * 4) : 0, hold = 900;
  cam.ui.innerHTML = `<header><b></b><button class="cam-x">Close</button></header>
    <div class="cam-low"><p class="cam-say" role="status">${n ? "Getting the hand check ready" : "Hold still and take the photo"}</p>
    ${n ? `<span class="cam-ring" hidden><i>${n}</i></span>` : ""}<div class="cam-row"><button class="cam-flip">Flip camera</button><button class="cam-shot" aria-label="Take photo" ${n ? "hidden" : ""}></button></div></div>`;
  const q = (s) => cam.ui.querySelector(s), say = (t) => { if (q(".cam-say").textContent !== t) q(".cam-say").textContent = t; };
  q("header b").textContent = title;
  const shoot = (checked) => {
    const c = document.createElement("canvas"), v = cam.video;
    c.width = v.videoWidth; c.height = v.videoHeight;
    c.getContext("2d").drawImage(v, 0, 0);
    c.toBlob((blob) => { done({ blob, fingers: checked ? n : null }); cam.close(); }, "image/jpeg", 0.9);
  };
  q(".cam-x").onclick = () => cam.close();
  q(".cam-flip").onclick = () => cam.flip().catch(() => {});
  q(".cam-shot").onclick = () => shoot(false);
  if (n) tracker("hand", (p) => say(`Getting the hand check ready, ${Math.round(p * 100)}%. Only the first time.`)).then((see) => {
    if (!cam.open) return;
    const ask = `Hold up ${n} ${n === 1 ? "finger" : "fingers"} in the photo`;
    say(ask);
    q(".cam-ring").hidden = false;
    let good = 0, last = 0, fired = false;
    cam.loop((video, t) => {
      if (fired) return;
      const r = see(video, t), gap = Math.min(200, t - (last || t));
      last = t;
      good = r.w && showsFingers(r.w, n) ? good + gap : Math.max(0, good - gap * 1.5);
      q(".cam-ring").style.setProperty("--p", Math.min(1, good / hold));
      say(good > 0 ? "Hold it there" : ask);
      if (good >= hold) { fired = true; shoot(true); }
    });
  }).catch(() => { if (cam.open) { say("The hand check couldn't load. You can still take the photo."); q(".cam-shot").hidden = false; } });
  return result;
}
