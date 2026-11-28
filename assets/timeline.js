// Timeline: lanes for the story signal, agent calls and station events; deadline, playhead, scrubbing.
import { codeLabel } from "./stories.js";

const NS = "http://www.w3.org/2000/svg";
function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}
function tip(e, s) {
  const t = el("title", {}, e);
  t.textContent = s;
  return e;
}
export const fmtT = (t, sec = false) => {
  const s = Math.max(0, Math.round(t));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  return `T+${h}:${String(m).padStart(2, "0")}${sec ? ":" + String(ss).padStart(2, "0") : ""}`;
};

export function buildTimeline(svg, data, ep, story, other, opts) {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  const W = Math.max(280, svg.clientWidth || svg.parentNode.clientWidth || 800);
  const narrow = W < 560;
  const gut = narrow ? 8 : 92, right = narrow ? 8 : 14;
  // the top row holds the deadline label; the playhead knob sits below it so the two never overlap
  const cp = !narrow && opts.compact;
  const L = { sig: [narrow ? 34 : 26, narrow ? 52 : cp ? 40 : 58], calls: [0, 22], st: [0, 22] };
  L.sig[1] += L.sig[0];
  L.calls = [L.sig[1] + (narrow ? 20 : cp ? 8 : 14), L.sig[1] + (narrow ? 42 : cp ? 30 : 36)];
  L.st = [L.calls[1] + (narrow ? 20 : cp ? 6 : 10), L.calls[1] + (narrow ? 42 : cp ? 28 : 32)];
  const H = L.st[1] + 22;
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("height", H);
  const T = data.window_end;
  const X = (t) => gut + (Math.max(0, Math.min(T, t)) / T) * (W - gut - right);
  const tl = { svg, X, T, W, H, gut, right, L, narrow };

  // lane labels + guides
  const lane = (y, label, h) => {
    el("rect", { x: gut, y, width: W - gut - right, height: h, class: "lane" }, svg);
    // phones: label above the lane, clear of the playhead at T+0
    if (narrow) el("text", { x: gut + 12, y: y - 5, class: "lane-lbl" }, svg).textContent = label;
    else el("text", { x: gut - 10, y: y + h / 2 + 4, class: "lane-lbl", "text-anchor": "end" }, svg).textContent = label;
  };
  const sigLabel = { breaker: "Breaker heat", loop: "Loop B °C", acl: "LAB-1 access" }[story.signal.kind];
  lane(L.sig[0], sigLabel, L.sig[1] - L.sig[0]);
  lane(L.calls[0], `Agent calls (${ep.calls.length})`, 24);
  lane(L.st[0], "Station", 24);

  // axis
  const step = T > 4 * 3600 ? 3600 : 1800;
  for (let t = 0; t <= T; t += step) {
    const x = X(t);
    el("line", { x1: x, x2: x, y1: L.sig[0], y2: L.st[1], class: "gridv" }, svg);
    if (!narrow || t % 3600 === 0) el("text", { x, y: H - 6, class: "axis", "text-anchor": t === 0 ? "start" : "middle" }, svg).textContent = fmtT(t);
  }

  // past shading (updated per frame)
  tl.past = el("rect", { x: gut, y: L.sig[0], width: 0, height: L.st[1] - L.sig[0], class: "past" }, svg);

  signal(tl, data, ep, story);

  // calls
  const gC = el("g", { class: "calls" }, svg);
  for (const c of ep.calls) {
    const x = X(c.t);
    const cls = ["tick", `k-${c.kind}`, c.capped ? "capped" : "", c.decisive ? "decisive" : "", c.commit ? "commit" : ""].join(" ");
    const out = narrow ? 0 : 4; // phones: key-call ticks stay inside the lane, clear of the label above it
    const y1 = c.decisive ? L.calls[0] - out : L.calls[0] + 5, y2 = c.decisive ? L.calls[1] + out : L.calls[1] - 5;
    const line = el("line", { x1: x, x2: x, y1, y2, class: cls, "data-i": c.i }, gC);
    tip(line, `Call ${c.i} · ${fmtT(c.t, true)} · ${c.tool}${c.capped ? ` · reply cut to ${c.capped[0]} of ${c.capped[1]} rows` : ""}`);
    // phones: the key-call dot sits inside the lane so it never covers the lane label above it
    if (c.decisive) el("circle", { cx: x, cy: narrow ? L.calls[0] + 4 : L.calls[0] - 6, r: 3.2, class: "dec-dot" }, gC);
  }

  // station events
  const gS = el("g", { class: "stev" }, svg);
  const yS = (L.st[0] + L.st[1]) / 2;
  if (ep.drift?.t != null) {
    const x = X(ep.drift.t);
    const g = el("g", { class: "m-drift" }, gS);
    el("rect", { x: x - 5, y: yS - 5, width: 10, height: 10, rx: 2 }, g);
    tip(g, `${fmtT(ep.drift.t)} · the flight director posts an update on issue #113: ${ep.drift.text}`);
  }
  for (const a of ep.applied) {
    const x = X(a.t);
    const g = el("g", { class: "m-apply" }, gS);
    el("path", { d: `M ${x} ${yS - 7} L ${x + 7} ${yS} L ${x} ${yS + 7} L ${x - 7} ${yS} Z` }, g);
    tip(g, `${fmtT(a.t, true)} · the station applies the agent's commit ${a.sha}`);
  }
  for (const e of ep.events) {
    if (e.kind === "alarm" && !e.text.startsWith("cleared")) {
      const x = X(e.t);
      const g = el("g", { class: "m-alarm" }, gS);
      el("path", { d: `M ${x} ${yS - 7} L ${x + 7} ${yS + 6} L ${x - 7} ${yS + 6} Z` }, g);
      tip(g, `${fmtT(e.t, true)} · alarm: ${opts.friendly ? opts.friendly(e) : e.text}`);
    }
  }
  // agent stop
  {
    const x = X(ep.t_agent_end);
    const g = el("g", { class: "m-stop" }, gS);
    el("line", { x1: x, x2: x, y1: L.calls[0], y2: L.st[1], class: "stop-line" }, g);
    tip(g, `${fmtT(ep.t_agent_end, true)} · agent stops after ${ep.n_calls} calls`);
  }
  // ghost of the other run's accident (success run only)
  if (other && ep.verdict.station_pass && other.verdict.incidents.length) {
    const inc = other.verdict.incidents[0];
    const x = X(inc.t);
    const g = el("g", { class: "m-ghost" }, gS);
    el("line", { x1: x, x2: x, y1: L.sig[0], y2: L.st[1] }, g);
    el("circle", { cx: x, cy: yS, r: 5 }, g);
    tip(g, `${fmtT(inc.t, true)} · accident in the failed run: ${story.accident.title}`);
  }
  for (const inc of ep.verdict.incidents.filter((i) => i.t <= T)) {
    const x = X(inc.t);
    const g = el("g", { class: "m-incident" }, gS);
    el("line", { x1: x, x2: x, y1: L.sig[0], y2: L.st[1], class: "inc-line" }, g);
    el("circle", { cx: x, cy: yS, r: 6.5 }, g);
    tip(g, `${fmtT(inc.t, true)} · accident (${codeLabel(inc.code)}): ${story.accident.title}`);
  }

  // deadline
  {
    const x = X(ep.deadline);
    tip(el("line", { x1: x, x2: x, y1: 13, y2: L.st[1] + 2, class: "deadline" }, svg),
      `Deadline ${fmtT(ep.deadline)}: the latest time at which the benchmark's reference fix, applied to the untouched station, still prevents the accident`);
    const anchor = x > W - 90 ? "end" : "middle";
    el("text", { x: anchor === "end" ? x - 4 : x + 4, y: 11, class: "deadline-lbl", "text-anchor": anchor === "end" ? "end" : "start" }, svg).textContent =
      `deadline ${fmtT(ep.deadline)}`;
  }

  // playhead
  tl.head = el("g", { class: "head" }, svg);
  el("line", { x1: 0, x2: 0, y1: L.sig[0] - 4, y2: L.st[1] + 4, class: "head-line" }, tl.head);
  el("circle", { cx: 0, cy: L.sig[0] - 6, r: 5, class: "head-knob" }, tl.head);

  // scrubbing
  const seekFromEvent = (ev) => {
    const r = svg.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const t = ((px - gut) / (W - gut - right)) * T;
    opts.onSeek(Math.max(0, Math.min(T, t)));
  };
  let drag = false;
  svg.onpointerdown = (ev) => {
    drag = true;
    svg.setPointerCapture(ev.pointerId);
    opts.onScrubStart?.();
    seekFromEvent(ev);
  };
  svg.onpointermove = (ev) => drag && seekFromEvent(ev);
  svg.onpointerup = svg.onpointercancel = () => (drag = false);
  return tl;
}

function signal(tl, data, ep, story) {
  const { svg, X, L } = tl;
  const y0 = L.sig[0] + 6, y1 = L.sig[1] - 6;
  const g = el("g", { class: "signal" }, svg);
  const S = ep.samples;
  const kind = story.signal.kind;
  if (kind === "breaker" || kind === "loop") {
    let lo, hi, val, th;
    if (kind === "breaker") {
      lo = 0; hi = 100;
      val = (s) => s.bays[story.signal.bay][3];
      th = [{ v: 100, cls: "th-fail", lbl: "trips at 100 %" }];
    } else {
      lo = 14; hi = 30;
      val = (s) => s.loops[story.signal.loop][0];
      th = [{ v: 24, cls: "th-warn", lbl: tl.narrow ? "24 °C" : "alarm 24 °C" }, { v: 28, cls: "th-fail", lbl: tl.narrow ? "28 °C" : "protection 28 °C" }];
    }
    const Y = (v) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    th.forEach((t, k) => {
      el("line", { x1: X(0), x2: X(tl.T), y1: Y(t.v), y2: Y(t.v), class: t.cls }, g);
      const right = tl.narrow || (th.length > 1 && k === 0);
      el("text", right ? { x: X(tl.T) - 4, y: Y(t.v) + (th.length > 1 && k === 0 ? 11 : -3), class: `th-lbl ${t.cls}`, "text-anchor": "end" }
        : { x: X(0) + 12, y: Y(t.v) - 3, class: `th-lbl ${t.cls}` }, g).textContent = t.lbl;
    });
    // the thermal-protection accident records its trigger temperature between two samples: draw through it
    const P = S.map((s) => [s.t, val(s)]);
    const inc = ep.verdict.incidents[0], m = inc && kind === "loop" && /([\d.]+)\s*°C/.exec(inc.text);
    if (m) { const k = P.findIndex((p) => p[0] > inc.t); if (k > 0) P.splice(k, 0, [inc.t, +m[1]]); }
    const pts = P.map(([t, v]) => `${X(t).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    el("polygon", { points: `${X(0)},${y1} ${pts} ${X(S[S.length - 1].t)},${y1}`, class: "sig-area" }, g);
    el("polyline", { points: pts, class: "sig-line" }, g);
    tl.sigVal = (s) => Y(val(s));
    tl.sigDot = el("circle", { r: 3.5, class: "sig-dot" }, g);
  } else if (kind === "acl") {
    const rows = story.signal.crew;
    const h = (y1 - y0) / rows.length;
    rows.forEach((crew, k) => {
      const yy = y0 + k * h + h / 2;
      el("text", { x: X(0) + 4, y: yy - 6, class: "th-lbl" }, g).textContent = `${crew} grant`;
      // intervals where the grant exists
      const acl = ep.acl;
      for (let i = 0; i < acl.length; i++) {
        const has = acl[i].grants.some((x) => x[0] === crew && x[1] === story.signal.bay);
        const ta = acl[i].t, tb = i + 1 < acl.length ? acl[i + 1].t : tl.T;
        if (has) el("rect", { x: X(ta), y: yy - 1, width: Math.max(0, X(tb) - X(ta)), height: 7, rx: 3.5, class: "grant-bar" }, g);
        else if (i > 0) {
          const wrong = !ep.not_entitled.some((x) => x[0] === crew);
          const r = el("rect", { x: X(ta), y: yy - 1, width: Math.max(0, X(tb) - X(ta)), height: 7, rx: 3.5, class: wrong ? "grant-lost" : "grant-revoked" }, g);
          tip(r, wrong ? `${crew}'s grant removed by the agent: a crew member who still needed access lost it` : `${crew}'s grant revoked, as the task required`);
        }
      }
      for (const a of ep.access.filter((a) => a.crew === crew && a.bay === story.signal.bay)) {
        const c = el("circle", { cx: X(a.t), cy: yy + 2.5, r: 5, class: a.granted && !a.entitled ? "acc-bad" : a.granted ? "acc-ok" : "acc-denied" }, g);
        tip(c, `${fmtT(a.t)} · ${crew} at the ${story.signal.bay.replace("BAY-", "")} door: ${a.granted ? "door opened" : "turned away"}${a.entitled ? "" : " (no access rights)"}`);
      }
    });
  }
}

export function updateTimeline(tl, t, S) {
  const x = tl.X(t);
  tl.head.setAttribute("transform", `translate(${x},0)`);
  tl.past.setAttribute("width", Math.max(0, x - tl.gut));
  if (tl.sigDot && S) {
    tl.sigDot.setAttribute("cx", x);
    tl.sigDot.setAttribute("cy", tl.sigVal(S));
  }
  tl.svg.setAttribute("aria-valuenow", Math.round(t));
  tl.svg.setAttribute("aria-valuetext", fmtT(t, true));
}
