// The jeepney: finished things become passengers, and good days earn permanent parts.
// Everything is flat SVG drawn here. Light comes from the upper left.

const P = (d, f, x = "") => `<path d="${d}" fill="${f}" ${x}/>`;
const C = (x, y, r, f) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"/>`;
const R = (x, y, w, h, f, r = 0) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${f}"/>`;
const L = (d, s, w) => `<path d="${d}" fill="none" stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** body, shade, and the stripe that goes with it */
export const PAINTS = {
  red: ["Red", "#d42a2a", "#a61c22", "#ffd028"], blue: ["Blue", "#1f55c4", "#163f95", "#ffd028"], green: ["Green", "#1c8a4d", "#126337", "#ffd028"],
  yellow: ["Yellow", "#f6b912", "#cf9300", "#d42a2a"], pink: ["Pink", "#e2498a", "#b32e69", "#ffe36e"], black: ["Black", "#2b2f3a", "#191c24", "#ff6a3d"],
};

// ---------- passengers: one kind for each area of life ----------
const SKIN = ["#c98a5c", "#a96d45", "#dba377", "#8d5836"];
/** Head and shoulders, 26 wide and 30 tall, standing on y = 30. */
const FOLK = {
  mind: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#5a63d8") + C(13, 11, 8, s) + P("M5 11C4 3 9 1 13 1s9 2 8 10c-2-4-5-5-8-5s-6 1-8 5Z", "#2a1c18") + L("M7 12h12", "#1b2233", 1) + `<g fill="#fff" fill-opacity=".55" stroke="#1b2233" stroke-width="1.3"><circle cx="9.5" cy="12" r="2.7"/><circle cx="16.5" cy="12" r="2.7"/></g>`,
  body: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#f0652f") + C(13, 11, 8, s) + P("M5 9C5 2 9 1 13 1s8 1 8 8Z", "#1d1512") + P("M5 6.500h16v3.500H5Z", "#fff") + C(10, 13, 1, "#1d1512") + C(16, 13, 1, "#1d1512"),
  hygiene: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#fff") + C(13, 12, 8, s) + P("M4 10C2 2 10-1 15 1c6 1 7 6 6 9-5-2-11-2-17 0Z", "#6fcbe4") + P("M14 1c4-2 8 1 7 5-2-3-4-4-7-5Z", "#46a9c6") + C(10, 14, 1, "#1d1512") + C(16, 14, 1, "#1d1512"),
  home: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#7a5bc4") + C(13, 11, 8, s) + P("M4 10C4 2 9 0 13 0s9 2 9 10c-5-4-12-4-18 0Z", "#e4447f") + C(9, 5, 1, "#fff") + C(14, 3, 1, "#fff") + C(18, 6, 1, "#fff") + C(10, 13, 1, "#1d1512") + C(16, 13, 1, "#1d1512"),
  nutrition: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#2e9e5a") + C(13, 12, 8, s) + P("M-1 9C5 7 8 0 13 0s8 7 14 9c-6 3-22 3-28 0Z", "#ecc37c") + P("M6 6c4 1.5 10 1.5 14 0l1.5 2c-5 2-12 2-17 0Z", "#c08a44") + C(10, 14, 1, "#1d1512") + C(16, 14, 1, "#1d1512"),
  social: (s) => P("M4 13C0 22 2 28 4 30h18c3-4 3-10 0-17Z", "#26191a") + P("M4 30c0-9 4-11 9-11s9 2 9 11Z", "#ffb52e") + C(13, 11, 8, s) + P("M4 12C3 3 8 1 13 1s10 2 9 11c-2-5-4-6-9-6s-7 1-9 6Z", "#26191a") + C(20, 5, 3.2, "#fff") + C(20, 5, 1.3, "#ffb52e") + C(10, 12, 1, "#1d1512") + C(16, 12, 1, "#1d1512") + L("M10.5 15.500c1.5 1.5 3.5 1.5 5 0", "#1d1512", 1),
  rest: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#8ea4c4") + C(13, 12, 8, s) + P("M5 10C5 2 12-2 22 2c3 1 4 5 3 8-1-3-3-4-5-4 1 2 1 3 1 4-5-2-11-2-16 0Z", "#3b5fa8") + C(25, 10, 2, "#fff") + L("M8.5 13.500c1 1 2 1 3 0M14.5 13.500c1 1 2 1 3 0", "#1d1512", 1.1),
  work: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#2d3646") + C(13, 11, 8, s) + P("M5 9c0-6 4-8 8-8s8 2 8 8c-5-3-11-3-16 0Z", "#46301f") + L("M4.5 12C3 0 23 0 21.5 12", "#e8ebf2", 2) + R(2.5, 9, 4, 6, "#d42a2a", 2) + R(19.5, 9, 4, 6, "#d42a2a", 2) + C(10, 12, 1, "#1d1512") + C(16, 12, 1, "#1d1512"),
  study: (s) => P("M3 30c0-9 4-12 10-12s10 3 10 12Z", "#fff") + P("M10 19h6l-3 7Z", "#1747a6") + C(13, 12, 8, s) + P("M6 8v4c4-3 10-3 14 0V8Z", "#1b2233") + P("M13 0 26 5.5 13 11 0 5.500Z", "#1b2233") + L("M24 6v6", "#ffd028", 1.3) + C(24, 13, 1.4, "#ffd028") + C(10, 14, 1, "#1d1512") + C(16, 14, 1, "#1d1512"),
};
export const FOLK_NAMES = { mind: "The reader", body: "The athlete", hygiene: "Fresh from the shower", home: "The tidy one", nutrition: "The farmer", social: "The friend", rest: "The sleeper", work: "The coder", study: "The student" };
const folk = (area, i = 0) => (FOLK[area] || FOLK.mind)(SKIN[(i + area.length) % 4]);
export const rider = (area, i) => `<svg class="art rider" viewBox="-2 -2 30 32" aria-hidden="true">${folk(area, i)}</svg>`;

// ---------- parts: each one arrives after a number of good days and stays ----------
export const PARTS = [
  { days: 1, name: "Route signboard", line: "Now everyone can read your name." },
  { days: 3, name: "Painted stripes", line: "Hand painted along both sides." },
  { days: 7, name: "Chrome horse", line: "One full week of good days, up on the hood." },
  { days: 12, name: "Fiesta flags", line: "Strung along the whole roof." },
  { days: 18, name: "Seaside mural", line: "Your own view on the side panel." },
  { days: 25, name: "Roof lights", line: "For the early mornings and late nights." },
  { days: 33, name: "Brass horns", line: "They hear you before they see you." },
  { days: 42, name: "Parol star", line: "Six weeks of good days, shining on top." },
];

const wheel = (x) => `<g class="wheel">${C(x, 158, 25, "#1c2029")}${C(x, 158, 15, "#c9d1dc")}${C(x, 158, 10, "#8f9bad")}${[0, 60, 120].map((a) => `<path d="M${x} 148V168" stroke="#eef2f7" stroke-width="3" transform="rotate(${a} ${x} 158)"/>`).join("")}${C(x, 158, 4, "#eef2f7")}</g>`;
const star = (x, y, r, a, b) => [0, 1, 2, 3, 4].map((i) => { const t = (i * 2 * Math.PI) / 5, s = Math.PI / 5, at = (q, w) => `${(x + q * Math.sin(w)).toFixed(1)} ${(y - q * Math.cos(w)).toFixed(1)}`; return P(`M${x} ${y}L${at(r * 0.42, t - s)}L${at(r, t)}Z`, a) + P(`M${x} ${y}L${at(r, t)}L${at(r * 0.42, t + s)}Z`, b); }).join("");

/** The jeep. seats: total things today. on: [{ area, fresh }]. parts: how many are earned. */
export function jeep({ on = [], seats = 10, parts = 0, name = "STEADY", paint = "red" }) {
  const [, body, shade, stripe] = PAINTS[paint] || PAINTS.red, has = (n) => parts >= n;
  const n = Math.max(seats, on.length, 1), gap = Math.min(27, 206 / n), x0 = 34;
  const spot = (i) => x0 + i * gap;
  const people = on.map((p, i) => `<g transform="translate(${spot(i).toFixed(1)} 63)"><g class="${p.fresh ? "hop" : ""}">${folk(p.area, i)}</g></g>`).join("");
  const empty = [...Array(Math.max(0, n - on.length))].map((_, i) => P(`M${(spot(i + on.length) + 4).toFixed(1)} 93v-9a7 7 0 0 1 14 0v9Z`, "#46506a")).join("");
  return `<svg class="art jeep" viewBox="0 0 400 190" aria-hidden="true">
  <ellipse cx="200" cy="182" rx="186" ry="7" fill="#0b1020" opacity=".22"/>
  ${has(8) ? L("M60 34V14", "#8a5a2b", 3) + `<g class="glow">${star(60, 2, 21, "#ff5a4f", "#ffd028")}${C(60, 2, 5, "#fff3c4")}</g>` : ""}
  ${L("M36 34V24H236V34M86 34V24M136 34V24M186 34V24", "#aeb9c9", 3)}
  ${has(6) ? [70, 110, 150, 190, 226].map((x) => R(x - 7, 15, 14, 10, "#dfe6ef", 3) + `<g class="lamp">${C(x, 20, 4, "#ffe58a")}</g>`).join("") : ""}
  ${R(28, 52, 230, 46, "#2a3247")}
  ${[80, 132, 184, 236].map((x) => R(x, 50, 5, 50, "#8f9bad")).join("")}
  ${empty}${people}
  ${P("M12 48c0-9 6-15 15-15h224c10 0 17 5 21 15v6H12Z", "#dfe6ef")}${P("M12 48h260v6H12Z", "#aeb9c9")}
  ${P("M20 96h242v52H28c-5 0-8-3-8-8Z", body)}${P("M20 132h242v16H28c-5 0-8-3-8-8Z", shade)}${P("M20 96h242v5H20Z", "#fff", 'fill-opacity=".35"')}
  ${has(5) ? `<g>${R(102, 103, 118, 34, "#8fd6ee", 4)}${C(192, 114, 7, "#fff1a8")}${P("M102 126c14-16 26-16 38-2 10-12 22-10 34 2h46v11H102Z", "#1c8a6b")}${P("M102 128h118v5a4 4 0 0 1-4 4H106a4 4 0 0 1-4-4Z", "#1f6fc4")}${P("M160 128c1-10 0-16-4-22M156 106c-8-3-12 0-14 5 5-2 9-3 14-5Zm0 0c8-4 13-1 15 4-5-2-9-3-15-4Z", "#0f5a45")}</g>` : ""}
  ${has(2) ? P("M20 106h72l14 16H20Z", stripe) + P("M20 112h62l5 5H20Z", "#fff") + P("M228 106h34v16h-48Z", stripe) : ""}
  ${P("M258 98 274 54h20l14 44v50h-50Z", body)}${P("M266 94 279 61h11l9 33Z", "#cfeaf4")}${P("M266 94l9-22 5 22Z", "#fff", 'fill-opacity=".6"')}${P("M258 132h50v16h-50Z", shade)}
  ${P("M306 98h58c10 0 16 6 17 15l3 35h-78Z", "#dfe6ef")}${P("M306 98h58c8 0 13 4 15 10h-73Z", "#fff")}${P("M306 132h77l1 16h-78Z", "#aeb9c9")}${L("M318 114h30M318 120h30M318 126h30", "#8f9bad", 2.5)}
  ${C(372, 121, 9, "#8f9bad")}<g class="lamp">${C(372, 121, 6.5, "#ffe58a")}</g>
  ${R(300, 146, 94, 9, "#dfe6ef", 4)}${R(6, 146, 40, 8, "#aeb9c9", 4)}${R(4, 100, 5, 50, "#aeb9c9", 2)}
  ${has(3) ? `<g transform="translate(326 56)">${L("M12 26 7 34l5 8M16 27l1 8 5 7M30 27l8 3-3 7M27 29l5 6-4 7", "#aeb9c9", 3.6)}${L("M8 21C1 18-2 24-3 32", "#aeb9c9", 4)}<ellipse cx="19" cy="23" rx="13" ry="7.5" fill="#eef2f7" transform="rotate(-14 19 23)"/>${P("M23 22 31 5l8 3-6 21Z", "#eef2f7")}${P("M30 6l1-6 4 4c4 0 7 2 9 5l5 5-3 4-10-3-5 2Z", "#eef2f7")}${P("M31 3C24 6 21 12 21 19l5-4 1-3 4-6Z", "#8f9bad")}${P("M8 26c6 5 16 4 23-1l-1 4c-7 4-17 3-22-3Z", "#aeb9c9")}${C(39, 8.5, 1.1, "#14203c")}</g>` : ""}
  ${has(7) ? P("M280 48h34l14-9v26l-14-9h-34Z", "#e8b63a") + P("M280 48h34l14-9v8l-14 5h-34Z", "#ffe28a") : ""}
  ${has(1) ? R(196, 6, 118, 27, "#14203c", 5) + R(199, 9, 112, 21, "#ffd028", 3) + `<text x="255" y="26.5" text-anchor="middle" font-family="Passion One, Impact, sans-serif" font-weight="700" font-size="19" fill="#b5161d" ${name.length > 10 ? 'textLength="102" lengthAdjust="spacingAndGlyphs"' : ""}>${esc(name)}</text>` : ""}
  ${has(4) ? L("M12 46q130 9 260 0", "#14203c", 1.2) + [...Array(17)].map((_, i) => { const x = 20 + i * 15.2, y = 46.5 + 4 * Math.sin((i / 16) * Math.PI); return P(`M${x} ${y.toFixed(1)}h10l-5 9Z`, ["#ffd028", "#e2498a", "#fff", "#29a6b8", "#ff6a3d"][i % 5]); }).join("") : ""}
  ${wheel(74)}${wheel(330)}</svg>`;
}

/** One part on its own, cropped from the jeep, for the collection. */
const CROPS = ["190 0 130 40", "14 90 98 60", "316 50 66 56", "8 40 120 40", "92 94 138 52", "56 4 110 40", "268 30 70 42", "28 -24 64 62"];
export const partArt = (i, look) => jeep({ ...look, seats: 6, on: [], parts: i + 1 }).replace('viewBox="0 0 400 190"', `viewBox="${CROPS[i]}"`).replace("art jeep", "art");
