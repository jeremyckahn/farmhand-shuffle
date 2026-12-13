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
code change. If state roles change, also update the prose in this directory's
`README.md` and the state/phase/guard descriptions in
`scripts/generate-state-machine-map.mjs` (the tables in the generated
markdown come from there).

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
   render of the Mermaid source with a pinned mermaid version and
   `htmlLabels: false` (foreignObject labels render blank in many native
   viewers). It needs a system Chrome (`google-chrome`/`chromium`, override
   with `CHROME_PATH`); if none is found the script warns and exits nonzero,
   leaving the SVG stale.
3. Prettier-formats the markdown.

Then check `git diff docs/`: apart from the machine change you just made, the
regenerated docs must be identical — the pipeline is byte-stable, so any diff
means the committed docs were stale (or the generator changed).

### Pitfalls

- `@xstate/viz` is XState v4-era; it cannot read `setup()`-based v5 machines.
- `getStateNodes(stateNode, stateValue)` resolves which nodes are active for a
  state value — it is not a whole-tree dumper.
- A duplicate `xmlns` attribute makes an exported SVG invalid XML; browsers
  then render the header but a blank diagram.
- Mermaid embeds timestamp-based element ids; the generator normalizes them so
  repeated runs produce identical files.
