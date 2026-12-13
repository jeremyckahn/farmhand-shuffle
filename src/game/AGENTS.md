# Game engine

Applies to everything under `src/game/`. The repo-root `AGENTS.md` (style
guide) also applies.

## State machine documentation

The rules engine is an XState v5 state machine:
`services/Rules/state-machine/` (one file per state), wired up by
`RulesService` in `services/Rules/index.ts`. Its map is committed at:

- `docs/state-machine.md` — Mermaid source, state/phase/guard tables, legend
- `docs/state-machine.svg` — vector render, embedded in this directory's
  `README.md`

**Never hand-edit these files, and never trace the diagram from source by
hand.** They are generated artifacts.

Any change to the machine's states, transitions, events, or guards — including
renames, new events, changed targets, new or removed guards, and changes to
initial or final states — must regenerate both docs in the same commit as the
code change.

### Hand-maintained content

Only the diagram itself is derived from the machine. The following content is
written by hand, so regenerating does **not** update it, and nothing fails
when it goes stale. Review and update it yourself whenever the machine
changes:

- In `scripts/generate-state-machine-map.mjs`:
  - `stateDescriptions` and `botPhaseDescriptions`: the Role column of the
    state and bot phase tables. A new state gets an empty description.
  - `guardDescriptions`: the Guards table. The table lists exactly these
    entries, so a new guard is missing from it and a removed guard stays in
    it until this object is edited.
  - The "Global handlers (any state)" list (`SET_SHELL`,
    `DANGEROUSLY_SET_CONTEXT`). These are root-level handlers, which the
    diagram does not show, so a new or removed root handler is not reflected
    anywhere until this list is edited.
  - The "Source map" table of file paths.
- The prose in this directory's `README.md` describing the states' roles.

### Regeneration

Run `npm run generate:state-machine-map` from the repo root. It:

1. Builds the machine exactly the way production does (the same call as
   `RulesService.createMatchStateMachine`) and dumps its official
   `toJSON()` descriptor plus entry/exit side-effect flags
   (`scripts/dump-machine-state.test.ts`, run through
   `scripts/vitest.dump.config.mts` — the dump spec is a tool, not a test,
   and the root vitest config excludes `scripts/**`).
2. Regenerates `docs/state-machine.md` (Mermaid + tables) and
   `docs/state-machine.svg` from the dump
   (`scripts/generate-state-machine-map.mjs`). The SVG is a headless Chrome
   render of the Mermaid source using the `mermaid` devDependency (pinned to
   an exact version in `package.json`; no network access needed) with
   `htmlLabels: false` (foreignObject labels render blank in many native
   viewers). It needs a system Chrome or Chromium (`google-chrome` /
   `chromium`, or set `CHROME_PATH` to its executable); if none is found the
   script explains how to fix it and exits nonzero, leaving the SVG stale.
3. Prettier-formats the markdown.

Then check `git diff docs/`:

- `docs/state-machine.md` is deterministic. Apart from the machine change you
  just made, it must be identical; any other diff means the committed docs
  were stale (or the generator changed).
- `docs/state-machine.svg` is only reproducible on the same machine. Layout
  depends on font metrics, which differ between operating systems, installed
  fonts, and Chrome versions, so regenerating elsewhere can shift coordinates
  by a pixel or so throughout the file even when nothing changed. That churn
  is expected and harmless: don't treat it as a sign of stale docs, and don't
  commit an SVG-only diff when the machine hasn't changed.

To upgrade mermaid, bump its exact version in `package.json`, run
`npm install`, regenerate, and review the rendered SVG.

### Pitfalls

- `@xstate/viz` is XState v4-era; it cannot read `setup()`-based v5 machines.
- `getStateNodes(stateNode, stateValue)` resolves which nodes are active for a
  state value — it is not a whole-tree dumper.
- A duplicate `xmlns` attribute makes an exported SVG invalid XML; browsers
  then render the header but a blank diagram.
- Mermaid embeds the render id in element ids and defaults it to a
  timestamp; the generator passes a fixed id so repeated runs produce
  identical files.
- Mermaid draws parallel transitions (same source and target) on top of each
  other, hiding all but one label. The generator merges them into one edge
  with a multi-line label.
- With `htmlLabels: false`, Mermaid wraps edge labels at a hardcoded 200px and
  splits long event names mid-word. The generator disables wrapping by
  stubbing `getComputedTextLength` in the export page (Mermaid uses it only
  for the wrap check; layout uses `getBBox`). Re-check this after a mermaid
  upgrade.
