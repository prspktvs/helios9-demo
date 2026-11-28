// Landing-page hero chart: share of benchmark incidents fixed before the deadline, bare vs redesigned tools.
// Hand-drawn SVG, redrawn at the container's pixel width so text stays at its real size on every screen.
// The numbers come from the benchmark's analysis reports; the hidden table in index.html repeats them.

export const RESULTS = [
  { model: "Qwen3.5-9B", note: "small local model", bare: 17, redesigned: 58 },
  { model: "GPT-6 Luna", note: "mid-tier hosted model", bare: 41, redesigned: 59, budget: 68 },
  { model: "Claude Opus 5.5", note: "frontier model", bare: 90, redesigned: 100 },
];

const NS = "http://www.w3.org/2000/svg";
const BAR = 13; // bar thickness
const GAP = 4; // gap between the two bars of a model
const NAME_H = 22; // model name line above the bars
const NOTE_H = 20; // Luna's output-budget marker line
const ROW_GAP = 16;
const AXIS_H = 22;
const RIGHT = 46; // room for "100 %" right of a full bar

let measureCtx;
function textWidth(str, size, weight = 400) {
  measureCtx ||= document.createElement("canvas").getContext("2d");
  const fam = getComputedStyle(document.body).fontFamily;
  measureCtx.font = `${weight} ${size}px ${fam}`;
  return measureCtx.measureText(str).width;
}

function el(tag, attrs, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text != null) e.textContent = text;
  return e;
}

export function drawChart(wrap) {
  const W = Math.round(wrap.clientWidth);
  if (!W) return;
  if (wrap.dataset.w === String(W)) return;
  wrap.dataset.w = String(W);
  const plotW = W - RIGHT;
  const x = (v) => (v / 100) * plotW;

  let h = 0;
  const rows = RESULTS.map((r) => {
    const y = h;
    h += NAME_H + BAR * 2 + GAP + (r.budget ? NOTE_H : 0) + ROW_GAP;
    return { r, y };
  });
  const axisY = h - ROW_GAP + 6;
  const H = axisY + AXIS_H;

  const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, class: "chart", "aria-hidden": "true", focusable: "false" });
  // recessive grid
  const grid = el("g", { class: "c-grid" });
  for (const v of [0, 25, 50, 75, 100]) {
    grid.append(el("line", { x1: x(v) + 0.5, x2: x(v) + 0.5, y1: 0, y2: axisY }));
    const lbl = el("text", { x: x(v), y: axisY + 15, class: "c-axis", "text-anchor": v === 0 ? "start" : "middle" }, v === 100 ? "100 %" : String(v));
    grid.append(lbl);
  }
  svg.append(grid);

  for (const { r, y } of rows) {
    const g = el("g", { class: "c-row" });
    const name = el("text", { x: 0, y: y + 15, class: "c-name" });
    name.append(el("tspan", { class: "c-model" }, r.model));
    name.append(el("tspan", { class: "c-note", dx: 6 }, r.note));
    g.append(name);
    const yb = y + NAME_H;
    const yr = yb + BAR + GAP;
    const bar = (v, yy, cls) => g.append(el("path", { d: roundEnd(0, yy, x(v), BAR, 4), class: cls }));
    bar(r.bare, yb, "c-bare");
    bar(r.redesigned, yr, "c-red");
    g.append(el("text", { x: x(r.bare) + 6, y: yb + BAR - 2, class: "c-val c-val-bare" }, `${r.bare} %`));
    g.append(el("text", { x: x(r.redesigned) + 6, y: yr + BAR - 2, class: "c-val c-val-red" }, `${r.redesigned} %`));
    if (r.budget) {
      // light marker: where Luna lands with the output-budget fix from Story 3
      const ym = yr + BAR + 11;
      const xm = x(r.budget);
      g.append(el("line", { x1: x(r.redesigned), x2: xm - 5, y1: ym, y2: ym, class: "c-budget-line" }));
      g.append(el("circle", { cx: xm, cy: ym, r: 4.5, class: "c-budget" }));
      const options = [`${r.budget} % with the output-budget fix (Story 3)`, `${r.budget} % with the output-budget fix`, `${r.budget} % with Story 3's fix`];
      let placed = false;
      // prefer the label right of the marker; fall back to left of the bar end only if no wording fits
      for (const t of options) {
        if (xm + 10 + textWidth(t, 12, 500) <= W) { g.append(el("text", { x: xm + 10, y: ym + 4, class: "c-budget-t" }, t)); placed = true; break; }
      }
      for (const t of placed ? [] : options) {
        if (x(r.redesigned) - 10 - textWidth(t, 12, 500) >= 0) {
          g.append(el("text", { x: x(r.redesigned) - 10, y: ym + 4, class: "c-budget-t", "text-anchor": "end" }, t)); placed = true; break;
        }
      }
      if (!placed) g.append(el("text", { x: xm + 10, y: ym + 4, class: "c-budget-t" }, `${r.budget} %`));
    }
    svg.append(g);
  }
  wrap.replaceChildren(svg);
}

// bar anchored at the baseline (square left end) with a rounded data end
function roundEnd(x0, y, w, h, rad) {
  const r = Math.min(rad, w, h / 2);
  return `M${x0},${y}H${x0 + w - r}a${r},${r} 0 0 1 ${r},${r}V${y + h - r}a${r},${r} 0 0 1 ${-r},${r}H${x0}Z`;
}

export function mountChart(wrap) {
  drawChart(wrap);
  if ("ResizeObserver" in window) new ResizeObserver(() => drawChart(wrap)).observe(wrap);
  // web font can arrive after first draw; re-measure label widths once it does
  document.fonts?.ready.then(() => { delete wrap.dataset.w; drawChart(wrap); });
}
