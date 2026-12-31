# Stackable: plan

A falling-block puzzle game with the seven classic pieces. Play alone, against the computer, or online against another person, where
clearing four lines at once sends blocks to your opponent. One web build runs on desktop and phones, installs as an app (PWA), and plays
offline. A container on the NAS serves the game and runs the online matches.

**Status:** all six milestones are built. What is left is for a person with the accounts and the devices; see "What you need to do".

## Decisions

| # | Question | Decided |
|---|---|---|
| 1 | What sends blocks online? | **Only a four-line clear, and it sends 4 rows.** Modern rules, where doubles, triples, T-spins and combos send some too, are a choice when making a match |
| 2 | What does "desktop" mean? | **The browser, and the installed PWA in its own window,** as in the other games |
| 3 | Which address does the Android app open? | **GitHub Pages.** The address of the server is typed in once and remembered. Invite links from there name the server, so friends type nothing |
| 4 | How many players online? | **Two to eight.** Two is the usual case: it starts by itself and shows the opponent bigger |

## The game

### Rules, the same in every mode

- A board 10 wide and 20 high, with hidden rows above it. Seven pieces in their usual colours
- Pieces are dealt from shuffled bags of seven, so no piece stays away for long
- The standard rotation system with wall kicks, both ways
- Hold, a ghost that shows where the piece will land, and the next five pieces
- Soft drop, hard drop, and half a second before a landed piece locks. Moving it restarts that, at most 15 times
- Points for single, double, triple and four-line clears, T-spins, back-to-back, combos and an empty board
- A new level every 10 lines, and each is faster

### Modes

| Mode | Goal |
|---|---|
| **Marathon** | The classic game: survive and score |
| **Sprint** | Clear 40 lines as fast as you can |
| **Ultra** | The most points in two minutes |
| **Against the computer** | The online rules, offline, at Easy, Normal and Hard |
| **Online** | Invite a friend with a link or code, or take a quick match |

Best results are kept on the device. No accounts and no online leaderboard.

### Online rules

- All players get the same pieces in the same order.
- **A four-line clear sends 4 rows** of solid blocks with one gap, which push the opponent's stack up from below.
- Rows on their way show in a meter beside the board for at least a second. They come in when your next piece locks without clearing a line.
- **A four-line clear of your own cancels rows on their way to you** before it sends any.
- With three or more, a tap on a board sends your rows there. Otherwise they go to whoever was sent the least so far, so nobody is ganged up on
  by chance.
- The speed rises every 30 seconds, and after eight minutes so does the floor, so every match ends. The last one standing wins. Whoever is out
  can watch. Then: play again, or leave.
- There is no pause. If a connection drops, everybody freezes and the match resumes after a 3-2-1. Others wait for one player for 30 seconds per
  match when two are left, and for 10 when there are more.

### Controls

- **Keyboard:** arrows, up or X and Z to turn, space to drop, C or shift to hold, Esc to pause. Every key can be changed, and so can how
  fast a held key repeats
- **Touch:** drag to move, tap to turn, drag down for soft drop, flick down for hard drop, tap the hold box. flick up to hold. On-screen buttons can be
  switched on too
- **Gamepad:** the usual layout

### Name, look and sound

The word "Tetris", its logo and its theme music are not used anywhere in the game, because they are trademarks and the repository is
public. In the game, a four-line clear is called a **Stack**. Sounds and music are our own, made in code as in your other games.
Nothing large flashes more than twice a second.

## How it is built

The structure copies PVPParadise, the closest of your games: TypeScript, Vite, React, `ws` and Vitest, on Node 24.

| Part | Taken from | What changes |
|---|---|---|
| Service worker, offline copy, update button | PVPParadise `pwa/`, `src/ui/install.ts` | Names only |
| Room codes, invite links, quick match, seat keys, `CREATE_KEY`, limits on guessing | PVPParadise `src/server/lobby.ts`, `app.ts` | Real-time clock instead of turns. The limit of 60 messages in 10 seconds has to rise |
| Reconnecting, the Play online page | PVPParadise `src/game/online/`, `OnlinePage.tsx` | The match itself |
| Dockerfile, both GitHub workflows | PVPParadise `server/`, `.github/` | Names, and no data volume |
| Smoke test in a real browser, Android guide | Gatecrasher `e2e/`, `docs/ANDROID.md` | |
| **New** | | Rules, board drawing, controls, real-time matches, computer player |

- **The rules are pure.** `src/engine/` runs at a fixed 60 steps a second, and never reads a clock or `Math.random`. The same seed and
  the same key presses give the same game on every device. Phones, the server, the tests and the computer player all use it.
- **The board is drawn on a canvas,** smoothly at any refresh rate. Menus are React. No 3D and no graphics library.
- **Shared storage:** GitHub Pages serves all your games from one address, so saved data starts with `stackable.` and offline copies with
  `stackable-`. The manifest has no `id: "./"`, which you have just removed from the other games.

```
src/engine/   board, pieces, rotation, scoring, incoming rows (pure)
src/ai/       computer player
src/game/     game loop, input, saves, online session
src/server/   lobby, match, pages and sockets
src/ui/       React screens and the canvas board
src/runner/   crowd: many computer matches against a running server
pwa/          service worker, fingerprint of the rules
server/       Dockerfile, hosting guide
tests/ e2e/   rules and server; the finished build in a browser
```

### Real-time play

This is the only part your other games have no answer for: PVPParadise takes turns, and WW2 sends 15 pictures of the world a second, which
would make a block game feel slow.

1. **Your own board never waits for the network.** Keys act at once on the device.
2. The device sends its key presses, each with its step number, about 20 times a second.
3. **The server plays both games along** with the same rules. It alone decides who sent rows, who topped out and who won, so a changed
   page cannot invent a clear.
4. When rows are sent, the server says how many and where the gap is. The device answers with the step in which it took them in, and has
   a time limit for that, so both sides still agree exactly.
5. The opponent's board is their key presses played back, a fraction of a second late. The delay never affects your own play.
6. Now and then both sides compare a fingerprint of the board. If they differ, the server's board counts and the difference is logged.

One known gap: a modified page could look ahead at coming pieces, or be played by a program. That is fine between friends.

## Publishing

Every push to `main` runs the tests, then does both of these:

- **GitHub Pages:** `https://scottjahn.github.io/Stackable/`
- **Container:** `ghcr.io/scottjahn/stackable:latest`, for Intel and ARM. It is started and plays matches against itself before it is published

On the NAS it becomes one more service in Caddy's compose file, as with your other games:

```yaml
  stackable:
    image: ghcr.io/scottjahn/stackable:latest
    container_name: stackable
    restart: unless-stopped
    environment:
      - CREATE_KEY=choose-something   # optional: only people with the key can start a match
```

```caddy
stackable.example.com {
    reverse_proxy stackable:8080
}
```

- Matches last minutes and are kept in memory, so there is no volume. **Updating the container ends matches being played;** players are told why.
- A page and a server need the same rules. Pages from the NAS always match. The GitHub Pages copy updates on every push, so its online
  play, and the Android app's, stops until the container is pulled too. It says so when that happens.
- The real host name never goes into the repository.

**What you need to do, once each:** switch on GitHub Pages (Settings > Pages > Source: GitHub Actions), make the container package
public, add the DNS name, the Caddy entry and the service, and build the APK with PWABuilder and keep its signing key.

## Milestones

Each ends with something you can try.

### M1. Playable and published
Project, rules with tests, canvas board, keyboard and touch, Marathon, offline copy, GitHub Pages.
**Done when:** you play Marathon on the PC, and on your phone in airplane mode after installing it.

### M2. The complete single-player game
Sprint, Ultra, best results, settings, changeable keys, gamepad, sounds, music, vibration, final look and icons.
**Done when:** moving and dropping feel right to you on both keyboard and phone. This is worth getting right before M4.

### M3. Against the computer
Sending, cancelling and receiving rows, the meter, the second board on screen, three levels of computer player.
**Done when:** a match against the computer is fun, and the levels are clearly different.

### M4. Online
Server, lobby, invite links, quick match, real-time play, reconnecting, rematch. Tests with delay, lost connections and forged messages.
**Done when:** a PC and a phone on mobile data finish a match, including one where the phone's screen was locked for a moment.

### M5. On the NAS
Image, workflow, hosting guide, the crowd test against the image.
**Done when:** the game runs at your address, and a friend joins from a link.

### M6. Android app and extras
APK without an address bar, app shortcuts and screenshots, the modern attack rules as a room option.
**Done when:** the APK installs and goes online without any setup.

## Risks

| Risk | What is done about it |
|---|---|
| Touch controls feel clumsy at high speed | Built in M1 and tuned in M2, before anything depends on them. Two layouts to choose from |
| Device and server disagree about a board | Whole numbers only in the rules, fingerprints during play, and thousands of random games compared in tests |
| Two boards on a small phone | Yours stays full size and the opponent's is small in a corner. Checked at 360 x 560 |
| Rows that arrive late feel unfair | The meter always shows them for at least a second first |
