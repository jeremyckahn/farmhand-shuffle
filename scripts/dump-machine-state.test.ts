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

  const sideEffects: Record<string, SideEffectFlags> = {}

  const walk = (node: any): void => {
    if (typeof node.key === 'string' && node.key.length > 0) {
      sideEffects[node.key] = {
        entry: Boolean(node.entry?.length),
        exit: Boolean(node.exit?.length),
      }
    }

    for (const child of Object.values(node.states ?? {}) as any[]) {
      walk(child)
    }
  }

  walk(machine)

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
