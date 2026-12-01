# HELIOS-9 demo: Same model, better tools

**Does the way you give an AI agent its tools matter as much as which model you pick?**

We gave three models the same station emergencies, once with bare tools (the way most API wrappers ship) and once with
redesigned ones, and counted how often the station survived. This static site shows the result and replays three
**real** episodes on a schematic of the simulated space station, so you can watch a tool's design turn into an accident.

- Whitepaper: [*Same Model, Better Tools: Interface Design for LLM Agents Across Scale*](https://prspktvs.github.io/helios9-demo/helios9-whitepaper.pdf) (PDF)
- Benchmark code, traces and analysis: <https://github.com/prspktvs/helios9>
- Authors: Vlad Bondarenko, Eugene Ward

![Landing page](docs/screenshots/01-landing.png)

## The result

Share of benchmark tasks fixed before the deadline (the station survived):

| Model | Bare tools | Redesigned tools |
|---|---|---|
| Qwen3.5-9B, small local model | 17 % | 58 % |
| GPT-6 Luna, mid-tier hosted model | 41 % | 59 % (68 % with the output-budget fix shown in Story 3) |
| Claude Opus 5.5, frontier model | 90 % | 100 % |

20 tasks per model; 9B: 3 runs per task, Luna: 5, Opus: 2. Exploratory benchmark.

**The smaller the model, the more the tools decide.** With redesigned tools, the small local model fixed 58 %, more
than the mid-tier model managed with bare tools (41 %).

## How the test works

1. Something breaks on a simulated space station.
2. The agent can act only through tools, and every tool call costs station time.
3. It passes only if its fix is in place before the accident.

A space station is a world where a wrong or a late action has a visible consequence: a module goes dark, a lab
overheats, the wrong person walks through a door.

**Bare tools** are thin wrappers over raw APIs: raw JSON, `{"ok": true}` acknowledgements, edits by line number
counted from 0. **Redesigned tools** have named inputs, pruned outputs, revision headers, a diff of the result after
every write, and a "changed since your last read" note when something moved under the agent.

## Three ways a tool causes an accident

Each story pairs a failed episode with a successful run of the same task by the same model.

| # | Way | Story | Model | Failed run | Successful run |
|---|-----|-------|-------|------------|----------------|
| 1 | **The tool hid what the agent did** | Wrong line, wrong crew | Qwen3.5-9B | `replace_lines` deletes CREW-02's grant instead of CREW-03's and replies `{"ok": true}`. CREW-03 enters LAB-1 at shift change (unauthorized entry, T+3:00). | `edit_file` anchored on text; the diff in the reply shows CREW-03's line removed. |
| 2 | **The tool hid what changed** | Missed update, breaker trips | Claude Opus 5.5 | The flight director's mid-task "7.5 kW, not 8.0 kW" correction never surfaces; the 8.0 kW rating stands and the LAB-2 breaker trips (T+2:38), 1 h 40 min after the agent signed off. | Posting a comment returns "Issue #113 advanced rev=1→rev=2 since your last read" with the update; Opus lowers the rating to 7.5 kW. |
| 3 | **The tool wasted the agent's time** | Right fix, too late | GPT-6 Luna | With a 15-row output cap, `db_query` answers `LIMIT 100` with 15 rows and "page with LIMIT 15 OFFSET 15"; 16 queries, 7 cut short, 4 follow-up pages. The correct louver fix lands 30 min after the deadline; loop B hits 28 °C (thermal protection). | With an output budget, one query returns all rows; the same fix lands 16 min early. |

| | |
|---|---|
| ![Story 1, the off-by-one edit](docs/screenshots/02-wrong-line-fail-edit.png) | ![Story 1, the accident](docs/screenshots/03-wrong-line-fail-accident.png) |
| ![Story 2, breaker trip](docs/screenshots/04-missed-update-fail-trip.png) | ![Story 2, the "changed since your last read" note](docs/screenshots/05-missed-update-success-note.png) |
| ![Story 3, paging](docs/screenshots/06-too-late-fail-paging.png) | ![Story 3, budgeted output](docs/screenshots/07-too-late-success.png) |
| ![Phone, light](docs/screenshots/08-phone-wrong-line-accident.png) | ![Phone, dark](docs/screenshots/09-phone-too-late-dark.png) |

## How the replays were produced

The data in `data/*.json` was exported by `scripts/export_demo_replays.py` in the (private) benchmark repository:

1. The episode trace (every tool call, its arguments, the exact reply the agent saw, and the station time it ran at)
   is read from the benchmark's JSONL trace.
2. The station is rebuilt with the benchmark's own deterministic simulator: the scenario plant plus the task-start
   operator records stored in the episode footer.
3. The agent's working tree is rebuilt by replaying every successful file edit on the task-start repository. Each
   commit is applied 60 s after the call that made it, through the same parse, validate and apply path the live
   reconciler uses.
4. The station runs past the agent's stop and through the scored 24 h settle. State is sampled every simulated minute.

**Validation gate.** An episode is exported only if the replay reproduces the scored episode exactly: the same accidents
(code, entity and time), the same first failure, the same final applied manifests, the same reconciler history and the
same station event log. The successful runs must have no incident. All six episodes pass.

These are single, illustrative episodes. The paired runs are independent samples of the same model on the same task,
not edited reruns, so the interface is not the only difference between them. Only station fiction, model names and
tool names are exported; URLs, e-mail addresses and host details are stripped from the tool replies.

## Citation

> Vlad Bondarenko and Eugene Ward. *Same Model, Better Tools: Interface Design for LLM Agents Across Scale.* Technical report, Spektiv, November 2026. https://prspktvs.github.io/helios9-demo/helios9-whitepaper.pdf

```bibtex
@techreport{bondarenko2026helios9,
  title       = {Same Model, Better Tools: Interface Design for {LLM} Agents Across Scale},
  author      = {Bondarenko, Vlad and Ward, Eugene},
  institution = {Spektiv},
  year        = {2026},
  month       = nov,
  url         = {https://prspktvs.github.io/helios9-demo/helios9-whitepaper.pdf},
  note        = {Code and data: https://github.com/prspktvs/helios9}
}
```

## Run locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

No build step and no runtime dependencies: plain HTML, SVG and ES-module JavaScript. The one optional external
resource is the IBM Plex Sans web font; without it the page falls back to system fonts. Opening `index.html` directly
from disk does not work, because browsers block `fetch` of the data files over `file://`.

Keyboard: <kbd>Space</kbd> play/pause, <kbd>←</kbd>/<kbd>→</kbd> previous/next call or event,
<kbd>Shift</kbd>+<kbd>←</kbd>/<kbd>→</kbd> ±1 station minute, <kbd>Home</kbd>/<kbd>End</kbd>, <kbd>R</kbd> switch run.

## Files

- `index.html`: page shell (landing and story views)
- `assets/app.js`: router, landing page, playback, agent panel, status bar
- `assets/chart.js`: the landing page's result chart (hand-drawn SVG)
- `assets/schematic.js`: station schematic (wide and phone geometries)
- `assets/timeline.js`: timeline lanes, markers, scrubbing
- `assets/stories.js`: story copy
- `assets/style.css`: design tokens (light and dark), layout
- `data/*.json`: one file per story: layout, both episodes, samples, calls and the validation gate result
- `docs/screenshots/`: screenshots used above

## License

MIT, see [LICENSE](LICENSE).
