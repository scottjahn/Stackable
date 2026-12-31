import { ACTIONS, type Settings } from '../game/saves';
import { Page } from './Page';
import { ACTION_NAMES, keyName } from './SettingsPage';

export function Help({ settings }: { settings: Settings }) {
  return (
    <Page title="How to play">
      <p>Pieces fall. Turn and move them so that they fill whole rows, and those rows disappear. The game ends when the stack reaches the top.</p>
      <p>Four rows at once are a <b>Stack</b>. That is worth the most, and only the long piece can do it.</p>
      <h2>By touch</h2>
      <ul>
        <li><b>Drag</b> left or right to move.</li>
        <li><b>Tap</b> to turn right. Tap with a second finger to turn left.</li>
        <li><b>Drag down</b> to fall faster. <b>Flick down</b> to drop.</li>
        <li><b>Flick up,</b> or tap the box at the top left, to hold.</li>
      </ul>
      <p>Prefer buttons? Switch them on in the <a href="#settings">settings</a>.</p>
      <h2>By keyboard</h2>
      <dl className="help-keys">{ACTIONS.map((action) => <div key={action}><dt>{ACTION_NAMES[action]}</dt><dd>{settings.keys[action].map(keyName).join(' or ') || 'None'}</dd></div>)}</dl>
      <p>A gamepad works too.</p>
      <h2>Hold</h2>
      <p>Puts the piece aside for later, or swaps it with the one you put there. Once for each piece.</p>
      <h2>Against others</h2>
      <ul>
        <li>Everybody gets the same pieces. The last one standing wins.</li>
        <li><b>A Stack sends 4 rows of blocks</b> to an opponent, with one gap in them. With modern rules, smaller clears send some too.</li>
        <li>The bar beside your board shows rows on their way: <b>orange</b> is a warning, <b>red</b> comes in with your next piece that clears nothing.</li>
        <li>Your own Stack first takes away rows that are on their way to you.</li>
        <li>With three or more players, tap a board to send your blocks there. Otherwise they go to whoever was sent the least so far.</li>
        <li>It gets faster every 30 seconds. After eight minutes, the floor rises as well.</li>
      </ul>
      <h2>T-spins</h2>
      <p>Turn a T into a slot that it could not have fallen into, and it is worth much more.</p>
    </Page>
  );
}
