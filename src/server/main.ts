/**
 * The game server. `npm run build` and `npm run build:server`, then `npm run serve`. Settings come from the environment;
 * see server/README.md.
 */
import { version } from '../../package.json';
import { BUILD } from '../game/online/build';
import { createApp } from './app';
import { Lobby } from './lobby';

const { env } = process;
const log = (message: string) => console.log(`${new Date().toISOString().slice(0, 19)} ${message}`);

/** A setting that is a number above 0. A typing mistake stops the server at once instead of causing trouble later. */
function numberFrom(name: string, usual: number): number {
  const value = Number(env[name] || usual);
  if (!(value > 0)) throw new Error(`${name} must be a number above 0, not "${env[name]}"`);
  return value;
}

const port = numberFrom('PORT', 8080);
const lobby = new Lobby({ build: BUILD, version, createKey: env.CREATE_KEY || undefined, maxRooms: numberFrom('MAX_ROOMS', 50), log });
const app = createApp({ lobby, pages: env.PAGES_DIR || 'dist', version, build: BUILD });
app.listen(port, () => log(`Stackable ${version} (rules ${BUILD}) on port ${port}`));

// Matches are only kept in memory, so they end here. Pages try to connect again and are then told.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    lobby.close();
    app.close();
    setTimeout(() => process.exit(0), 200);
  });
}
