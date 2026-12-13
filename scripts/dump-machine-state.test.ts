/* Dumps the Rules machine's runtime structure to a JSON file so that
 * `scripts/generate-state-machine-map.mjs` can regenerate the committed
 * state machine docs (docs/state-machine.md and docs/state-machine.svg).
 *
 * This is a tool, not a test: the root vitest config excludes `scripts/**`,
 * and this spec runs only through `npm run generate:state-machine-map` with
 * the dedicated `scripts/vitest.dump.config.mts`.
 *
 * The machine is built exactly the way production builds it
 * (`RulesService.createMatchStateMachine`), so the dump reflects what
 * actually runs. Two serializations are captured:
 *
 * - `descriptor`: xstate v5's official `toJSON()` output — states,
 *   transitions, events, named guards, and initial/final markers. This is
 *   the source of truth for the diagram.
 * - `sideEffects`: entry/exit action presence per state, walked from the
 *   live StateNode tree, because the descriptor serializes the inline
 *   closure actions opaquely.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { it } from 'vitest'
import type { AnyStateNode } from 'xstate'

import { createMatchStateMachineContext } from '../src/game/services/Rules/createMatchStateMachineContext'
import { machineConfig } from '../src/game/services/Rules/state-machine'
import { createMachine } from '../src/game/services/Rules/state-machine/createMachine'

export const MACHINE_DUMP_PATH = join(
  tmpdir(),
  'farmhand-shuffle-state-machine',
  'machine-dump.json'
)

interface SideEffectFlags {
  entry: boolean
  exit: boolean
}

it('dumps the machine structure', () => {
  const machine = createMachine({
    context: createMatchStateMachineContext(),
    ...machineConfig,
  })

  const collectSideEffects = (
    node: AnyStateNode
  ): Array<[string, SideEffectFlags]> => [
    [node.key, { entry: node.entry.length > 0, exit: node.exit.length > 0 }],
    ...Object.values(node.states).flatMap(collectSideEffects),
  ]

  // Start at the root's children: the root itself is the machine, not a
  // state that the docs describe.
  const sideEffects: Record<string, SideEffectFlags> = Object.fromEntries(
    Object.values(machine.root.states).flatMap(collectSideEffects)
  )

  mkdirSync(dirname(MACHINE_DUMP_PATH), { recursive: true })

  writeFileSync(
    MACHINE_DUMP_PATH,
    JSON.stringify(
      {
        descriptor: machine.toJSON(),
        sideEffects,
      },
      null,
      2
    ),
    'utf8'
  )
})
