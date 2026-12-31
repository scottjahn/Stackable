/** A game on this device, from its start to its result. */
import { useEffect, useRef, useState } from 'react';
import { LocalMatch, type LocalSetup } from '../game/match';
import { addBest, loadBests, saveBests, savePaused, type Settings } from '../game/saves';
import { storage } from './App';
import { GameScreen } from './GameScreen';
import { play } from './sound';
import { MODES, nth, time } from './words';

export function LocalGame({ setup, settings }: { setup: LocalSetup; settings: Settings }) {
  const [match, setMatch] = useState(() => new LocalMatch(setup));
  const [place, setPlace] = useState<number | null>(null);
  const counted = useRef<LocalMatch | null>(null);
  const [me] = match.players;
  const { game } = me;
  const solo = setup.mode !== 'versus';

  const keep = () => {
    if (solo) savePaused(game.over || !game.step ? null : game, storage);
  };
  // Leaving in the middle keeps the game for later.
  useEffect(() => keep, [match]);

  const finish = () => {
    if (counted.current === match) return;
    counted.current = match;
    const bests = loadBests(storage);
    if (solo) {
      savePaused(null, storage);
      setPlace(addBest(bests, game, Date.now()));
    } else if (me.place === 1) bests.wins[setup.botLevel]++;
    saveBests(bests, storage);
    play((solo ? game.over === 'done' : me.place === 1) ? 'win' : 'lose');
  };
  const again = () => {
    savePaused(null, storage);
    setPlace(null);
    setMatch(new LocalMatch(setup.mode === 'versus' ? setup : { mode: setup.mode, level: game.setup.level }));
  };
  const leave = () => (location.hash = '');

  const title = () => !solo ? (me.place === 1 ? 'You win!' : match.players.length > 2 ? `${nth(me.place ?? 0)} place` : 'You are out') : game.over === 'done' ? (setup.mode === 'sprint' ? time(game.step, true) : 'Time!') : 'The end';
  return (
    <GameScreen
      match={match}
      settings={settings}
      leave={leave}
      onPhase={(phase) => {
        if (phase.name === 'over') finish();
        else if (phase.name === 'paused') keep();
      }}
      pausedActions={<><button onClick={again}>Start again</button><button onClick={leave}>{solo ? 'Leave, and go on later' : 'Leave'}</button></>}
      ending={() => (
        <>
          <h2>{title()}</h2>
          {place === 1 && <p className="record">Your best so far!</p>}
          {place !== null && place > 1 && <p className="record">Your {nth(place)} best</p>}
          <dl className="result">
            {solo && setup.mode !== 'sprint' && <div><dt>Points</dt><dd>{game.score.toLocaleString('en')}</dd></div>}
            {!solo && <div><dt>Rows sent</dt><dd>{game.sent}</dd></div>}
            <div><dt>Lines</dt><dd>{game.lines}</dd></div>
            <div><dt>Stacks</dt><dd>{game.stacks}</dd></div>
            <div><dt>Time</dt><dd>{time(game.step)}</dd></div>
          </dl>
          <button className="go" autoFocus onClick={again}>Play again</button>
          <a className="button" href={solo ? `#${setup.mode}` : '#versus'}>{solo ? `Back to ${MODES[setup.mode].name}` : 'Change opponents'}</a>
          <button onClick={leave}>Menu</button>
        </>
      )}
    />
  );
}
