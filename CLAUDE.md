# Stackable: working rules

`PLAN.md` has the rules of the game and the decisions behind it. The structure follows Scott's other games, PVPParadise above all.

## Rules

- **The engine is pure and in whole numbers.** `src/engine/` imports only from itself and never reads a clock or `Math.random`. The page, the server and
  everybody watching play the same keys, and have to get the same board. A test checks.
- **`step` is the only way to change a game.** It changes the game in place; whoever wants the old one copies it first.
- **The order of the fields in `Game` counts:** `printOf` compares games as JSON. Set fields that are there, never add any later.
- **A player's own board never waits for the network.** The page plays it at once and sends keys with their steps. Only what the server gets
  from the same keys counts (`src/server/live.ts`), and when they disagree the page gets everything again, under a new `epoch`.
- **Everything the last step of a game did has to be reported,** also when no key was pressed in it.
- **The server believes nothing a browser says.** `readClientMessage` copies out the fields it knows, so a new field has to be added there.
- **A match always ends.** The floor rises after eight minutes, and nobody is waited for longer than `PATIENCE`.
- **A change to `src/engine/` or `protocol.ts` parts old pages from the server** until both are updated. The Android app gets its pages from GitHub
  Pages, so say so when pushing one.
- **Everything that happens makes an event.** Sounds and effects are made from events.
- **The game screen never scrolls,** with 1 to 7 opponents, from 360 x 560 to a phone on its side and a desktop. `src/ui/layout.ts` works out all sizes.
- **Nothing large flashes more than twice a second.**
- **The word Tetris, its logo and its music never appear in the game.** Four lines at once are a Stack.
- **The game shares its address, and so its storage, with Scott's other games.** Saved data starts with `stackable.`, offline copies with
  `stackable-`. The manifest has no `id`.
- **Never put a real host name of the server, or a signing key, in the repository.**

## Commands

- `npm run dev`, and `npm run server` beside it for online play
- `npm test`, `npm run typecheck`, `npm run build`
- `npm run build && npm run build:server && npm run smoke`: the finished build in Chrome, offline, by touch, and online between two pages
- `npm run bots -- --attack classic`: computer against computer, to see how strong the levels are. `--attack modern` can run beside it
- `npm run crowd -- --server localhost:8080 --games 9`: whole matches against a running build; `--join ABC234` brings a computer player into yours
- `npm run icons`, `npm run pictures`: draw the app icons and take the pictures for installing again
- `npm run preview`, then `node tools/look.ts <folder>`: pictures of many screens and sizes, to look at after changing the layout
- Raise `version` in `package.json` with a release; the main menu shows it

## Layout

- `src/engine/`: `types.ts` all shapes, `pieces.ts` shapes and kicks, `numbers.ts` speeds, points and what sends rows, `game.ts` what happens in a step,
  `versus.ts` who gets the rows
- `src/ai/bot.ts`: the computer player
- `src/game/`: client logic without React. `match.ts` what the screen sees of any match, and matches on this device, `hands.ts` held keys into moves,
  `saves.ts`; `online/`: `protocol.ts` every message, `session.ts` the connection and the seat, `onlineMatch.ts` a match on a server
- `src/server/`: `live.ts` one match, `lobby.ts` rooms, seats and keys, `app.ts` pages and sockets. `server/` has the Dockerfile and the hosting guide
- `src/ui/`: React screens. `GameScreen.tsx` with `draw.ts`, `controls.ts` and `layout.ts` is the game, `sound.ts` all sounds and the music
- `src/runner/`: `bots.ts` and `crowd.ts`. `tools/`: icons and pictures
- `pwa/`: the service worker, and the fingerprint of the rules that a page and a server must share
