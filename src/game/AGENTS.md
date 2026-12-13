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
hand.** They are generated from the machine's runtime structure.

Any change to the machine's states, transitions, events, or guards — including
renames, new events, changed targets, new or removed guards, and changes to
initial or final states — must regenerate both docs in the same commit as the
code change. If state roles change, also update the prose in this directory's
`README.md` and the tables in `docs/state-machine.md`.

### Regeneration procedure

1. Build the machine exactly the way production does — the same call as
   `RulesService.createMatchStateMachine`:
   `createMachine({ context: createMatchStateMachineContext(), ...machineConfig })`.
2. Dump it from a throwaway vitest spec (`npx vitest run <file>`; bare
   node/tsx cannot resolve the repo's extensionless TS imports):
   - `machine.toJSON()` — the official xstate v5 descriptor: states,
     transitions, events, named guards, and initial/final markers.
   - Walk the StateNode tree (`node.states`, `node.transitions`, `node.entry`,
     `node.exit`) for entry/exit side-effect flags — the descriptor
     serializes inline closure actions opaquely.
3. Emit `docs/state-machine.md` from the descriptor as `stateDiagram-v2`:
   composite blocks for states with children, `EVENT [GUARD]` labels,
   self-loops for action-only (targetless) transitions, `[*]` initial edges,
   plus the state/phase/guard tables.
4. Re-export `docs/state-machine.svg`: render the Mermaid with
   `htmlLabels: false` (foreignObject labels render blank in many native
   viewers), size the output from the SVG `viewBox` (not the bounding rect),
   emit a single `xmlns` attribute, and validate the result with a strict XML
   parser.
5. Delete the throwaway spec — the commit should contain only the regenerated
   docs.
6. Run `npm run check` before committing (the pre-commit hook enforces it
   too).

### Pitfalls

- `@xstate/viz` is XState v4-era; it cannot read `setup()`-based v5 machines.
- `getStateNodes(stateNode, stateValue)` resolves which nodes are active for a
  state value — it is not a whole-tree dumper.
- A duplicate `xmlns` attribute makes an exported SVG invalid XML; browsers
  then render the header but a blank diagram.
