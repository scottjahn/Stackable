import { useState } from 'react';
import { version } from '../../package.json';
import { loadSeat } from '../game/online/seat';
import { loadPaused } from '../game/saves';
import { storage } from './App';
import { install, takeUpdate, useInstall } from './install';
import { MODES } from './words';

export function Menu() {
  const [paused] = useState(() => loadPaused(storage));
  const [seated] = useState(() => loadSeat(storage) !== null);
  const offers = useInstall();
  return (
    <main className="menu">
      <header>
        <h1 aria-label="Stackable">{[...'STACKABLE'].map((letter, n) => <span key={n} data-n={n % 7}>{letter}</span>)}</h1>
      </header>
      <nav>
        {offers.update && <button className="mode special" onClick={takeUpdate}><b>Update the game</b><span>A new version is ready.</span></button>}
        {seated && <a className="mode special" href="#online"><b>Back to your online match</b><span>The others may be waiting.</span></a>}
        {paused && <a className="mode special" href="#play"><b>Go on with your {MODES[paused.setup.mode as 'marathon'].name}</b><span>{paused.score.toLocaleString('en')} points, {paused.lines} lines</span></a>}
        <a className="mode" href="#marathon"><b>{MODES.marathon.name}</b><span>{MODES.marathon.text}</span></a>
        <div className="pair">
          <a className="mode" href="#sprint"><b>Sprint</b><span>40 lines, fast.</span></a>
          <a className="mode" href="#ultra"><b>Ultra</b><span>Two minutes.</span></a>
        </div>
        <a className="mode" href="#versus"><b>Against the computer</b><span>One opponent, or up to seven.</span></a>
        <a className="mode online" href="#online"><b>Play online</b><span>Two to eight players. Send them your blocks.</span></a>
      </nav>
      <footer>
        <a href="#best">Best results</a>
        <a href="#settings">Settings</a>
        <a href="#help">How to play</a>
        {offers.install && <button onClick={install}>Install</button>}
        <small>{version}</small>
      </footer>
    </main>
  );
}
