# Stackable game server

One container that serves the game and runs online matches of two to eight players. Players open its address and tap **Play online**.
Copies of the game from elsewhere, such as GitHub Pages and the Android app, can use it too: type its address in once under
**Play online**, and it is remembered.

## How a match goes

- One player picks how many can play, taps **Invite a friend** and sends the link, or reads out the six-character code. A match for two
  starts as soon as the second is there. With more places, it starts when it is full or when the host says so.
- **Quick match** plays whoever else is waiting; strangers see no names. Six seconds after the second one came it starts, with
  everybody who has turned up by then.
- When a connection breaks, everybody stops, and the match goes on after a countdown. Others wait for one player for 30 seconds in all when
  two are left, and for 10 seconds when there are more. Then that player is out.
- Whoever comes during a match watches the rest, and is in the next one.

There are no accounts. Each browser holds a private key to its seat; if its storage is cleared, that seat is gone.

## Run it behind Caddy

`.github/workflows/server-image.yml` publishes `ghcr.io/<owner>/stackable:latest` on every push to `main` that changes the game. A new
package may start out private: make it public on GitHub (Packages > stackable > Package settings), or `docker login ghcr.io` on the host
with a token that has `read:packages`.

Add a service to the compose file that runs Caddy. It keeps nothing on disk, so it needs no volume:

```yaml
services:
  stackable:
    image: ghcr.io/<owner>/stackable:latest
    container_name: stackable
    restart: unless-stopped
    environment:
      - CREATE_KEY=choose-something
```

and to the Caddyfile:

```caddy
stackable.example.com {
    reverse_proxy stackable:8080
}
```

Then:

```sh
docker compose pull stackable && docker compose up -d stackable
docker compose exec caddy caddy reload --config /etc/caddy/Caddyfile
```

`https://stackable.example.com/api/hello` should now answer with the version and how many matches are being played. The address needs a
certificate browsers trust, which Caddy arranges. Without https, neither the copy on GitHub Pages nor the Android app can connect.

Keep the server behind the proxy. It limits how fast one address can guess codes, and takes that address from the
`X-Forwarded-For` header the proxy sets; without a proxy anyone could write that header themselves.

## Updating

Pull and restart as above. **Matches are only kept in memory, so an update ends those being played;** players are told.

A page and a server only play together when they have the same rules, that is the same `src/engine/` and `protocol.ts`. Pages opened from the
server always match. **The copy on GitHub Pages, and with it the Android app, updates by itself on every push.** After a push that changes the
rules it cannot play online until the server is updated too, and it says so. To have that happen by itself every night, add this
to the host's crontab, with the path to the compose folder:

```
0 4 * * * cd /path/to/caddy && docker compose pull -q stackable && docker compose up -d stackable
```

## Settings

| Variable | Default | |
| --- | --- | --- |
| `PORT` | 8080 | |
| `CREATE_KEY` | none | If set, making a match or a quick match takes this key; joining with a link does not. The browser remembers it |
| `MAX_ROOMS` | 50 | Rooms at once. When full, rooms that everyone has left make place |
| `PAGES_DIR` | `/app/dist` in the image, `dist` without | The built game |

## Without Docker

```sh
npm install
npm run build
npm run build:server
npm run serve
```

For development, run `npm run server` beside `npm run dev`. `npm run crowd -- --server localhost:8080 --games 9` plays whole matches at once
against a running server, and `npm run crowd -- --server localhost:8080 --join ABC234` brings a computer player into yours.
