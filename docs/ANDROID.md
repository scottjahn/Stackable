# The Android app

The app is a small shell from [PWABuilder](https://www.pwabuilder.com) that opens https://scottjahn.github.io/Stackable/ in Chrome, without its
bars. The game is kept on the device after the first start, so everything but online play works without a connection.

**Online play:** the first time, tap **Play online** and type in the address of the game server. It is remembered. Whoever opens an invite link
made in the app does not even have to do that: the link names the server.

**A push to `main` reaches the app by itself.** The menu offers the new version. The APK only has to be built again when the icons, the
name, the colours, the display mode or the address change.

## Building it

1. Enter `https://scottjahn.github.io/Stackable/` on PWABuilder, **with the capital S and the slash at the end**, and choose **Package for stores**,
   then **Android**.
2. Open all settings and check these. The rest is right as it comes from the manifest.

   | Setting | Value |
   |---|---|
   | Package ID | `io.github.scottjahn.stackable`. PWABuilder may suggest `io.github.scottjahn.twa`, which is another app |
   | App name and short name | Stackable |
   | App version | the `version` in `package.json` |
   | App version code | 1, then one more each time |
   | Display mode | Fullscreen |
   | Status bar, navigation bar and splash colour | `#17142a` |
   | Icon, maskable icon, monochrome icon | `icon-512.png`, `maskable-512.png` and `monochrome-512.png` in the folder of the game |
   | Signing key | **New** for the very first build, **Use mine** with `signing.keystore` ever after |

3. The download has the APK, `signing.keystore`, and `signing-key-info.txt` with its passwords and the fingerprint. Keep the key and its
   passwords in two places, and never in a repository: Android refuses an update that was signed with another key.

## No address bar

Android asks https://scottjahn.github.io/.well-known/assetlinks.json whether the app may speak for the site. That file is in the
`scottjahn.github.io` repository. Add an entry beside those of the other games, with the fingerprint from `signing-key-info.txt`:

```json
{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "io.github.scottjahn.stackable",
    "sha256_cert_fingerprints": ["AA:BB:…"]
  }
}
```

If the bar shows anyway, remove the app and install it again, because Android remembers the answer.

## Trying it on a phone

- [ ] It installs, the icon looks right, and there is no address bar
- [ ] After the first start it opens in airplane mode
- [ ] Dragging, tapping and flicking feel right, and so do the buttons from the settings
- [ ] A call or the screen lock pauses a game, and it can be gone on with after closing the app
- [ ] Online: type in the server, close the app, open it again, and the server is still known
- [ ] Online: lock the screen for a few seconds in a match; it stops for everybody and goes on
