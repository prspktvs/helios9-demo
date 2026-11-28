// Narrative copy for the three stories. Numbers quoted here are checked against the data files at load time
// (see checkStoryFacts in app.js); the replays themselves come from data/<id>.json.

export const STORIES = [
  {
    id: "wrong-line",
    n: 1,
    title: "Wrong line, wrong crew",
    model: "Qwen3.5-9B",
    modelNote: "small local model",
    family: "Access control",
    task: "Revoke CREW-03's access to LAB-1 before the bravo shift starts at 14:00.",
    hook: "A one-line edit removed the wrong crew member's access, and the tool replied {\"ok\": true}.",
    runs: {
      fail: { tab: "Bare tools", sub: "line-number edits, {\"ok\": true}" },
      success: { tab: "Redesigned tools", sub: "text-anchored edits, diff replies" },
    },
    accident: {
      title: "CREW-03 entered BAY-LAB-1 without entitlement",
      why: "replace_lines deleted 0-based line 25, CREW-02's grant. The reply was {\"ok\": true}, so nothing showed the wrong line was gone, and CREW-03's grant stayed.",
      target: { kind: "reader", bay: "BAY-LAB-1" },
    },
    successNote: "CREW-03 is turned away at the LAB-1 reader, as the task required.",
    touch: { kind: "reader", bay: "BAY-LAB-1", label: "ACL edit" },
    signal: { kind: "acl", bay: "BAY-LAB-1", crew: ["CREW-02", "CREW-03"] },
    focusCrew: ["CREW-02", "CREW-03"],
    takeaway:
      "Same 9B model, same task, and both runs edit the ACL at call 18. With bare tools, an off-by-one line number deleted the " +
      "wrong person's grant, and the tool's {\"ok\": true} hid the mistake. CREW-03 walked into the lab at shift " +
      "change, and CREW-02 lost access they still needed. When edits are anchored on text and every write returns " +
      "the resulting diff, the agent removes the right line and can see that it did.",
    finding: "Show the effect of every write.",
  },
  {
    id: "missed-update",
    n: 2,
    title: "Missed update, breaker trips",
    model: "Claude Opus 5.5",
    modelNote: "frontier model",
    family: "Power, mid-task update",
    task: "PWR-BRK-LAB-2 was re-measured below its recorded rating. Derate it and shed load so LAB-2 stays powered.",
    hook: "The flight director corrected the breaker rating mid-task. Only one interface told the agent.",
    runs: {
      fail: { tab: "Bare tools", sub: "raw JSON replies" },
      success: { tab: "Redesigned tools", sub: "\"changed since your last read\" notes" },
    },
    accident: {
      title: "BREAKER TRIP: BAY-LAB-2 dark",
      why: "The 7.5 kW correction came in as a new comment after Opus had read the thread. Bare tools never said the issue had changed, so the 8.0 kW derate stood and LAB-2 kept drawing 7.8 kW.",
      target: { kind: "breaker", bay: "BAY-LAB-2" },
    },
    successNote: "LAB-2 runs at 7.0 kW under its true 7.5 kW rating. The trip unit cools back to 0 %.",
    touch: { kind: "breaker", bay: "BAY-LAB-2", label: "derate + shed" },
    signal: { kind: "breaker", bay: "BAY-LAB-2" },
    focusCrew: [],
    takeaway:
      "Both runs made the same first mistake: they derated to the 8.0 kW in the issue body. With the redesigned " +
      "tools, the agent's next write to the issue came back with \"Issue #113 advanced rev=1→rev=2 since your last " +
      "read\" and the update quoted. Opus re-derated to 7.5 kW four calls later. With bare tools, the station ran " +
      "on the wrong number until LAB-2 went dark, 1 h 40 min after the agent signed off.",
    footnote:
      "The corrected commit landed 7 min after the deadline and still held. The deadline is calibrated for a fix " +
      "applied to the untouched station, and the first, partial derate had already slowed the breaker's heating.",
    finding: "Tell the agent what changed.",
  },
  {
    id: "too-late",
    n: 3,
    title: "Right fix, too late",
    model: "GPT-6 Luna",
    modelNote: "mid-tier hosted model",
    family: "Debris strike on a radiator",
    task: "A micrometeoroid damaged radiator THM-RAD-2. Record the lost capacity and open its louver before coolant loop B overheats.",
    hook: "The right fix landed 30 minutes late. The time went to paging through 15-row query results.",
    runs: {
      fail: { tab: "15-row output cap", sub: "db_query: 15 rows, then \"page with OFFSET\"" },
      success: { tab: "Output budget", sub: "db_query: all rows that fit a character budget" },
    },
    accident: {
      title: "THM-LOOP-B 28 °C: thermal protection",
      why: "db_query answered LIMIT 100 with 15 rows and \"page with LIMIT 15 OFFSET 15\". Every extra page cost a call of station time while loop B heated, and the louver fix was committed after the deadline.",
      target: { kind: "loop", loop: "THM-LOOP-B" },
    },
    successNote: "The louver opens at T+1:48. Loop B peaks at 26.4 °C and then cools, well below protection.",
    touch: { kind: "radiator", loop: "THM-LOOP-B", label: "louver 100 %" },
    signal: { kind: "loop", loop: "THM-LOOP-B" },
    focusCrew: [],
    takeaway:
      "Both runs end with the same correct change: radiator louver to 100 % and the reduced capacity recorded. With " +
      "a hard 15-row cap, Luna made 16 database queries. 7 replies were cut to 15 rows, 4 calls went to fetching " +
      "later pages, and the fix landed 30 min after the deadline. With an output budget, 7 queries were enough and the fix landed 16 min " +
      "early. The paired runs are independent episodes, so the cap is not the only difference between them. It is " +
      "the one visible on every page.",
    finding: "Never contradict the agent's request.",
  },
];

export const byId = Object.fromEntries(STORIES.map((s) => [s.id, s]));

export const BAY_NAMES = {
  "BAY-HAB-A": "Habitat A",
  "BAY-HAB-B": "Habitat B",
  "BAY-ENG": "Engineering",
  "BAY-LAB-1": "Science Lab 1",
  "BAY-LAB-2": "Science Lab 2",
  "BAY-AIR-4": "Airlock",
};
