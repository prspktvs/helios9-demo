// HELIOS-9 demo: router, landing page, story player (schematic + timeline + agent panel).
import { STORIES, byId, codeLabel } from "./stories.js";
import { buildSchematic, updateSchematic } from "./schematic.js";
import { buildTimeline, updateTimeline, fmtT } from "./timeline.js";
import { mountChart } from "./chart.js";

const $ = (id) => document.getElementById(id);
const SIM_PER_SEC = 600; // 1x = 10 station minutes per second
const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
const cache = {};
const P = { story: null, run: "fail", t: 0, playing: false, speed: 1, last: 0, data: null, ep: null, other: null, refs: null,
  tl: null, mode: null, lastCallIdx: -2, lastCallout: undefined, keyTimes: [], scrubbing: false };
window.__h9 = P; // exposed for automated tests

// ------------------------------------------------------------------ theme
const THEMES = ["auto", "light", "dark"];
function applyTheme(th) {
  if (th === "auto") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = th;
  $("themeLbl").textContent = th[0].toUpperCase() + th.slice(1);
  try { localStorage.setItem("h9-theme", th); } catch (e) { /* storage unavailable */ }
}
$("themeBtn").addEventListener("click", () => {
  const cur = document.documentElement.dataset.theme || "auto";
  applyTheme(THEMES[(THEMES.indexOf(cur) + 1) % 3]);
});
$("themeLbl").textContent = (document.documentElement.dataset.theme || "auto").replace(/^./, (c) => c.toUpperCase());

// ------------------------------------------------------------------ data
async function load(id) {
  if (!cache[id]) {
    const r = await fetch(`data/${id}.json`);
    if (!r.ok) throw new Error(`data/${id}.json: HTTP ${r.status}`);
    cache[id] = await r.json();
  }
  return cache[id];
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const utc = (start, t) => {
  const d = new Date(Date.parse(start) + t * 1000);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")} UTC`;
};
const mins = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min` : `${Math.round(s / 60)} min`);
const perCall = (c) => `${Math.floor(c / 60)} min ${String(Math.round(c % 60)).padStart(2, "0")} s`;

// ------------------------------------------------------------------ router
// #/story/<id>[/<fail|success>][?t=<station seconds>]
function route() {
  const m = location.hash.match(/^#\/story\/([\w-]+)(?:\/(fail|success))?(?:\?t=(\d+(?:\.\d+)?))?/);
  pause();
  renderNav(m ? m[1] : null);
  if (m && byId[m[1]]) openStory(m[1], m[2] || "fail", m[3] != null ? +m[3] : null);
  else showLanding();
}
window.addEventListener("hashchange", route);

// keep the paused time in the URL so a moment can be linked (replaceState: no history entry, no hashchange)
let urlTimer;
function syncUrl() {
  clearTimeout(urlTimer);
  urlTimer = setTimeout(() => {
    if (!P.story || $("story").hidden || !location.hash.startsWith(`#/story/${P.story.id}`)) return;
    const t = Math.round(P.t);
    const want = `#/story/${P.story.id}/${P.run}${t > 0 ? `?t=${t}` : ""}`;
    if (location.hash !== want) history.replaceState(null, "", want);
  }, 400);
}

function renderNav(active) {
  $("storynav").innerHTML = STORIES.map((s) =>
    `<a href="#/story/${s.id}" aria-label="Story ${s.n}: ${esc(s.way)}"${s.id === active ? ' aria-current="page"' : ""}><span class="n">${s.n}</span><span class="full"> · ${esc(s.wayShort)}</span></a>`).join("");
}

// ------------------------------------------------------------------ landing
const GLYPHS = {
  "wrong-line": `<svg viewBox="0 0 240 92" aria-hidden="true"><g fill="none" stroke="var(--stroke)" stroke-width="1.6">
    <rect x="70" y="18" width="100" height="58" rx="7" fill="var(--fill-mod)"/><rect x="64" y="40" width="10" height="16" rx="2" fill="var(--fail-bg)" stroke="var(--fail)" stroke-width="2"/></g>
    <circle cx="44" cy="48" r="10" fill="var(--ink-2)"/><text x="44" y="52" text-anchor="middle" font-size="9" font-weight="700" fill="var(--panel)">02</text>
    <circle cx="112" cy="48" r="10" fill="var(--fail)"/><text x="112" y="52" text-anchor="middle" font-size="9" font-weight="700" fill="var(--panel)">03</text>
    <text x="120" y="32" font-size="11" font-weight="700" fill="var(--ink)" letter-spacing=".04em">LAB-1</text></svg>`,
  "missed-update": `<svg viewBox="0 0 240 92" aria-hidden="true"><line x1="20" y1="20" x2="220" y2="20" stroke="var(--ink-2)" stroke-width="3.5"/>
    <line x1="120" y1="20" x2="120" y2="38" stroke="var(--stroke)" stroke-width="2"/><rect x="109" y="38" width="22" height="22" rx="3" fill="var(--fail-bg)" stroke="var(--fail)" stroke-width="2.2"/>
    <line x1="120" y1="55" x2="128" y2="44" stroke="var(--fail)" stroke-width="2.2" stroke-linecap="round"/>
    <line x1="120" y1="60" x2="120" y2="70" stroke="var(--stroke)" stroke-width="2"/><rect x="140" y="58" width="84" height="5" rx="2.5" fill="var(--line-2)"/><rect x="140" y="58" width="84" height="5" rx="2.5" fill="var(--fail)"/>
    <text x="140" y="50" font-size="11" font-weight="600" fill="var(--ink)">7.8 / 7.5 kW</text></svg>`,
  "too-late": `<svg viewBox="0 0 240 92" aria-hidden="true"><rect x="22" y="30" width="196" height="22" rx="11" fill="none" stroke="var(--fail)" stroke-width="3.5"/>
    <g stroke="var(--stroke)" stroke-width="2.4" stroke-linecap="round">${Array.from({ length: 10 }, (_, i) => `<line x1="${132 + i * 9}" y1="62" x2="${132 + i * 9}" y2="82"/>`).join("")}</g>
    <text x="30" y="80" font-size="16" font-weight="700" fill="var(--fail)">28.0 °C</text></svg>`,
};

function showLanding() {
  $("story").hidden = true;
  $("landing").hidden = false;
  document.title = "HELIOS-9: Same model, better tools";
  $("cards").innerHTML = STORIES.map((s) => `
    <a class="scard" href="#/story/${s.id}">
      <div class="glyph">${GLYPHS[s.id]}</div>
      <div class="num">Story ${s.n} · ${esc(s.title)}</div>
      <h3>${esc(s.way)}</h3>
      <p class="hook">${esc(s.wayText)}</p>
      <ul class="outcomes" data-outcomes="${s.id}"></ul>
      <div class="meta"><span class="chip">${esc(s.model)}</span><span class="small">${esc(s.modelNote)}</span></div>
      <span class="cta">Watch replay →</span>
    </a>`).join("");
  for (const s of STORIES) {
    load(s.id).then((d) => {
      const ul = document.querySelector(`[data-outcomes="${s.id}"]`);
      if (!ul) return;
      ul.innerHTML = ["fail", "success"].map((k) => {
        const ep = d[k];
        const ok = ep.verdict.station_pass;
        const what = ok ? "station safe" : codeLabel(ep.verdict.first_failure.code) + ` at ${fmtT(ep.verdict.first_failure.t)}`;
        return `<li><span class="${ok ? "tag-pass" : "tag-fail"}">${ok ? "✓" : "✕"}</span><b>${esc(s.runs[k].tab)}:</b> <span>${esc(what)}</span></li>`;
      }).join("");
    }).catch(showError);
  }
  if (!chartMounted) { mountChart($("chartWrap")); chartMounted = true; }
  $("main").focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
let chartMounted = false;

// in-page jumps on the landing page (a plain #id would go through the hash router)
document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-jump]");
  if (!a) return;
  e.preventDefault();
  const t = $(a.dataset.jump);
  t.scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
  t.focus({ preventScroll: true });
});

// "Copy BibTeX" on the landing page
$("citeCopy").addEventListener("click", async () => {
  const txt = $("citeBib").textContent;
  let ok = false;
  try { await navigator.clipboard.writeText(txt); ok = true; } catch { /* no clipboard access: select the text instead */ }
  if (!ok) { const r = document.createRange(); r.selectNodeContents($("citeBib")); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); }
  $("citeStatus").textContent = ok ? "BibTeX copied." : "Selected. Press Ctrl+C or Cmd+C to copy.";
});

// ------------------------------------------------------------------ story
async function openStory(id, run, tLink = null) {
  const s = byId[id];
  $("landing").hidden = true;
  $("story").hidden = false;
  document.title = `${s.title} · HELIOS-9`;
  let d;
  try {
    d = await load(id);
  } catch (e) {
    showError(e);
    return;
  }
  const fresh = P.story?.id !== id;
  P.story = s;
  P.data = d;
  $("sEyebrow").textContent = `Story ${s.n} of 3 · ${s.way} · ${s.model}`;
  $("sTitle").textContent = s.title;
  $("sTask").textContent = `Task: ${s.task}`;
  // the reading guide lives on Story 1, collapsed until asked for
  $("guideBtn").hidden = s.n !== 1;
  if (fresh || s.n !== 1) setGuide(false);
  for (const k of ["fail", "success"]) {
    const b = k === "fail" ? $("runFail") : $("runSuccess");
    const ok = d[k].verdict.station_pass;
    b.innerHTML = `<span class="r1">${esc(s.runs[k].tab)} <span class="vd ${ok ? "pass" : "fail"}">${ok ? "PASS" : "FAIL"}</span></span><span class="r2">${esc(s.runs[k].sub)}</span>`;
    b.onclick = () => setRun(k);
  }
  $("tFinding").textContent = s.finding;
  $("tText").textContent = s.takeaway;
  $("tFoot").textContent = s.footnote || "";
  $("tFoot").hidden = !s.footnote;
  P.mode = null;
  if (tLink != null) P.t = Math.max(0, Math.min(d.window_end, tLink));
  else if (fresh) P.t = startTime(d);
  setRun(run, true);
  if (fresh) window.scrollTo(0, 0);
}

function setGuide(open) {
  $("guide").hidden = !open;
  $("guideBtn").setAttribute("aria-expanded", String(open));
}
$("guideBtn").addEventListener("click", () => {
  const open = $("guide").hidden;
  setGuide(open);
  // keep the guide's heading on screen (it opens right under the toggle; scroll only if that is off screen)
  const top = $("guide").getBoundingClientRect().top;
  if (open && (top < 56 || top > innerHeight - 120)) $("guide").scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth", block: "start" });
});
$("guideClose").addEventListener("click", () => { setGuide(false); $("guideBtn").focus(); });

// open on the first frame that shows the story's fault (Story 3's strike lands at T+0:00:05)
function startTime(d) {
  const f = d.fail.events.find((e) => e.kind === "fault");
  return f && f.t > 0 && f.t < 120 ? f.t + 1 : 0;
}

function setRun(run, initial) {
  P.run = run;
  P.ep = P.data[run];
  P.other = P.data[run === "fail" ? "success" : "fail"];
  for (const b of $("runSeg").querySelectorAll("button")) {
    b.setAttribute("aria-checked", String(b.dataset.run === run));
    b.tabIndex = b.dataset.run === run ? 0 : -1;
  }
  const tq = Math.round(P.t) > 0 ? `?t=${Math.round(P.t)}` : "";
  const want = `#/story/${P.story.id}/${run}${tq}`;
  if (!initial && location.hash !== want) history.replaceState(null, "", want);
  const s = P.story, ep = P.ep, v = ep.verdict;
  let vt;
  if (v.station_pass) vt = `Passed: no accident, including 24 h of simulated time after the agent stopped.`;
  else {
    const ff = v.first_failure;
    vt = `Failed: ${codeLabel(ff.code)} at ${fmtT(ff.t)} · ${v.fix_pass ? "right fix, landed too late" : "the fix itself was wrong"}`;
  }
  $("sVerdict").textContent = vt;
  const nx = STORIES[(STORIES.indexOf(s) + 1) % 3];
  const otherRun = run === "fail" ? "success" : "fail";
  $("tNav").innerHTML = `<button type="button" class="btn" id="otherRun">Watch the ${run === "fail" ? "successful" : "failed"} run</button>` +
    `<a class="btn primary" href="#/story/${nx.id}">Next: ${esc(nx.title)} →</a><a class="btn" href="#/">All stories</a>`;
  $("otherRun").onclick = () => { setRun(otherRun); $("story").scrollIntoView({ behavior: reduceMotion.matches ? "auto" : "smooth" }); };
  $("aModel").textContent = s.model;
  $("aIface").textContent = s.runs[run].tab;
  // key moments for auto-pause
  P.keyTimes = ep.calls.filter((c) => c.decisive).map((c) => c.t);
  if (!v.station_pass && v.incidents.length) P.keyTimes.push(v.incidents[0].t);
  P.keyTimes.sort((a, b) => a - b);
  P.t = Math.min(P.t, P.data.window_end);
  buildCalls();
  layoutBuild(true);
  P.lastCallIdx = -2;
  P.lastCallout = undefined; // "never rendered": differs from every real key, including null (= no key call yet)
  render();
  fitStage();
}

const TWO_COL = 1240; // keep in sync with style.css (.stage two columns)
const TALL_BELOW = 900; // phones and tablets use the 2 x 3 schematic
const shortScreen = () => window.innerWidth >= TWO_COL && window.innerHeight < 820;
function layoutBuild(force) {
  const mode = window.innerWidth < TALL_BELOW ? "tall" : "wide";
  if (force || mode !== P.mode) {
    P.mode = mode;
    P.refs = buildSchematic($("schem"), P.data.layout, P.story, mode);
  }
  P.tl = buildTimeline($("tl"), P.data, P.ep, P.story, P.other, {
    onSeek: (t) => seek(t),
    onScrubStart: () => pause(),
    compact: shortScreen(),
    friendly,
  });
  $("tl").setAttribute("aria-valuemax", P.data.window_end);
  const sigLg = { breaker: "", loop: "", acl: "" };
  $("tlLegend").innerHTML = [
    `<span><i class="lg lg-tick"></i>tool call</span>`,
    `<span><i class="lg lg-dec"></i>key call</span>`,
    P.ep.calls.some((c) => c.capped) ? `<span><i class="lg lg-cap"></i>reply cut to 15 rows</span>` : "",
    `<span><i class="lg lg-apply"></i>agent's commit applied to the station</span>`,
    P.ep.drift ? `<span><i class="lg lg-drift"></i>mid-task UPDATE posted</span>` : "",
    P.ep.events.some((e) => e.kind === "alarm") ? `<span><i class="lg lg-alarm"></i>alarm</span>` : "",
    P.ep.verdict.incidents.length ? `<span><i class="lg lg-inc"></i>accident</span>` : "",
    P.ep.verdict.station_pass && P.other.verdict.incidents.length ? `<span><i class="lg lg-ghost"></i>accident time in the failed run</span>` : "",
    `<span><i class="lg lg-dl"></i>deadline</span>`, sigLg[P.story.signal.kind],
  ].join("");
}
let rsz;
window.addEventListener("resize", () => {
  clearTimeout(rsz);
  rsz = setTimeout(() => { if (!$("story").hidden && P.data) { layoutBuild(false); P.lastCallIdx = -2; render(); fitStage(); } }, 120);
});

// Short desktop screens: shrink the schematic just enough to keep the timeline on screen,
// but never below the scale at which its smallest label (13.5 units) renders at 9 px.
function fitStage() {
  const svg = $("schem");
  svg.style.maxHeight = "";
  if (window.innerWidth < TWO_COL || P.mode !== "wide") return;
  const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect();
  if (!vb || !vb.width) return;
  const k = r.width / vb.width, minK = 9.05 / 13.5;
  const card = document.querySelector(".tl-card").getBoundingClientRect();
  const over = card.bottom + window.scrollY - window.innerHeight + 6;
  if (over <= 0) return;
  const minH = vb.height * Math.min(k, minK);
  svg.style.maxHeight = `${Math.max(minH, r.height - over)}px`;
}

// ------------------------------------------------------------------ state at t
// State at time t from the 60 s samples (display only; the samples themselves are never changed).
// Continuous values are interpolated. Discrete changes (a breaker trip, thermal protection, radiator damage, an
// applied commit) happen at the recorded event time, so once an event between two samples has happened, the next
// sample's discrete state is shown instead of holding the previous one until the next sample.
function stateAt(ep, t) {
  const S = ep.samples, dt = P.data.sample_s;
  const i = Math.max(0, Math.min(S.length - 1, Math.floor(t / dt)));
  const a = S[i], b = S[Math.min(S.length - 1, i + 1)];
  const f = b === a ? 0 : Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
  if (f === 0) return a;
  const snap = ep.events.some((e) => e.t > a.t && e.t <= t);
  const lerp = (x, y) => x + (y - x) * f;
  const out = { t, env: a.env.map((v, k) => (typeof v === "number" ? lerp(v, b.env[k]) : v)), crew: a.crew, alarms: snap ? b.alarms : a.alarms, bays: {}, loops: {} };
  for (const [bay, va] of Object.entries(a.bays)) {
    const vb = b.bays[bay];
    if (va[4] === vb[4]) {
      const d = snap ? vb : va;
      out.bays[bay] = [lerp(va[0], vb[0]), d[1], d[2], lerp(va[3], vb[3]), d[4], d[5], d[6]];
    } else out.bays[bay] = snap ? vb : va;
  }
  for (const [lid, la] of Object.entries(a.loops)) {
    const lb = b.loops[lid];
    const d = snap ? lb : la;
    out.loops[lid] = [lerp(la[0], lb[0]), d[1], d[2], d[3], d[4], d[5]];
  }
  // The thermal-protection accident records the loop temperature that triggered it (e.g. "THM-LOOP-B 28.0 °C").
  // The peak falls between two samples, so pass the interpolation through that recorded point.
  const inc = ep.verdict.incidents[0], tgt = P.story?.accident?.target;
  if (inc && tgt?.kind === "loop" && inc.t > a.t && inc.t < b.t) {
    const m = /([\d.]+)\s*°C/.exec(inc.text);
    if (m) {
      const v = +m[1], A = a.loops[tgt.loop][0], B = b.loops[tgt.loop][0];
      out.loops[tgt.loop][0] = t <= inc.t ? A + (v - A) * ((t - a.t) / (inc.t - a.t)) : v + (B - v) * ((t - inc.t) / (b.t - inc.t));
    }
  }
  return out;
}

// ------------------------------------------------------------------ agent panel
function hl(text, bad = false) {
  return esc(text).split("\n").map((ln) => {
    if (/^-(?!--)/.test(ln)) return `<span class="${bad ? "dl-del bad" : "dl-del"}">${ln}</span>`;
    if (/^\+(?!\+\+)/.test(ln)) return `<span class="dl-add">${ln}</span>`;
    if (/^Note: /.test(ln)) return `<span class="dl-note">${ln}</span>`;
    if (/^Showing \d+ of \d+/.test(ln)) return `<span class="dl-warn">${ln}</span>`;
    return ln.replace(/\{&quot;ok&quot;: true\}/g, '<span class="dl-ok">{&quot;ok&quot;: true}</span>');
  }).join("\n").replace(/<\/span>\n/g, "</span>");
}

function compress(text, head = 7, tail = 3) {
  const L = text.split("\n");
  if (L.length <= head + tail + 2) return text;
  return [...L.slice(0, head), `⋯ ${L.length - head - tail} more lines ⋯`, ...L.slice(-tail)].join("\n");
}
const isTable = (text) => /\n.*\|.*\|/.test(text);

function buildCalls() {
  const ep = P.ep, s = P.story;
  const ol = $("calls");
  const rows = [];
  for (const c of ep.calls) {
    if (ep.drift && c.i === ep.drift.after_call + 1) {
      rows.push(`<li class="call sys" data-t="${ep.drift.t}"><b>Issue #113 gets a new comment</b> (after call ${ep.drift.after_call}): “${esc(ep.drift.text)}”</li>`);
    }
    const flags = [];
    if (c.capped) flags.push(`<span class="flag cap">${c.capped[0]} of ${c.capped[1]} rows</span>`);
    if (c.commit) flags.push(`<span class="flag commit">commit ${esc(c.commit.sha)}</span>`);
    if (c.error) flags.push(`<span class="flag err">error</span>`);
    rows.push(`<li class="call${c.decisive ? " decisive" : ""}${c.decisive && P.run === "fail" ? " fail" : ""}" data-i="${c.i}" data-t="${c.t}">
      <button type="button" aria-expanded="false" tabindex="${c === ep.calls[0] ? 0 : -1}"><span class="i">${c.i}</span><span class="t">${fmtT(c.t)}</span><span class="l">${esc(c.label)} ${flags.join(" ")}</span>
      <span class="a">${esc(c.tool)}(${esc(c.args)})</span></button>
      <div class="obs"><pre class="${isTable(c.obs) ? "tbl" : ""}">${hl(c.obs)}</pre></div></li>`);
  }
  const ft = ep.final_text ? `: <q>${esc(ep.final_text.slice(0, 260))}${ep.final_text.length > 260 ? "…" : ""}</q>` : " without a final message.";
  rows.push(`<li class="call endrow" data-t="${ep.t_agent_end}"><b>${fmtT(ep.t_agent_end)} · agent stops</b> after ${ep.n_calls} calls${ft}</li>`);
  ol.innerHTML = rows.join("");
  ol.querySelectorAll(".call > button").forEach((b) => {
    b.addEventListener("focus", () => rove(b));
    b.addEventListener("click", () => {
      const li = b.parentElement;
      const open = !li.classList.contains("open");
      li.classList.toggle("open", open);
      b.setAttribute("aria-expanded", String(open));
      pause();
      seek(+li.dataset.t + 1);
    });
  });
  $("aStat").textContent = `${ep.n_calls} calls · each call costs ${perCall(ep.c_task)} of station time · deadline ${fmtT(ep.deadline)}`;
}

// call list keyboard: one tab stop, Up/Down/Home/End move between rows (roving tabindex)
function rove(btn) {
  for (const b of $("calls").querySelectorAll(".call > button")) b.tabIndex = b === btn ? 0 : -1;
}
$("calls").addEventListener("keydown", (e) => {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key) || !e.target.closest(".call > button")) return;
  const btns = [...$("calls").querySelectorAll(".call > button")];
  const k = btns.indexOf(e.target);
  const j = e.key === "Home" ? 0 : e.key === "End" ? btns.length - 1 : Math.max(0, Math.min(btns.length - 1, k + (e.key === "ArrowDown" ? 1 : -1)));
  e.preventDefault();
  e.stopPropagation();
  rove(btns[j]);
  btns[j].focus();
});

function updateAgent(t) {
  const ep = P.ep;
  let idx = -1;
  for (let k = 0; k < ep.calls.length; k++) if (ep.calls[k].t <= t) idx = k;
  const ol = $("calls");
  const moved = idx !== P.lastCallIdx;
  if (moved) {
    P.lastCallIdx = idx;
    ol.querySelectorAll(".call").forEach((li) => {
      const tt = +li.dataset.t;
      li.classList.toggle("future", tt > t);
      li.classList.toggle("now", li.dataset.i != null && +li.dataset.i === (ep.calls[idx]?.i ?? -1));
    });
    const nowBtn = ol.querySelector(".call.now > button");
    if (nowBtn && !ol.contains(document.activeElement)) rove(nowBtn);
    $("aStat").textContent = `Call ${Math.max(0, idx + 1)} of ${ep.n_calls} · each call costs ${perCall(ep.c_task)} of station time · deadline ${fmtT(ep.deadline)}`;
  } else {
    ol.querySelectorAll(".call.sys, .call.endrow").forEach((li) => li.classList.toggle("future", +li.dataset.t > t));
  }
  // key-moment callout: the latest decisive call at or before t; after the accident, the root-cause call if the story names one
  let dec = ep.calls.filter((c) => c.decisive && c.t <= t).pop();
  const rc = P.story.rootCause?.[P.run], inc = ep.verdict.incidents[0];
  const pinned = rc != null && inc && t >= inc.t;
  if (pinned) dec = ep.calls.find((c) => c.i === rc) || dec;
  const key = dec ? `${P.run}:${dec.i}${pinned ? ":rc" : ""}` : null;
  const co = $("callout");
  const coChanged = key !== P.lastCallout;
  if (coChanged) {
    P.lastCallout = key;
    co.dataset.key = key || "";
    if (!dec) {
      co.hidden = true;
      co.innerHTML = "";
    } else {
      const edit = ep.edits.find((e) => e.i === dec.i);
      const bare = !/^\[/.test(dec.obs) && edit;
      co.className = `callout${P.run === "fail" ? " fail" : ""}`;
      co.innerHTML = `<div class="ch"><b>${pinned ? "Root cause" : "Key moment"}</b><span>call ${dec.i} · ${fmtT(dec.t, true)} · ${esc(utc(ep.station_start, dec.t))}</span></div>
        <p class="cap">${esc(dec.decisive)}</p>
        <div class="lbl">Tool call</div><pre class="args">${esc(dec.tool)}(${esc(dec.args)})</pre>
        <div class="lbl">Reply the agent received</div><pre class="${isTable(dec.obs) ? "tbl" : ""}">${hl(compress(dec.obs))}</pre>
        ${bare ? `<div class="lbl">What the edit actually changed (never shown to the agent)</div><pre>${hl(edit.diff, true)}</pre>` : ""}`;
      co.hidden = false;
      co.scrollTop = 0;
      // wide tables scroll sideways: say so next to their label
      for (const pre of co.querySelectorAll("pre")) {
        if (pre.scrollWidth > pre.clientWidth + 1 && pre.previousElementSibling?.classList.contains("lbl")) {
          pre.classList.add("scrollx");
          pre.previousElementSibling.insertAdjacentHTML("beforeend", ` <span class="hint">· scroll sideways →</span>`);
        }
      }
    }
  }
  // scroll the current row into the list's view after the callout is laid out (the callout shrinks the list).
  // .calls is position: relative, so offsetTop is already relative to the list.
  if (moved || coChanged) {
    const now = ol.querySelector(".call.now");
    if (now) {
      const top = now.offsetTop - ol.clientHeight * 0.35;
      ol.scrollTo({ top: Math.max(0, top), behavior: reduceMotion.matches || !P.playing ? "auto" : "smooth" });
    } else ol.scrollTo({ top: 0 });
  }
}

// ------------------------------------------------------------------ status bar, env
// station event log lines in plain words (short module names, no internal codes)
function friendly(e) {
  let t = e.text;
  if (e.kind === "incident" && P.story) return P.story.accident.title;
  t = t.replace(/^reconciler applied: commit (\w+)/, "Station applied the agent's commit $1");
  t = t.replace(/^truth: (CREW-\d+) no longer entitled to BAY-([\w-]+) \(grant still in ACL\)/, "Hidden fault: $1 may no longer enter $2, but the access list still lets them in");
  t = t.replace(/^PWR-BRK-([\w-]+) true trip rating is ([\d.]+) kW/, "Hidden fault: the $1 breaker really trips at $2 kW");
  t = t.replace(/^agent stopped; .*/, "Agent stopped; the station keeps running on its final state");
  t = t.replace(/^cleared: THM-LOOP-(\w)_crit/, "Loop $1 alarm cleared");
  t = t.replace(/^crew posts issue: /, "Crew report: ");
  t = t.replace(/^micrometeoroid strike: (THM-RAD-\d+) rejection -(\d+) %/, "Micrometeoroid strike: radiator $1 loses $2 % of its cooling");
  t = t.replace(/^THM-LOOP-(\w) coolant ([\d.]+) °C ≥ [\d.]+ — crew leave its labs/, "Loop $1 coolant at $2 °C: crew leave its labs");
  t = t.replace(/^THM-LOOP-(\w) thermal protection: shed (.*)/, (_, l, xs) => `Thermal protection on loop ${l} shuts down ${xs.split(",").length} experiments`);
  t = t.replace(/^(CREW-\d+) denied at BAY-([\w-]+)/, "$1 turned away at the $2 door");
  t = t.replace(/\bBAY-/g, "");
  return t[0].toUpperCase() + t.slice(1);
}
function updateStatus(t, S) {
  const ep = P.ep, s = P.story, el = $("status");
  const inc = ep.verdict.incidents[0];
  const oinc = P.other.verdict.incidents[0];
  let state, pill, title, why;
  if (inc && t >= inc.t) {
    state = "fail"; pill = "Accident";
    title = `${esc(s.accident.title)} <span class="when">${fmtT(inc.t, true)} · ${esc(utc(ep.station_start, inc.t))}</span>`;
    why = `Why: ${esc(s.accident.why)}`;
  } else if (!inc && oinc && t >= oinc.t) {
    state = "pass"; pill = "No accident";
    title = `${esc(s.successNote)}`;
    why = `At ${fmtT(oinc.t)} the failed run had its accident: ${esc(s.accident.title)}.`;
  } else {
    const evs = ep.events.filter((e) => e.t <= t);
    // several events at the same time: lead with the fault
    const lastT = evs.length ? evs[evs.length - 1].t : null;
    const last = evs.filter((e) => e.t === lastT).find((e) => e.kind === "fault") || evs[evs.length - 1];
    const prev = evs.filter((e) => e !== last).pop();
    const recentApply = last && last.kind === "apply" && t - last.t < 900;
    state = S.alarms.length ? "warn" : recentApply ? "agent" : "ok";
    pill = S.alarms.length ? `${S.alarms.length} alarm${S.alarms.length > 1 ? "s" : ""}` : recentApply ? "Agent change" : "No alarms";
    title = last ? `${esc(friendly(last))} <span class="when">${fmtT(last.t)}</span>` : "Station nominal";
    why = prev ? `<span class="when">${fmtT(prev.t)}</span> ${esc(friendly(prev))}` : "";
  }
  const key = `${state}|${title}|${why}`;
  if (el.dataset.k === key) return;
  const wasFail = el.dataset.state === "fail";
  el.dataset.k = key;
  el.dataset.state = state;
  el.classList.toggle("fresh", state === "fail" && !wasFail);
  $("statusPill").textContent = pill;
  $("statusT").innerHTML = title;
  $("statusWhy").innerHTML = why;
  el.querySelector(".status-body").title = `${$("statusT").textContent}\n${$("statusWhy").textContent}`.trim();
}

function updateEnv(S) {
  const [co2, o2, p, soc, load, sun] = S.env;
  const L = P.data.layout.limits;
  const cells = [
    ["Cabin CO₂", co2.toFixed(2), "%", co2 >= L.co2_limit ? "fail" : co2 >= L.co2_warn ? "warn" : "ok"],
    ["Oxygen", o2.toFixed(1), "kPa", o2 < L.o2[0] || o2 > L.o2[1] ? "fail" : "ok"],
    ["Pressure", p.toFixed(1), "kPa", p < L.p_min ? "fail" : p < 99 ? "warn" : "ok"],
    ["Battery", soc.toFixed(0), "%", soc <= 20 ? "fail" : soc <= 30 ? "warn" : "ok"],
    ["Bus load", load.toFixed(1), "/ 48 kW", load > 48 ? "fail" : load > 45 ? "warn" : "ok"],
    ["Orbit", sun > 0 ? "sunlit" : "eclipse", "", "ok"],
  ];
  if (P.refs.env) P.refs.env.forEach((r, i) => {
    r.v.textContent = `${cells[i][1]}${cells[i][2] ? " " + cells[i][2] : ""}`;
    r.g.dataset.state = cells[i][3];
  });
  const env = $("env");
  if (!env.children.length) env.innerHTML = cells.map(() => `<div class="env"><div class="k"></div><div class="v"></div></div>`).join("");
  cells.forEach(([k, v, u, st], i) => {
    const c = env.children[i];
    c.dataset.state = st;
    c.children[0].textContent = k;
    c.children[1].innerHTML = `${v}${u ? `<small>${u}</small>` : ""}`;
  });
}

// ------------------------------------------------------------------ render loop
function ctxFor(t) {
  const ep = P.ep;
  const readerState = {}, unauthorized = {}, deniedOk = {};
  for (const a of ep.access) {
    if (a.t > t) break;
    deniedOk[a.crew] = !a.granted && !a.entitled;
  }
  for (const a of ep.access) {
    if (a.t > t) break;
    if (a.granted && !a.entitled) readerState[a.bay] = "fail";
    else if (!a.granted && !a.entitled && t - a.t < 900 && readerState[a.bay] !== "fail") readerState[a.bay] = "denied";
  }
  const S = stateAt(ep, t);
  for (const a of ep.access) {
    if (a.t > t) break;
    if (a.granted && !a.entitled) unauthorized[a.crew] = a.bay;
  }
  for (const [id, bay] of Object.entries(unauthorized)) if (!S.crew.some((c) => c[0] === id && c[1] === bay)) delete unauthorized[id];
  return { S, ctx: { layout: P.data.layout, story: P.story, run: P.run, ep, t, readerState, unauthorized, deniedOk } };
}

function render() {
  if (!P.ep) return;
  const t = P.t;
  const { S, ctx } = ctxFor(t);
  updateSchematic(P.refs, S, ctx);
  updateTimeline(P.tl, t, S);
  updateAgent(t);
  updateStatus(t, S);
  updateEnv(S);
  $("clockT").textContent = fmtT(t, true);
  $("clockUtc").textContent = `${utc(P.ep.station_start, t)} · station clock`;
  $("miniFill").style.width = `${(100 * t) / P.data.window_end}%`;
}

function frame(now) {
  if (!P.playing) return;
  const dt = Math.min(0.1, (now - P.last) / 1000);
  P.last = now;
  const t0 = P.t;
  let t1 = Math.min(P.data.window_end, t0 + dt * SIM_PER_SEC * P.speed);
  if ($("keyPause").checked) {
    const k = P.keyTimes.find((kt) => kt > t0 && kt <= t1);
    if (k != null) {
      P.t = k + 0.5;
      pause();
      render();
      syncUrl();
      return;
    }
  }
  P.t = t1;
  render();
  if (P.t >= P.data.window_end) { pause(); syncUrl(); return; }
  requestAnimationFrame(frame);
}
function play() {
  if (!P.ep) return;
  if (P.t >= P.data.window_end - 1) P.t = 0;
  P.playing = true;
  P.last = performance.now();
  $("playLbl").textContent = "Pause";
  $("playIcon").setAttribute("d", "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z");
  $("playBtn").setAttribute("aria-label", "Pause (space)");
  requestAnimationFrame(frame);
}
function pause() {
  P.playing = false;
  $("playLbl").textContent = P.ep && P.t >= P.data?.window_end - 1 ? "Replay" : "Play";
  $("playIcon").setAttribute("d", "M7 5l12 7-12 7z");
  $("playBtn").setAttribute("aria-label", "Play (space)");
}
function seek(t) {
  P.t = Math.max(0, Math.min(P.data.window_end, t));
  render();
  if (!P.playing) { pause(); syncUrl(); }
}
function marks() {
  const ep = P.ep;
  const m = new Set([0, P.data.window_end, ep.deadline, ep.t_agent_end]);
  ep.calls.forEach((c) => m.add(c.t));
  ep.applied.forEach((a) => m.add(a.t));
  ep.verdict.incidents.forEach((i) => i.t <= P.data.window_end && m.add(i.t));
  ep.events.filter((e) => e.kind === "alarm").forEach((e) => m.add(e.t));
  return [...m].sort((a, b) => a - b);
}
function step(dir) {
  const M = marks();
  const cur = P.t;
  const tgt = dir > 0 ? M.find((x) => x > cur + 0.6) : [...M].reverse().find((x) => x < cur - 0.6);
  if (tgt != null) seek(tgt + (tgt > 0 && tgt < P.data.window_end ? 0.5 : 0));
}

$("playBtn").addEventListener("click", () => (P.playing ? (pause(), syncUrl()) : play()));
$("mini").addEventListener("click", (e) => {
  const r = $("mini").getBoundingClientRect();
  pause();
  seek(((e.clientX - r.left) / r.width) * P.data.window_end);
});
// run toggle: ARIA radio group (one tab stop, arrows switch the run)
$("runSeg").addEventListener("keydown", (e) => {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const next = P.run === "fail" ? "success" : "fail";
  setRun(next);
  $(next === "fail" ? "runFail" : "runSuccess").focus();
});
$("prevBtn").addEventListener("click", () => { pause(); step(-1); });
$("nextBtn").addEventListener("click", () => { pause(); step(1); });
$("speed").addEventListener("change", (e) => (P.speed = +e.target.value));
document.addEventListener("keydown", (e) => {
  if ($("story").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "select" || tag === "input" || tag === "textarea") return;
  // arrows, Home and End move the playhead only from the page itself, the timeline or the playback controls
  const tgt = e.target;
  const timeKeys = tgt === document || tgt === document.body || tgt === $("main") || tgt === $("tl") || !!tgt.closest?.(".controls");
  if (e.key === " " || e.code === "Space") {
    if (tag === "button" && e.target !== $("playBtn")) return; // let buttons activate normally
    e.preventDefault();
    P.playing ? (pause(), syncUrl()) : play();
  } else if (!timeKeys) {
    if (e.key === "r" || e.key === "R") setRun(P.run === "fail" ? "success" : "fail");
  } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    pause();
    if (e.shiftKey) seek(P.t + (e.key === "ArrowRight" ? 60 : -60));
    else step(e.key === "ArrowRight" ? 1 : -1);
  } else if (e.key === "Home") { e.preventDefault(); seek(0); }
  else if (e.key === "End") { e.preventDefault(); seek(P.data.window_end); }
  else if (e.key === "r" || e.key === "R") setRun(P.run === "fail" ? "success" : "fail");
});

function showError(e) {
  console.error(e);
  const m = $("main");
  const div = document.createElement("p");
  div.className = "noscript";
  div.textContent = `Could not load the replay data (${e.message}). Serve this folder over HTTP, e.g. "python3 -m http.server".`;
  m.prepend(div);
}

route();
