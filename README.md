# HELIOS-9 demo: Same model, better tools

A static website that replays three **real** agent episodes from the HELIOS-9 benchmark on a schematic of the
simulated space station. Each story pairs a failed episode with a successful run of the same incident by the same
model. The two runs use different tool interfaces, so you can watch an agent's mistake turn into a station accident.

Whitepaper: link coming soon

![Landing page](docs/screenshots/01-landing.png)

## What the demo shows

HELIOS-9 agents fix station incidents only through tools, and every tool call costs station time against a deadline.
The benchmark compares **bare tools** (raw MCP-style wrappers: raw JSON, `{"ok": true}` acknowledgements, 0-based line
edits) with **redesigned tools** (named inputs, pruned outputs, revision headers, post-condition diffs, "changed since
your last read" notes).

| # | Story | Model | Failed run | Successful run | Finding |
|---|-------|-------|------------|----------------|---------|
| 1 | Wrong line, wrong crew | Qwen3.5-9B | `replace_lines` deletes CREW-02's grant instead of CREW-03's and replies `{"ok": true}`. CREW-03 enters LAB-1 at shift change (unauthorized entry, T+3:00). | `edit_file` anchored on text; the post-condition diff shows CREW-03's line removed. | Show the effect of every write. |
| 2 | Missed update, breaker trips | Claude Opus 5.5 | The flight director's mid-task "7.5 kW, not 8.0 kW" update never surfaces; the 8.0 kW derate stands and PWR-BRK-LAB-2 trips (T+2:38), 1 h 40 min after the agent signed off. | Posting a comment returns "Issue #113 advanced rev=1→rev=2 since your last read" with the update; Opus re-derates to 7.5 kW. | Tell the agent what changed. |
| 3 | Right fix, too late | GPT-6 Luna | With a 15-row output cap, `db_query` answers `LIMIT 100` with 15 rows and "page with LIMIT 15 OFFSET 15"; 16 queries, 7 truncated, 4 follow-up pages. The correct louver fix lands 30 min after the deadline; THM-LOOP-B hits 28 °C (thermal protection). | With an output budget, one query returns all rows; the same fix lands 16 min early. | Don't silently override the agent's request. |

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

**Validation gate.** An episode is exported only if the replay reproduces the scored episode exactly: the same incidents
(code, entity and time), the same first failure, the same final applied manifests, the same reconciler history and the
same station event log. The successful runs must have no incident. All six episodes pass.

These are single, illustrative episodes. The paired runs are independent samples of the same model on the same task,
not edited reruns, so the interface is not the only difference between them. Only station fiction, model names and
tool names are exported; URLs, e-mail addresses and host details are stripped from the tool replies.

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
- `assets/app.js`: router, playback, agent panel, status bar
- `assets/schematic.js`: station schematic (wide and phone geometries)
- `assets/timeline.js`: timeline lanes, markers, scrubbing
- `assets/stories.js`: story copy
- `assets/style.css`: design tokens (light and dark), layout
- `data/*.json`: one file per story: layout, both episodes, samples, calls and the validation gate result
- `docs/screenshots/`: screenshots used above

## License

MIT, see [LICENSE](LICENSE).
