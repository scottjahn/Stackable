# Stackable

A falling-block puzzle with the seven classic pieces, for one player, or for two to eight against each other. It runs in the browser on phones,
tablets and computers, installs as an app, and plays offline.

- **Marathon, Sprint and Ultra:** last long, clear 40 lines fast, or get many points in two minutes.
- **Against the computer:** one to seven opponents, Easy, Normal or Hard.
- **Play online:** invite friends with a link or code, or take a quick match. Clearing four lines at once, a **Stack**, sends 4 rows of
  blocks to an opponent. With modern rules, smaller clears send some too. Needs the game server; see [server/README.md](server/README.md).

Play by keyboard, touch or gamepad. **How to play** in the game has the controls, and the settings can change all keys.

To install it, open the game in Chrome or Edge and choose **Install** on the main menu. For the Android app see
[docs/ANDROID.md](docs/ANDROID.md).

## Develop

```sh
npm install
npm run dev        # the game
npm run server     # beside it, for online play
npm test
```

[PLAN.md](PLAN.md) has the rules and the decisions, [CLAUDE.md](CLAUDE.md) the structure of the code and all commands.

## Publish

Every push to `main` runs the tests, puts the game on GitHub Pages, and publishes the server image to `ghcr.io/<owner>/stackable`. GitHub
Pages has to be switched on once: Settings > Pages > Source: GitHub Actions.
