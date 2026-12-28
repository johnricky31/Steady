// Proof checks that run on the phone (instant feedback).
// The server will repeat the important ones later so they can't be faked.

import { db } from "./db.js";
import { state, uid } from "./model.js";

export function newChallenge() {
  return String(Math.floor(1000 + Math.random() * 9000)); // 4 digits, easy to write big
}

async function toBitmap(file) {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (_) { /* fall through */ }
  }
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  await img.decode();
  URL.revokeObjectURL(url);
  return img;
}

function grayscale(src, w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return g;
}

/** 64-bit difference hash as a 16-char hex string. Similar photos give similar hashes. */
function dHash(src) {
  const g = grayscale(src, 9, 8);
  let bits = "";
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) bits += g[y * 9 + x] > g[y * 9 + x + 1] ? "1" : "0";
  let hex = "";
  for (let i = 0; i < 64; i += 4) hex += parseInt(bits.slice(i, i + 4), 2).toString(16);
  return hex;
}

export function hamming(a, b) {
  let d = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x) { d += x & 1; x >>= 1; }
  }
  return d;
}

/** brightness 0..255 and sharpness (variance of the Laplacian; low = blurry). */
function quality(src) {
  const w = 160, h = Math.max(1, Math.round((160 * (src.height || 1)) / (src.width || 1)));
  const g = grayscale(src, w, h);
  let sum = 0;
  for (const v of g) sum += v;
  const brightness = sum / g.length;
  let n = 0, mean = 0, m2 = 0;
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w];
      n++;
      const delta = lap - mean;
      mean += delta / n;
      m2 += delta * (lap - mean);
    }
  const sharpness = n ? m2 / n : 0;
  return { brightness: Math.round(brightness), sharpness: Math.round(sharpness) };
}

async function compress(src, maxSide = 1024) {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const c = document.createElement("canvas");
  c.width = Math.round(src.width * scale);
  c.height = Math.round(src.height * scale);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, "image/jpeg", 0.8));
}

/** Analyse a photo and compare it with every earlier proof photo. */
export async function analysePhoto(file) {
  const bmp = await toBitmap(file);
  const hash = dHash(bmp);
  const q = quality(bmp);
  const blob = await compress(bmp);

  let best = null;
  for (const l of state.data.logs) {
    if (!l.hash) continue;
    const d = hamming(hash, l.hash);
    if (!best || d < best.distance) best = { distance: d, date: l.date };
  }
  const checks = {
    brightness: { ok: q.brightness >= 35, value: q.brightness },
    sharpness: { ok: q.sharpness >= 40, value: q.sharpness },
    duplicate: { ok: !best || best.distance > 6, distance: best ? best.distance : null, matchDate: best ? best.date : null },
  };
  return { hash, blob, checks };
}

export async function storePhoto(blob) {
  const id = uid();
  await db.put("proofs", id, blob);
  return id;
}

export const getPhoto = (id) => db.get("proofs", id);
export const deletePhoto = (id) => db.del("proofs", id);
