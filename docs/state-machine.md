# Rules state machine

Map of the match rules state machine (`src/game/services/Rules/state-machine/`),
extracted from the live machine via xstate v5's `toJSON()` descriptor —
generated from machine internals, not hand-traced from source.

```mermaid
stateDiagram-v2
    direction LR

    [*] --> UNINITIALIZED

    UNINITIALIZED --> UNINITIALIZED: INIT
    UNINITIALIZED --> UNINITIALIZED: RESUME
    UNINITIALIZED --> WAITING_FOR_PLAYER_SETUP_ACTION: PROMPT_PLAYER_FOR_SETUP_ACTION
    UNINITIALIZED --> WAITING_FOR_PLAYER_TURN_ACTION: PROMPT_PLAYER_FOR_TURN_ACTION
    GAME_OVER --> GAME_OVER: INIT
    GAME_OVER --> WAITING_FOR_PLAYER_SETUP_ACTION: PROMPT_PLAYER_FOR_SETUP_ACTION
    CHOOSING_CARD_POSITION --> PLANTING_CARD: SELECT_CARD_POSITION
    CHOOSING_CARD_POSITION --> WAITING_FOR_PLAYER_SETUP_ACTION: OPERATION_ABORTED [IS_SETUP_PHASE]
    CHOOSING_CARD_POSITION --> WAITING_FOR_PLAYER_TURN_ACTION: OPERATION_ABORTED
    PERFORMING_BOT_SETUP_ACTION --> WAITING_FOR_PLAYER_TURN_ACTION: START_TURN [IS_SETUP_PHASE]
    PERFORMING_BOT_SETUP_ACTION --> PERFORMING_BOT_SETUP_ACTION: PROMPT_BOT_FOR_SETUP_ACTION
    PERFORMING_BOT_SETUP_ACTION --> PERFORMING_BOT_SETUP_ACTION: PLAY_CROP
    PERFORMING_BOT_SETUP_ACTION --> PERFORMING_BOT_SETUP_ACTION: SELECT_CARD_POSITION
    state PERFORMING_BOT_TURN_ACTION {
        [*] --> INITIALIZING
        INITIALIZING --> PLAYING_EVENTS: BOT_TURN_INITIALIZED [IS_BOT_PHASE_PLAYING_EVENTS]
        INITIALIZING --> PLAYING_TOOLS: BOT_TURN_INITIALIZED [IS_BOT_PHASE_PLAYING_TOOLS]
        INITIALIZING --> PLAYING_CROPS: BOT_TURN_INITIALIZED
        PLAYING_CROPS --> PLACING_CROP: PLAY_CROP
        PLAYING_CROPS --> WATERING_CROPS: BOT_TURN_PHASE_COMPLETE
        PLACING_CROP --> PLAYING_CROPS: BOT_TURN_PHASE_COMPLETE
        WATERING_CROPS --> WATERING_CROP: PLAY_WATER
        WATERING_CROPS --> PLAYING_EVENTS: BOT_TURN_PHASE_COMPLETE
        WATERING_CROP --> WATERING_CROPS: BOT_TURN_PHASE_COMPLETE
        PLAYING_EVENTS --> PLAYING_TOOLS: BOT_TURN_PHASE_COMPLETE
        PLAYING_TOOLS --> HARVESTING_CROPS: BOT_TURN_PHASE_COMPLETE
        HARVESTING_CROPS --> HARVESTING_CROP: HARVEST_CROP
        HARVESTING_CROPS --> DONE: BOT_TURN_PHASE_COMPLETE
        HARVESTING_CROP --> HARVESTING_CROPS: BOT_TURN_PHASE_COMPLETE
    }
    PERFORMING_BOT_TURN_ACTION --> GAME_OVER: PLAYER_RAN_OUT_OF_FUNDS
    PERFORMING_BOT_TURN_ACTION --> PLANTING_CARD: SELECT_CARD_POSITION
    PERFORMING_BOT_TURN_ACTION --> PLAYING_EVENT: PLAY_EVENT
    PERFORMING_BOT_TURN_ACTION --> PLAYING_TOOL: PLAY_TOOL
    PERFORMING_BOT_TURN_ACTION --> WAITING_FOR_PLAYER_TURN_ACTION: START_TURN

    PLANTING_CARD --> WAITING_FOR_PLAYER_SETUP_ACTION: PROMPT_PLAYER_FOR_TURN_ACTION [IS_SETUP_PHASE]
    PLANTING_CARD --> WAITING_FOR_PLAYER_TURN_ACTION: PROMPT_PLAYER_FOR_TURN_ACTION
    PLANTING_CARD --> PERFORMING_BOT_TURN_ACTION: PROMPT_BOT_FOR_TURN_ACTION
    PLANTING_CARD --> WAITING_FOR_PLAYER_TURN_ACTION: OPERATION_ABORTED
    PLAYER_WATERING_CROP --> WAITING_FOR_PLAYER_TURN_ACTION: SELECT_CROP_TO_WATER [IS_SELECTED_IDX_VALID]
    PLAYER_WATERING_CROP --> WAITING_FOR_PLAYER_TURN_ACTION: OPERATION_ABORTED
    PLAYING_EVENT --> WAITING_FOR_PLAYER_TURN_ACTION: PROMPT_PLAYER_FOR_TURN_ACTION
    PLAYING_EVENT --> PERFORMING_BOT_TURN_ACTION: PROMPT_BOT_FOR_TURN_ACTION
    PLAYING_TOOL --> WAITING_FOR_PLAYER_TURN_ACTION: PROMPT_PLAYER_FOR_TURN_ACTION
    PLAYING_TOOL --> PERFORMING_BOT_TURN_ACTION: PROMPT_BOT_FOR_TURN_ACTION
    PLAYING_TOOL --> CHOOSING_CARD_POSITION: PLAY_PLANTABLE_TOOL
    WAITING_FOR_PLAYER_SETUP_ACTION --> PERFORMING_BOT_SETUP_ACTION: PROMPT_BOT_FOR_SETUP_ACTION
    WAITING_FOR_PLAYER_SETUP_ACTION --> CHOOSING_CARD_POSITION: PLAY_CROP
    WAITING_FOR_PLAYER_TURN_ACTION --> GAME_OVER: PLAYER_RAN_OUT_OF_FUNDS
    WAITING_FOR_PLAYER_TURN_ACTION --> CHOOSING_CARD_POSITION: PLAY_CROP
    WAITING_FOR_PLAYER_TURN_ACTION --> PLAYING_EVENT: PLAY_EVENT
    WAITING_FOR_PLAYER_TURN_ACTION --> PLAYER_WATERING_CROP: PLAY_WATER
    WAITING_FOR_PLAYER_TURN_ACTION --> PLAYING_TOOL: PLAY_TOOL
    WAITING_FOR_PLAYER_TURN_ACTION --> PERFORMING_BOT_TURN_ACTION: START_TURN
    WAITING_FOR_PLAYER_TURN_ACTION --> WAITING_FOR_PLAYER_TURN_ACTION: HARVEST_CROP
    WAITING_FOR_PLAYER_TURN_ACTION --> WAITING_FOR_PLAYER_TURN_ACTION: DISCARD_CARD_FROM_FIELD
```

## Legend

- **Self-loops** are action-only (internal) transitions: the state handles
  the event — running actions, usually raising a follow-up event —
  without leaving the state.
- **`[GUARD]`** labels are the named guards from `createMachine.ts`.
- **`[*]`** marks initial states; `DONE` is the bot turn's final state.

## Top-level states

| State                             | Role                                                                                                                                                                              | Side effects |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| `UNINITIALIZED`                   | Before a match exists. `INIT` builds a new match; `RESUME` restores a checkpoint. Both raise a prompt event that enters setup or turn-waiting.                                    | —            |
| `GAME_OVER`                       | Entered when a player runs out of funds. Determines the winner on entry. `INIT` starts a new match.                                                                               | entry        |
| `CHOOSING_CARD_POSITION`          | Human picks the field position for a just-played card (`PLAY_CROP` or a plantable tool).                                                                                          | entry + exit |
| `PERFORMING_BOT_SETUP_ACTION`     | Bot plants crops during setup. Loops `PROMPT_BOT_FOR_SETUP_ACTION` → `PLAY_CROP` → `SELECT_CARD_POSITION` until setup is complete, then raises `START_TURN`.                      | entry        |
| `PERFORMING_BOT_TURN_ACTION`      | Compound state: the bot turn, modeled as phases (substates). Card-play events (`PLAY_CROP`, `PLAY_EVENT`, `PLAY_TOOL`) exit the composite into the shared card-resolution states. | exit         |
| `PLANTING_CARD`                   | Moves the chosen card from hand to field, then prompts the next actor (player or bot) to act.                                                                                     | entry + exit |
| `PLAYER_WATERING_CROP`            | Human chooses which planted crop to water with the selected water card.                                                                                                           | entry + exit |
| `PLAYING_EVENT`                   | Applies an event card effect, discards the card, then prompts the next actor.                                                                                                     | entry        |
| `PLAYING_TOOL`                    | Applies a tool card effect. Plantable tools continue to `CHOOSING_CARD_POSITION`; non-plantable tools are discarded and prompt the next actor.                                    | entry        |
| `WAITING_FOR_PLAYER_SETUP_ACTION` | Human setup phase (turn 0). The player plays crops via `CHOOSING_CARD_POSITION` or hands off to the bot with `PROMPT_BOT_FOR_SETUP_ACTION`.                                       | —            |
| `WAITING_FOR_PLAYER_TURN_ACTION`  | The human turn hub. Play crop / event / water / tool cards, harvest, or discard. `START_TURN` advances to the bot turn.                                                           | entry + exit |

## Bot turn phases (`PERFORMING_BOT_TURN_ACTION` substates)

| Phase              | Role                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `INITIALIZING`     | Computes the bot turn plan, then raises `BOT_TURN_INITIALIZED` (resumes an interrupted phase via guards). |
| `PLAYING_CROPS`    | Raises `PLAY_CROP` while the bot has crops to play, otherwise completes the phase.                        |
| `PLACING_CROP`     | Raises `SELECT_CARD_POSITION` for the chosen crop, then completes the phase.                              |
| `WATERING_CROPS`   | Raises `PLAY_WATER` while crops need watering, otherwise completes the phase.                             |
| `WATERING_CROP`    | Waters one crop, discards the water card, then completes the phase.                                       |
| `PLAYING_EVENTS`   | Raises `PLAY_EVENT` while event cards remain, otherwise completes the phase.                              |
| `PLAYING_TOOLS`    | Raises `PLAY_TOOL` while tool cards remain, otherwise completes the phase.                                |
| `HARVESTING_CROPS` | Raises `HARVEST_CROP` while ripe crops exist, otherwise completes the phase.                              |
| `HARVESTING_CROP`  | Harvests one crop, then completes the phase.                                                              |
| `DONE`             | Final state. Raises `START_TURN` on entry, handing control back to the player.                            |

## Guards

| Guard                         | Condition                                                                             |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `IS_SETUP_PHASE`              | `match.turn === 0` — still in the setup phase.                                        |
| `IS_BOT_PHASE_PLAYING_EVENTS` | `botState.currentBotTurnPhase === PLAYING_EVENTS` — resuming an interrupted bot turn. |
| `IS_BOT_PHASE_PLAYING_TOOLS`  | `botState.currentBotTurnPhase === PLAYING_TOOLS` — resuming an interrupted bot turn.  |
| `IS_SELECTED_IDX_VALID`       | The selected water card index refers to an existing crop in the player field.         |

## Global handlers (any state)

Declared on the machine root, so they are handled from any state without
changing it:

- `SET_SHELL` — assigns the `shell` (host app integration).
- `DANGEROUSLY_SET_CONTEXT` — overrides the machine context; test/debug only.

## Source map

| Area               | Files                                                         |
| ------------------ | ------------------------------------------------------------- |
| Machine definition | `src/game/services/Rules/state-machine/` (one file per state) |
| Guards & setup     | `src/game/services/Rules/state-machine/createMachine.ts`      |
| Service wrapper    | `src/game/services/Rules/index.ts` (`RulesService`)           |
| React binding      | `src/ui/components/Match/ActorContext.tsx`                    |
