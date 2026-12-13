# Game directory

This directory implements the Farmhand Shuffle game rules. It is concerned with
the mechanics of the game and not the user experience or presentation.

## State machine

The rules engine is an [XState](https://stately.ai/docs/xstate) v5 state
machine. Its states, transitions, events, and guards live in
[`services/Rules/state-machine/`](./services/Rules/state-machine/) — one file
per state — and are assembled by
[`RulesService`](./services/Rules/index.ts).

![Farmhand Shuffle rules state machine](../../docs/state-machine.svg)

A match begins in `UNINITIALIZED` and moves through a setup phase
(`WAITING_FOR_PLAYER_SETUP_ACTION` / `PERFORMING_BOT_SETUP_ACTION`) into the
turn loop. `WAITING_FOR_PLAYER_TURN_ACTION` is the hub of the human turn:
playing a card routes through a dedicated resolution state
(`CHOOSING_CARD_POSITION` → `PLANTING_CARD` for crops, `PLAYING_EVENT`,
`PLAYING_TOOL`, `PLAYER_WATERING_CROP`), and `START_TURN` hands off to
`PERFORMING_BOT_TURN_ACTION` — a composite state that models the bot turn as
a sequence of phases (initialize, play crops, water, play events, play tools,
harvest) ending in the `DONE` final state. A player who runs out of funds ends
the match in `GAME_OVER`.

The diagram is generated from the live machine via xstate's `toJSON()`
descriptor, so it reflects the actual machine rather than a hand-traced
reading of the source. See
[`docs/state-machine.md`](../../docs/state-machine.md) for the Mermaid source,
state and guard tables, and the legend.
