/* Regenerates the committed state machine docs from the machine dump
 * written by `scripts/dump-machine-state.test.ts`:
 *
 * - `docs/state-machine.md` — Mermaid source + state/phase/guard tables
 * - `docs/state-machine.svg` — vector render of the Mermaid diagram
 *
 * Run `npm run generate:state-machine-map` from the repo root; it performs
 * the dump step and then this script, and prettier-formats the markdown.
 *
 * The diagram comes exclusively from the machine's official xstate v5
 * `toJSON()` descriptor — never from scraping source files. The SVG is
 * rendered headlessly by a system Chrome (override with CHROME_PATH) using
 * mermaid with `htmlLabels: false`, so labels are pure `<text>` elements
 * that render in native viewers (foreignObject labels are invisible in
 * many of them).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import puppeteer from 'puppeteer-core'

const REPO_ROOT = fileURLToPath(new URL('..', import.meta.url))
const MD_PATH = join(REPO_ROOT, 'docs', 'state-machine.md')
const SVG_PATH = join(REPO_ROOT, 'docs', 'state-machine.svg')
const DUMP_PATH = join(
  tmpdir(),
  'farmhand-shuffle-state-machine',
  'machine-dump.json'
)

// Pinned so regenerations are byte-stable; bump deliberately when the
// committed docs are re-verified against a new mermaid release.
const MERMAID_CDN_VERSION = '11.17.2'

// Replaces mermaid's timestamp-based element ids so repeated runs produce
// identical files.
const STABLE_ID = 'mermaid-state-machine'

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)

if (!existsSync(DUMP_PATH)) {
  console.error(
    `Missing machine dump at ${DUMP_PATH}.\n` +
      'Run the full pipeline instead: npm run generate:state-machine-map'
  )

  process.exit(1)
}

const dump = JSON.parse(readFileSync(DUMP_PATH, 'utf8'))
const descriptor = dump.descriptor
const sideEffects = dump.sideEffects ?? {}

// --- Collect all state keys, verify global uniqueness ---
const allKeys = []

function collectKeys(node) {
  allKeys.push(node.key)

  for (const child of Object.values(node.states ?? {})) {
    collectKeys(child)
  }
}

collectKeys(descriptor)

const duplicates = allKeys.filter(
  (key, index) => allKeys.indexOf(key) !== index
)

if (duplicates.length > 0) {
  throw new Error(`Duplicate state keys: ${duplicates.join(', ')}`)
}

const leaf = ref => ref.split('.').pop()

// --- Mermaid generation ---
const lines = ['stateDiagram-v2', '    direction LR', '']

const rootInitial = descriptor.initial?.target

if (rootInitial && rootInitial.length > 0) {
  lines.push(`    [*] --> ${leaf(rootInitial[0])}`)
  lines.push('')
}

let edgeCount = 0

function emitTransitions(node, pad) {
  for (const [event, transitions] of Object.entries(node.on ?? {})) {
    for (const transition of transitions) {
      const guard = transition.guard ? ` [${transition.guard}]` : ''
      const targets = transition.target ?? []

      if (targets.length === 0) {
        // Action-only (internal) transition: the state handles the event
        // without leaving.
        lines.push(`${pad}${node.key} --> ${node.key}: ${event}${guard}`)
        edgeCount += 1
      } else {
        for (const target of targets) {
          lines.push(`${pad}${node.key} --> ${leaf(target)}: ${event}${guard}`)
          edgeCount += 1
        }
      }
    }
  }
}

function emitState(node, depth) {
  const pad = '    '.repeat(depth + 1)
  const children = Object.values(node.states ?? {})

  if (children.length === 0) {
    emitTransitions(node, pad)
    return
  }

  // Compound state: emit a mermaid composite block.
  lines.push(`${pad}state ${node.key} {`)

  const initial = node.initial?.target

  if (initial && initial.length > 0) {
    lines.push(`${pad}    [*] --> ${leaf(initial[0])}`)
  }

  for (const child of children) {
    emitState(child, depth + 1)
  }

  lines.push(`${pad}}`)

  // Transitions declared on the compound state itself (from any child state).
  emitTransitions(node, pad)
  lines.push('')
}

for (const state of Object.values(descriptor.states)) {
  emitState(state, 0)
}

const mermaid = lines
  .join('\n')
  .replace(/\n{3,}/g, '\n\n')
  .trimEnd()

// --- State descriptions (prose; update when state roles change) ---
const stateDescriptions = {
  UNINITIALIZED:
    'Before a match exists. `INIT` builds a new match; `RESUME` restores a checkpoint. Both raise a prompt event that enters setup or turn-waiting.',
  WAITING_FOR_PLAYER_SETUP_ACTION:
    'Human setup phase (turn 0). The player plays crops via `CHOOSING_CARD_POSITION` or hands off to the bot with `PROMPT_BOT_FOR_SETUP_ACTION`.',
  PERFORMING_BOT_SETUP_ACTION:
    'Bot plants crops during setup. Loops `PROMPT_BOT_FOR_SETUP_ACTION` → `PLAY_CROP` → `SELECT_CARD_POSITION` until setup is complete, then raises `START_TURN`.',
  WAITING_FOR_PLAYER_TURN_ACTION:
    'The human turn hub. Play crop / event / water / tool cards, harvest, or discard. `START_TURN` advances to the bot turn.',
  CHOOSING_CARD_POSITION:
    'Human picks the field position for a just-played card (`PLAY_CROP` or a plantable tool).',
  PLANTING_CARD:
    'Moves the chosen card from hand to field, then prompts the next actor (player or bot) to act.',
  PLAYER_WATERING_CROP:
    'Human chooses which planted crop to water with the selected water card.',
  PLAYING_EVENT:
    'Applies an event card effect, discards the card, then prompts the next actor.',
  PLAYING_TOOL:
    'Applies a tool card effect. Plantable tools continue to `CHOOSING_CARD_POSITION`; non-plantable tools are discarded and prompt the next actor.',
  PERFORMING_BOT_TURN_ACTION:
    'Compound state: the bot turn, modeled as phases (substates). Card-play events (`PLAY_CROP`, `PLAY_EVENT`, `PLAY_TOOL`) exit the composite into the shared card-resolution states.',
  GAME_OVER:
    'Entered when a player runs out of funds. Determines the winner on entry. `INIT` starts a new match.',
}

const botPhaseDescriptions = {
  INITIALIZING:
    'Computes the bot turn plan, then raises `BOT_TURN_INITIALIZED` (resumes an interrupted phase via guards).',
  PLAYING_CROPS:
    'Raises `PLAY_CROP` while the bot has crops to play, otherwise completes the phase.',
  PLACING_CROP:
    'Raises `SELECT_CARD_POSITION` for the chosen crop, then completes the phase.',
  WATERING_CROPS:
    'Raises `PLAY_WATER` while crops need watering, otherwise completes the phase.',
  WATERING_CROP:
    'Waters one crop, discards the water card, then completes the phase.',
  PLAYING_EVENTS:
    'Raises `PLAY_EVENT` while event cards remain, otherwise completes the phase.',
  PLAYING_TOOLS:
    'Raises `PLAY_TOOL` while tool cards remain, otherwise completes the phase.',
  HARVESTING_CROPS:
    'Raises `HARVEST_CROP` while ripe crops exist, otherwise completes the phase.',
  HARVESTING_CROP: 'Harvests one crop, then completes the phase.',
  DONE: 'Final state. Raises `START_TURN` on entry, handing control back to the player.',
}

const guardDescriptions = {
  IS_SETUP_PHASE: '`match.turn === 0` — still in the setup phase.',
  IS_BOT_PHASE_PLAYING_EVENTS:
    '`botState.currentBotTurnPhase === PLAYING_EVENTS` — resuming an interrupted bot turn.',
  IS_BOT_PHASE_PLAYING_TOOLS:
    '`botState.currentBotTurnPhase === PLAYING_TOOLS` — resuming an interrupted bot turn.',
  IS_SELECTED_IDX_VALID:
    'The selected water card index refers to an existing crop in the player field.',
}

// --- Markdown document ---
const sideEffectLabel = key => {
  const effects = sideEffects[key]

  if (!effects) {
    return '—'
  }

  const parts = []

  if (effects.entry) parts.push('entry')
  if (effects.exit) parts.push('exit')

  return parts.length > 0 ? parts.join(' + ') : '—'
}

const md = []

md.push('# Rules state machine')
md.push('')
md.push(
  'Map of the match rules state machine (`src/game/services/Rules/state-machine/`),'
)
md.push(
  "extracted from the live machine via xstate v5's `toJSON()` descriptor —"
)
md.push('generated from machine internals, not hand-traced from source.')
md.push('')
md.push('```mermaid')
md.push(mermaid)
md.push('```')
md.push('')
md.push('## Legend')
md.push('')
md.push(
  '- **Self-loops** are action-only (internal) transitions: the state handles'
)
md.push('  the event — running actions, usually raising a follow-up event —')
md.push('  without leaving the state.')
md.push('- **`[GUARD]`** labels are the named guards from `createMachine.ts`.')
md.push(
  "- **`[*]`** marks initial states; `DONE` is the bot turn's final state."
)
md.push('')
md.push('## Top-level states')
md.push('')
md.push('| State | Role | Side effects |')
md.push('| --- | --- | --- |')

for (const key of Object.keys(descriptor.states)) {
  const description = stateDescriptions[key] ?? ''

  md.push(`| \`${key}\` | ${description} | ${sideEffectLabel(key)} |`)
}

md.push('')
md.push('## Bot turn phases (`PERFORMING_BOT_TURN_ACTION` substates)')
md.push('')
md.push('| Phase | Role |')
md.push('| --- | --- |')

for (const key of Object.keys(
  descriptor.states.PERFORMING_BOT_TURN_ACTION.states
)) {
  const description = botPhaseDescriptions[key] ?? ''

  md.push(`| \`${key}\` | ${description} |`)
}

md.push('')
md.push('## Guards')
md.push('')
md.push('| Guard | Condition |')
md.push('| --- | --- |')

for (const [key, description] of Object.entries(guardDescriptions)) {
  md.push(`| \`${key}\` | ${description} |`)
}

md.push('')
md.push('## Global handlers (any state)')
md.push('')
md.push(
  'Declared on the machine root, so they are handled from any state without'
)
md.push('changing it:')
md.push('')
md.push('- `SET_SHELL` — assigns the `shell` (host app integration).')
md.push(
  '- `DANGEROUSLY_SET_CONTEXT` — overrides the machine context; test/debug only.'
)
md.push('')
md.push('## Source map')
md.push('')
md.push('| Area | Files |')
md.push('| --- | --- |')
md.push(
  '| Machine definition | `src/game/services/Rules/state-machine/` (one file per state) |'
)
md.push(
  '| Guards & setup | `src/game/services/Rules/state-machine/createMachine.ts` |'
)
md.push(
  '| Service wrapper | `src/game/services/Rules/index.ts` (`RulesService`) |'
)
md.push('| React binding | `src/ui/components/Match/ActorContext.tsx` |')
md.push('')

writeFileSync(MD_PATH, md.join('\n'), 'utf8')

// --- SVG export (headless Chrome + pinned mermaid) ---
function buildExportHtml(mermaidSource) {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<script src="https://cdn.jsdelivr.net/npm/mermaid@${MERMAID_CDN_VERSION}/dist/mermaid.min.js"></script>
</head>
<body>
<pre class="mermaid">
${mermaidSource}
</pre>
<script>
  mermaid.initialize({ startOnLoad: true, htmlLabels: false, theme: 'default' })
</script>
</body>
</html>
`
}

function composeStandaloneSvg(nestedSvgMarkup, width, height) {
  const PAD = 24
  const HEADER = 110
  const outerWidth = PAD * 2 + width
  const outerHeight = HEADER + height + PAD

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${outerWidth}" height="${outerHeight}" viewBox="0 0 ${outerWidth} ${outerHeight}">
  <rect width="100%" height="100%" fill="#ffffff"/>
  <text x="${PAD}" y="48" font-family="system-ui, sans-serif" font-size="34" font-weight="bold" fill="#1a1d23">Farmhand Shuffle — Rules state machine</text>
  <text x="${PAD}" y="82" font-family="system-ui, sans-serif" font-size="20" fill="#5c6370">Generated from the live machine via xstate's toJSON() descriptor.</text>
  <g transform="translate(${PAD}, ${HEADER})">
    ${nestedSvgMarkup}
  </g>
</svg>
`
}

async function exportSvg() {
  const executablePath = CHROME_CANDIDATES.find(candidate =>
    existsSync(candidate)
  )

  if (!executablePath) {
    console.error(
      'No system Chrome found (looked for google-chrome/chromium; set CHROME_PATH to override).\n' +
        'docs/state-machine.md was regenerated, but docs/state-machine.svg was NOT —\n' +
        'see src/game/AGENTS.md for the manual browser export procedure.'
    )

    return false
  }

  const workDir = dirname(DUMP_PATH)
  const htmlPath = join(workDir, 'svg-export.html')

  mkdirSync(workDir, { recursive: true })
  writeFileSync(htmlPath, buildExportHtml(mermaid), 'utf8')

  const browser = await puppeteer.launch({
    executablePath,
    args: ['--no-sandbox', '--disable-gpu'],
  })

  try {
    const page = await browser.newPage()

    await page.goto(`file://${htmlPath}`, {
      waitUntil: 'networkidle0',
      timeout: 60000,
    })

    await page.waitForSelector('.mermaid svg', { timeout: 30000 })

    let markup = await page.$eval('.mermaid svg', element => element.outerHTML)

    // Stable ids across runs (mermaid embeds a timestamp-based id).
    markup = markup.replaceAll(/mermaid-\d+/g, STABLE_ID)

    // Native coordinate space comes from the viewBox, not the rendered
    // bounding box (which is container-scaled).
    const viewBox = markup.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/)

    if (!viewBox) {
      throw new Error('Rendered SVG has no viewBox — mermaid export failed?')
    }

    const width = Math.round(Number.parseFloat(viewBox[1]))
    const height = Math.round(Number.parseFloat(viewBox[2]))

    // Explicit native dimensions; drop the container-scale style.
    markup = markup.replace(
      'width="100%"',
      `width="${width}" height="${height}"`
    )
    markup = markup.replace(/\s*style="max-width: [^"]*"/, '')

    // The serialization already carries xmlns; only add it when missing.
    // A duplicate xmlns attribute makes the file invalid XML.
    if (!markup.includes('xmlns=')) {
      markup = markup.replace(
        '<svg ',
        '<svg xmlns="http://www.w3.org/2000/svg" '
      )
    }

    writeFileSync(SVG_PATH, composeStandaloneSvg(markup, width, height), 'utf8')

    console.log(`svg: ${width}x${height} diagram + header, written to docs/`)

    return true
  } finally {
    await browser.close()
  }
}

const svgOk = await exportSvg()

console.log(
  `md: ${edgeCount} transitions, ${allKeys.length} states → docs/state-machine.md`
)

if (!svgOk) {
  process.exit(1)
}
