// Station schematic: an SVG built once per (layout mode, story) and updated per frame from a state snapshot.
// Two geometries share one drawing code path: "wide" (single row of modules, desktop) and "tall" (2 x 3 grid, phone).

import { BAY_NAMES } from "./stories.js";

const NS = "http://www.w3.org/2000/svg";
const LOOP_ORDER = ["THM-LOOP-A", "THM-LOOP-B"];

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function txt(parent, x, y, s, cls, attrs = {}) {
  const t = el("text", { x, y, class: cls, ...attrs }, parent);
  t.textContent = s;
  return t;
}
const short = (bay) => bay.replace("BAY-", "");
const crewNo = (id) => id.replace("CREW-", "");

// ------------------------------------------------------------------ geometry
function geometry(mode, layout) {
  const bays = layout.bays;
  const G = { mode, mods: {}, loops: {} };
  if (mode === "wide") {
    G.vb = [0, 0, 1200, 512];
    const w = 172, gap = 16, x0 = 46, y = 168, h = 158;
    bays.forEach((b, i) => (G.mods[b] = { x: x0 + i * (w + gap), y, w, h }));
    G.bus = { x1: 30, x2: 1170, y: 66 };
    G.busLabel = { x: 30, y: 26 };
    G.brkY = 104;
    G.loopY = 372;
    G.fs = { name: 16, sub: 11, val: 13, small: 11, big: 22 };
    G.crewR = 12;
  } else {
    G.vb = [0, 0, 400, 690];
    const w = 170, h = 150, xL = 18, xR = 212, y0 = 104, dy = 166;
    const left = bays.filter((b) => layout.loops["THM-LOOP-A"].bays.includes(b));
    const right = bays.filter((b) => layout.loops["THM-LOOP-B"].bays.includes(b));
    left.forEach((b, i) => (G.mods[b] = { x: xL, y: y0 + i * dy, w, h }));
    right.forEach((b, i) => (G.mods[b] = { x: xR, y: y0 + i * dy, w, h }));
    G.bus = { x: 200, y1: 70, y2: y0 + 2 * dy + h - 20 };
    G.busLabel = { x: 18, y: 34 };
    G.fs = { name: 16, sub: 11, val: 13, small: 11, big: 20 };
    G.crewR = 11;
  }
  return G;
}

// ------------------------------------------------------------------ build
export function buildSchematic(svg, layout, story, mode) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const G = geometry(mode, layout);
  svg.setAttribute("viewBox", G.vb.join(" "));
  svg.dataset.mode = mode;
  const refs = { G, bays: {}, loops: {}, crew: {}, story };

  const defs = el("defs", {}, svg);
  const pat = el("pattern", { id: "hatch", width: 8, height: 8, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
  el("line", { x1: 0, y1: 0, x2: 0, y2: 8, class: "hatch-line" }, pat);
  const grid = el("pattern", { id: "grid", width: 20, height: 20, patternUnits: "userSpaceOnUse" }, defs);
  el("path", { d: "M 20 0 L 0 0 0 20", class: "grid-line" }, grid);
  el("rect", { x: 0, y: 0, width: G.vb[2], height: G.vb[3], fill: "url(#grid)", class: "grid-bg" }, svg);

  const gPower = el("g", { class: "power" }, svg);
  const gLoops = el("g", { class: "loops" }, svg);
  const gMods = el("g", { class: "mods" }, svg);
  const gCrew = el("g", { class: "crew" }, svg);
  refs.gOver = el("g", { class: "over" }, svg);

  // power bus + sources
  if (mode === "wide") {
    el("line", { x1: G.bus.x1, y1: G.bus.y, x2: G.bus.x2, y2: G.bus.y, class: "bus" }, gPower);
  } else {
    el("line", { x1: G.bus.x, y1: G.bus.y1, x2: G.bus.x, y2: G.bus.y2, class: "bus" }, gPower);
  }
  txt(gPower, G.busLabel.x, G.busLabel.y, "PWR-BUS-0", "lbl-id");
  refs.busVal = txt(gPower, G.busLabel.x, G.busLabel.y + 18, "", "lbl-val");
  if (mode === "wide") {
    // cabin and power readouts along the top edge (the HTML strip is used on phones)
    const names = ["CABIN CO₂", "ppO₂", "CABIN PRESSURE", "BATTERY", "BUS LOAD", "ORBIT"];
    refs.env = names.map((k, i) => {
      const x = 450 + i * 122;
      const g = el("g", { class: "envr" }, gPower);
      el("rect", { x: x - 8, y: G.busLabel.y - 15, width: 114, height: 42, rx: 6, class: "envr-bg" }, g);
      txt(g, x, G.busLabel.y, k, "lbl-id");
      return { g, v: txt(g, x, G.busLabel.y + 19, "", "lbl-val") };
    });
  }

  // modules
  layout.bays.forEach((bay, i) => {
    const m = G.mods[bay];
    const g = el("g", { class: "mod", "data-bay": bay }, gMods);
    const r = { g };
    // breaker + feeder
    const br = layout.breakers[bay];
    if (mode === "wide") {
      const fx = m.x + 26;
      el("line", { x1: fx, y1: G.bus.y, x2: fx, y2: m.y, class: "feeder" }, gPower);
      el("circle", { cx: fx, cy: G.bus.y, r: 3.5, class: "node" }, gPower);
      const by = G.brkY;
      r.brk = breakerSymbol(gPower, fx, by);
      txt(gPower, fx + 18, by - 10, br.id, "lbl-id");
      r.brkVal = txt(gPower, fx + 18, by + 7, "", "lbl-val");
      r.bar = thermalBar(gPower, fx + 18, by + 15, 110);
      r.brkRec = txt(gPower, fx + 18, by + 37, "", "lbl-note");
    } else {
      const left = m.x < 200;
      const fy = m.y + 28;
      const xa = left ? m.x + m.w : m.x;
      el("line", { x1: G.bus.x, y1: fy, x2: xa, y2: fy, class: "feeder" }, gPower);
      el("circle", { cx: G.bus.x, cy: fy, r: 3, class: "node" }, gPower);
      r.brk = breakerSymbol(gPower, left ? (G.bus.x + xa) / 2 : (G.bus.x + xa) / 2, fy, 0.8);
    }
    // body
    r.box = el("rect", { x: m.x, y: m.y, width: m.w, height: m.h, rx: 10, class: "mod-box" }, g);
    r.dark = el("rect", { x: m.x, y: m.y, width: m.w, height: m.h, rx: 10, class: "mod-dark", fill: "url(#hatch)" }, g);
    txt(g, m.x + 12, m.y + 24, short(bay), "mod-name");
    txt(g, m.x + 12, m.y + 40, BAY_NAMES[bay] || "", "mod-sub");
    r.state = txt(g, m.x + m.w - 12, m.y + 24, "", "mod-state", { "text-anchor": "end" });
    r.exp = txt(g, m.x + m.w - 12, m.y + 40, "", "mod-sub", { "text-anchor": "end" });
    if (mode === "tall") {
      r.brkVal = txt(g, m.x + 12, m.y + m.h - 30, "", "lbl-val");
      r.brkRec = txt(g, m.x + m.w - 12, m.y + m.h - 30, "", "lbl-note", { "text-anchor": "end" });
      r.bar = thermalBar(g, m.x + 12, m.y + m.h - 20, m.w - 24);
    }
    // reader (guarded bays)
    if (layout.reader_bays.includes(bay)) {
      const rx = mode === "wide" ? m.x : (m.x < 200 ? m.x + m.w : m.x);
      const ry = mode === "wide" ? m.y + m.h / 2 + 30 : m.y + 62;
      r.reader = el("g", { class: "reader", transform: `translate(${rx},${ry})` }, g);
      el("rect", { x: -6, y: -9, width: 12, height: 18, rx: 2, class: "reader-body" }, r.reader);
      el("circle", { cx: 0, cy: -3, r: 2, class: "reader-led" }, r.reader);
      const t = el("title", {}, r.reader);
      t.textContent = `Badge reader for ${bay}`;
    }
    if (bay === "BAY-AIR-4") {
      const hx = mode === "wide" ? m.x + m.w : m.x + m.w;
      const hy = mode === "wide" ? m.y + m.h / 2 : m.y + m.h / 2;
      el("path", { d: `M ${hx} ${hy - 16} a 16 16 0 0 1 0 32`, class: "hatch-outer" }, g);
      if (mode === "wide") txt(g, hx - 4, hy + 34, "outer hatch", "lbl-note", { "text-anchor": "end" });
    }
    // hatches between neighbours (wide)
    if (mode === "wide" && i > 0) {
      el("rect", { x: m.x - 16, y: m.y + m.h / 2 - 12, width: 16, height: 24, class: "hatch" }, gMods);
    }
    // crew slots
    r.slots = crewSlots(m, mode, G.crewR);
    // touch tag (agent)
    r.touch = el("g", { class: "touch", opacity: 0 }, g);
    refs.bays[bay] = r;
  });
  if (mode === "tall") {
    // vertical hatch connectors in each column
    for (const col of [LOOP_ORDER[0], LOOP_ORDER[1]]) {
      const bs = layout.loops[col].bays;
      for (let i = 1; i < bs.length; i++) {
        const a = G.mods[bs[i - 1]], b = G.mods[bs[i]];
        el("rect", { x: a.x + a.w / 2 - 12, y: a.y + a.h, width: 24, height: b.y - a.y - a.h, class: "hatch" }, gMods);
      }
    }
  }

  // coolant loops
  LOOP_ORDER.forEach((lid, li) => {
    const lp = layout.loops[lid];
    const mods = lp.bays.map((b) => G.mods[b]);
    const g = el("g", { class: "loop", "data-loop": lid }, gLoops);
    const r = { g };
    if (mode === "wide") {
      const x1 = mods[0].x + 20, x2 = mods[mods.length - 1].x + mods[mods.length - 1].w - 20;
      const y1 = G.loopY, y2 = G.loopY + 26;
      r.pipe = el("rect", { x: x1, y: y1, width: x2 - x1, height: y2 - y1, rx: 13, class: "pipe" }, g);
      mods.forEach((m) => el("line", { x1: m.x + m.w / 2, y1: m.y + m.h, x2: m.x + m.w / 2, y2: y1, class: "pipe-stub" }, g));
      // pumps (circle with triangle)
      Object.entries(layout.pumps).filter(([, p]) => p.loop === lid).forEach(([pid, p], k) => {
        const m = G.mods[p.bay];
        pump(g, m.x + m.w / 2 + (k ? 26 : -26), y2, pid);
      });
      txt(g, x1, y1 - 10, lid, "lbl-id");
      const bx = x1 + 6, by = y2 + 40;
      r.temp = txt(g, bx, by + 6, "", "big-val");
      r.flow = txt(g, bx, by + 28, "", "lbl-note");
      r.rad = radiator(g, x2 - 168, y2 + 22, 160, lp.radiator);
    } else {
      // tall: pipe down the outer edge of the column, readout block below the grid
      const left = li === 0;
      const xe = left ? 8 : 392;
      const top = mods[0].y + 40, bot = mods[mods.length - 1].y + mods[mods.length - 1].h + 32;
      r.pipe = el("path", { d: `M ${xe} ${top} L ${xe} ${bot}`, class: "pipe pipe-line" }, g);
      mods.forEach((m) => el("line", { x1: xe, y1: m.y + 96, x2: left ? m.x : m.x + m.w, y2: m.y + 96, class: "pipe-stub" }, g));
      const bx = left ? 18 : 212, by = bot - 8;
      el("line", { x1: xe, y1: bot, x2: left ? bx + 20 : bx + 150, y2: bot, class: "pipe-stub" }, g);
      txt(g, bx, by + 30, lid, "lbl-id");
      r.temp = txt(g, bx, by + 54, "", "big-val");
      r.flow = txt(g, bx, by + 72, "", "lbl-note");
      r.rad = radiator(g, bx, by + 82, 170, lp.radiator, true);
    }
    r.touch = el("g", { class: "touch", opacity: 0 }, g);
    refs.loops[lid] = r;
  });

  // crew dots
  for (const id of Object.keys(layout.crew)) {
    const g = el("g", { class: "crew-dot", "data-crew": id }, gCrew);
    const c = el("circle", { r: G.crewR, class: "dot" }, g);
    txt(g, 0, 4, crewNo(id), "dot-lbl", { "text-anchor": "middle" });
    const t = el("title", {}, g);
    t.textContent = `${id} · ${layout.crew[id].name} · ${layout.crew[id].role}`;
    if ((story.focusCrew || []).includes(id)) g.classList.add("focus");
    refs.crew[id] = { g, c, t, pos: null };
  }
  return refs;
}

function breakerSymbol(parent, cx, cy, s = 1) {
  const g = el("g", { class: "brk", transform: `translate(${cx},${cy}) scale(${s})` }, parent);
  el("rect", { x: -11, y: -11, width: 22, height: 22, rx: 3, class: "brk-box" }, g);
  el("line", { x1: 0, y1: -11, x2: 0, y2: -5, class: "brk-wire" }, g);
  el("line", { x1: 0, y1: 5, x2: 0, y2: 11, class: "brk-wire" }, g);
  const blade = el("line", { x1: 0, y1: 5, x2: 0, y2: -5, class: "brk-blade" }, g);
  return { g, blade };
}
function thermalBar(parent, x, y, w) {
  const g = el("g", { class: "tbar" }, parent);
  el("rect", { x, y, width: w, height: 5, rx: 2.5, class: "tbar-bg" }, g);
  const fill = el("rect", { x, y, width: 0, height: 5, rx: 2.5, class: "tbar-fill" }, g);
  return { g, fill, x, w };
}
function pump(parent, cx, cy, id) {
  const g = el("g", { class: "pump", transform: `translate(${cx},${cy})` }, parent);
  el("circle", { r: 8, class: "pump-c" }, g);
  el("path", { d: "M -3 -4 L 4 0 L -3 4 Z", class: "pump-t" }, g);
  const t = el("title", {}, g);
  t.textContent = id;
}
function radiator(parent, x, y, w, id, compact) {
  const g = el("g", { class: "rad" }, parent);
  const h = compact ? 30 : 46;
  const fins = compact ? 10 : 12;
  el("rect", { x, y, width: w, height: h, rx: 4, class: "rad-box" }, g);
  const finEls = [];
  for (let i = 0; i < fins; i++) {
    const fx = x + 8 + (i * (w - 16)) / (fins - 1);
    finEls.push(el("line", { x1: fx, y1: y + 6, x2: fx, y2: y + h - 6, class: "rad-fin" }, g));
  }
  const lbl = txt(g, x + (compact ? 0 : w), y + h + 16, id, "lbl-note", compact ? {} : { "text-anchor": "end" });
  return { g, finEls, lbl, id };
}
function crewSlots(m, mode, R) {
  const slots = [];
  const cols = mode === "wide" ? 3 : 4, gapx = R * 2 + (mode === "wide" ? 14 : 9), gapy = R * 2 + 10;
  const x0 = m.x + (mode === "wide" ? 38 : 24);
  const y0 = m.y + (mode === "wide" ? 76 : 68);
  for (let i = 0; i < 6; i++) slots.push([x0 + (i % cols) * gapx, y0 + Math.floor(i / cols) * gapy]);
  return slots;
}

// ------------------------------------------------------------------ per-frame update
const fmt = (v, d = 1) => (v == null ? "–" : Number(v).toFixed(d));

export function updateSchematic(refs, S, ctx) {
  // S: interpolated state; ctx: {layout, story, run, ep, t, touchedAt, incidentNow, unauthorized}
  const { G } = refs;
  const env = S.env;
  refs.busVal.textContent = G.mode === "wide" ? "main power bus · 2 solar wings · 2 batteries" : `${fmt(env[4])} / 48 kW · ${env[5] > 0 ? "sunlit" : "eclipse"} · battery ${fmt(env[3], 0)} %`;
  for (const bay of ctx.layout.bays) {
    const r = refs.bays[bay];
    const [load, rating, declared, acc, state, isolated, nExp] = S.bays[bay];
    const dark = state !== "closed";
    let st = "ok";
    if (dark) st = "fail";
    else if (acc > 0.5 || load > rating * 0.95) st = "warn";
    r.g.dataset.state = st;
    r.brk.g.dataset.state = st;
    r.brk.blade.setAttribute("transform", dark ? "rotate(-40 0 5)" : "");
    r.dark.style.opacity = dark ? 1 : 0;
    r.state.textContent = state === "tripped" ? "DARK · TRIPPED" : state === "open" ? "DARK · OPEN" : state === "destroyed" ? "LOST" : "";
    r.exp.textContent = nExp ? `${nExp} exp. running` : "";
    const rec = declared != null && Math.abs(declared - rating) > 1e-6
      ? (refs.G.mode === "wide" ? `recorded ${fmt(declared)} kW` : `rec. ${fmt(declared)}`) : "";
    r.brkVal.textContent = `${fmt(load)} / ${fmt(rating)} kW`;
    r.brkRec.textContent = rec;
    r.bar.fill.setAttribute("width", Math.max(0, Math.min(1, acc / 100)) * r.bar.w);
    r.bar.g.dataset.state = acc >= 99.9 || dark ? "fail" : acc > 0.5 ? "warn" : "ok";
    r.bar.g.querySelector("title")?.remove();
    const tt = el("title", {}, r.bar.g);
    tt.textContent = `${layoutBrk(ctx.layout, bay)} trip-unit thermal state ${fmt(acc, 0)} % (trips at 100 %)`;
    if (r.reader) {
      r.reader.dataset.state = ctx.readerState?.[bay] || "ok";
    }
  }
  for (const lid of LOOP_ORDER) {
    const r = refs.loops[lid];
    const [T, q, cap, louver, radMax, prot] = S.loops[lid];
    let st = "ok";
    if (T >= 28 || prot) st = "fail";
    else if (T >= 24 || (q > cap + 1e-6 && T > 18)) st = "warn";
    r.g.dataset.state = st;
    r.temp.textContent = `${fmt(T)} °C`;
    r.flow.textContent = `heat ${fmt(q)} kW · rejects ${fmt(cap)} kW${q > cap + 1e-6 ? " ▲" : ""}`;
    r.rad.lbl.textContent = `${r.rad.id} · louver ${fmt(louver, 0)} % · max ${fmt(radMax)} kW`;
    const open = louver / 100;
    r.rad.finEls.forEach((f) => f.setAttribute("stroke-width", (1 + 3 * open).toFixed(2)));
  }
  // crew
  const occ = {};
  for (const [id, bay, act] of S.crew) {
    const r = refs.crew[id];
    if (!r) continue;
    const k = (occ[bay] = (occ[bay] || 0) + 1) - 1;
    const slot = refs.bays[bay].slots[Math.min(k, 5)];
    const pos = `translate(${slot[0]}px, ${slot[1]}px)`;
    if (r.pos !== pos) {
      r.g.style.transform = pos;
      r.pos = pos;
    }
    r.g.style.display = "";
    let cs = "ok";
    if (ctx.unauthorized?.[id] === bay) cs = "fail";
    else if (act === "shelter" || (act === "denied" && !ctx.deniedOk?.[id])) cs = "warn";
    r.g.dataset.state = cs;
    r.g.dataset.act = act;
    r.t.textContent = `${id} · ${ctx.layout.crew[id].name} · ${ctx.layout.crew[id].role} · ${bay} (${act})`;
  }
  const present = new Set(S.crew.map((c) => c[0]));
  for (const [id, r] of Object.entries(refs.crew)) if (!present.has(id)) r.g.style.display = "none";
  // agent touch point
  drawTouch(refs, ctx);
}

function layoutBrk(layout, bay) {
  return layout.breakers[bay].id;
}

function drawTouch(refs, ctx) {
  const tp = ctx.story.touch;
  const applied = ctx.ep.applied.filter((a) => a.t <= ctx.t);
  const target = tp.kind === "breaker" || tp.kind === "reader" ? refs.bays[tp.bay] : refs.loops[tp.loop];
  if (!target) return;
  const g = target.touch;
  const key = applied.map((a) => a.sha).join(",");
  if (g.dataset.key === key) return;
  g.dataset.key = key;
  while (g.firstChild) g.removeChild(g.firstChild);
  if (!applied.length) {
    g.setAttribute("opacity", 0);
    return;
  }
  const last = applied[applied.length - 1];
  const G = refs.G;
  let x, y;
  if (tp.kind === "breaker" || tp.kind === "reader") {
    const m = G.mods[tp.bay];
    x = G.mode === "wide" ? m.x + m.w / 2 : m.x + m.w / 2;
    y = G.mode === "wide" ? m.y + m.h : m.y;
    el("rect", { x: m.x - 4, y: m.y - 4, width: m.w + 8, height: m.h + 8, rx: 13, class: "touch-ring" }, g);
  } else {
    const box = target.rad.g.getBBox();
    el("rect", { x: box.x - 5, y: box.y - 5, width: box.width + 10, height: box.height + 10, rx: 8, class: "touch-ring" }, g);
    x = box.x + box.width / 2;
    y = box.y - 12;
  }
  const label = G.mode === "wide" ? `agent · ${tp.label} · ${last.sha}` : `agent · ${last.sha}`;
  const w = label.length * 6.4 + 16;
  el("rect", { x: x - w / 2, y: y - 11, width: w, height: 20, rx: 10, class: "touch-tag" }, g);
  txt(g, x, y + 3.5, label, "touch-txt", { "text-anchor": "middle" });
  g.setAttribute("opacity", 1);
  g.classList.remove("pulse");
  void g.getBBox();
  g.classList.add("pulse");
}
