/** The screen on which every match is played, alone, against the computer or online. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { comingRows, HEIGHT, SPRINT_LINES, ULTRA_STEPS, WIDTH, type GameEvent } from '../engine';
import { Hands } from '../game/hands';
import type { Match, Phase } from '../game/match';
import type { Action, Settings } from '../game/saves';
import { act, control } from './controls';
import { drawBoard, drawMeter, drawPiece, Effects, sizeCanvas } from './draw';
import { layoutFor } from './layout';
import { buzz, hear, music, play } from './sound';
import { time } from './words';

export interface GameScreenProps {
  match: Match;
  settings: Settings;
  /** What to show when it is over, or when this player is out and the others play on. Asked for then, since a match changes by itself. */
  ending(): ReactNode;
  /** While paused, under "Go on". */
  pausedActions?: ReactNode;
  extra?: ReactNode;
  leave(): void;
  /** Hears of every change of phase. */
  onPhase?(phase: Phase): void;
}

const BUTTONS: [Action, string, string][] = [['left', '◀', 'Left'], ['soft', '▼', 'Down'], ['right', '▶', 'Right'], ['hold', 'Hold', 'Hold'], ['counter', '↺', 'Turn left'], ['clockwise', '↻', 'Turn right'], ['hard', '⤓', 'Drop']];
const same = (a: Phase, b: Phase) => a.name === b.name && (!('seconds' in a) || a.seconds === (b as typeof a).seconds) && (a.name !== 'waiting' || a.who === (b as typeof a).who);

export function GameScreen({ match, settings, ending, pausedActions, extra, leave, onPhase }: GameScreenProps) {
  const surface = useRef<HTMLElement>(null);
  const board = useRef<HTMLCanvasElement>(null);
  const holdBox = useRef<HTMLCanvasElement>(null);
  const nextBox = useRef<HTMLCanvasElement>(null);
  const rivalBoxes = useRef(new Map<number, HTMLCanvasElement>());
  const numbers = useRef<HTMLDListElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [phase, setPhase] = useState<Phase>(match.phase);
  /** Who is out, who is away and who was picked: what the names around the boards show. */
  const [, setStanding] = useState('');
  const hands = useMemo(() => new Hands(settings.delay, settings.repeat), [match]);
  const others = match.players.flatMap((_, n) => (n === match.mine ? [] : [n]));
  const { setup } = match.players[match.mine].game;
  const layout = useMemo(() => layoutFor(size.width, size.height, others.length, settings.buttons), [size, others.length, settings.buttons]);
  const { cell, side, meter } = layout;
  const live = useRef({ layout, settings, onPhase });
  live.current = { layout, settings, onPhase };

  useLayoutEffect(() => {
    const look = () => setSize({ width: surface.current!.clientWidth, height: surface.current!.clientHeight });
    const watcher = new ResizeObserver(look);
    watcher.observe(surface.current!);
    look();
    return () => watcher.disconnect();
  }, []);

  const pause = () => (match.phase.name === 'paused' ? match.resume?.() : match.pause?.());

  useEffect(() => {
    const effects = new Effects(settings.calm);
    const controls = control(hands, settings, surface.current!, () => live.current.layout.cell, pause);
    let last = performance.now();
    let shown: Phase = match.phase;
    let standing = '';
    let frame = 0;
    let loud = false;
    let lock: WakeLockSentinel | null = null;
    const awake = () => void navigator.wakeLock?.request('screen').then((got) => (lock = got), () => {});
    awake();

    const react = (player: number, event: GameEvent) => {
      if (player === match.mine) {
        effects.hear(event);
        hear(event);
      }
    };
    const paint = (now: number) => {
      frame = requestAnimationFrame(paint);
      const ms = now - last;
      last = now;
      controls.poll();
      for (const { player, event } of match.frame(ms, hands)) react(player, event);

      const { phase: next } = match;
      if (!same(shown, next)) {
        if (next.name === 'ready') play('count');
        if (next.name === 'playing') play('go');
        if (next.name === 'waiting' && shown.name !== 'waiting') buzz(40);
        shown = next;
        setPhase(next);
        live.current.onPhase?.(next);
      }
      const { game } = match.players[match.mine];
      const wanted = next.name === 'playing' && !game.over;
      if (wanted !== loud) music((loud = wanted), 1);
      if (loud) music(true, 1 + Math.min(12, game.level - 1) * 0.025);

      const now_ = match.players.map(({ alive, away, place, target }) => `${alive}${away}${place}${target}`).join();
      if (now_ !== standing) setStanding((standing = now_));
      draw(ms);
    };
    const draw = (ms: number) => {
      const { layout: { cell, side, meter, rivals }, settings } = live.current;
      if (!board.current || cell <= 0) return;
      const { game, alive } = match.players[match.mine];
      const paused = match.phase.name === 'paused';
      let c = sizeCanvas(board.current, cell * WIDTH + meter, cell * HEIGHT);
      const jolt = effects.shake(cell, ms);
      c.translate(0, jolt);
      // Nobody gets to think about a stack for as long as they like.
      if (!paused) {
        drawBoard(c, game, { cell, ghost: settings.ghost && alive, out: !alive || game.over === 'out', grid: true });
        if (meter) drawMeter(c, game, cell * WIDTH + 2, meter - 2, cell);
        effects.draw(c, cell, ms);
      }
      const boxCell = side / 5.2;
      c = sizeCanvas(holdBox.current!, side, boxCell * 3);
      if (game.hold !== null && !paused) drawPiece(c, game.hold, 0, 0, side, boxCell * 3, boxCell, game.held);
      const count = 5;
      const tall = Math.min(boxCell * 3, (cell * HEIGHT - 90) / count);
      c = sizeCanvas(nextBox.current!, side, tall * count);
      if (!paused) game.next.slice(0, count).forEach((piece, n) => drawPiece(c, piece, 0, n * tall, side, tall, n ? boxCell * 0.82 : boxCell));
      for (const [n, canvas] of rivalBoxes.current) {
        const other = match.players[n];
        if (!other || !rivals) continue;
        c = sizeCanvas(canvas, rivals.cell * WIDTH + 3, rivals.cell * HEIGHT);
        drawBoard(c, other.game, { cell: rivals.cell, out: !other.alive });
        drawMeter(c, other.game, rivals.cell * WIDTH + 1, 2, rivals.cell);
      }
      const { mode } = game.setup;
      const facts: Record<string, string> = {
        score: game.score.toLocaleString('en'), level: String(game.level), lines: mode === 'sprint' ? String(Math.max(0, SPRINT_LINES - game.lines)) : String(game.lines),
        time: mode === 'ultra' ? time(Math.max(0, ULTRA_STEPS - game.step)) : time(game.step), sent: String(game.sent), coming: String(comingRows(game)),
      };
      for (const element of numbers.current!.querySelectorAll<HTMLElement>('[data-fact]')) {
        const text = facts[element.dataset.fact!];
        if (element.textContent !== text) element.textContent = text;
      }
    };
    frame = requestAnimationFrame(paint);

    const hidden = () => {
      if (!document.hidden) return awake();
      hands.letGo();
      match.pause?.();
      // Nothing is painted any more, but a game to go back to has to be kept now.
      live.current.onPhase?.(match.phase);
    };
    document.addEventListener('visibilitychange', hidden);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', hidden);
      controls.stop();
      music(false);
      void lock?.release();
    };
  }, [match]);

  const me = match.players[match.mine];
  const over = phase.name === 'over';
  const watching = !over && !me.alive;
  const boardStyle = { width: cell * WIDTH + meter, height: cell * HEIGHT };
  const facts = { marathon: ['score', 'level', 'lines'], sprint: ['time', 'lines'], ultra: ['time', 'score', 'lines'], versus: ['time', 'level', 'sent'] }[setup.mode];
  const names: Record<string, string> = { score: 'Score', level: 'Level', lines: setup.mode === 'sprint' ? 'Lines left' : 'Lines', time: 'Time', sent: 'Rows sent' };

  const rivals = layout.rivals && (
    <div className={`rivals ${layout.rivals.where}`} style={{ gridTemplateColumns: `repeat(${layout.rivals.columns}, max-content)` }}>
      {others.map((n) => {
        const { name, alive, away, place } = match.players[n];
        const picked = me.target === n;
        const what = place && !alive ? `${name}, out` : away ? `${name}, away` : name;
        const inside = (
          <>
            <canvas ref={(canvas) => void (canvas ? rivalBoxes.current.set(n, canvas) : rivalBoxes.current.delete(n))} aria-hidden />
            <span style={{ maxWidth: layout.rivals!.cell * WIDTH + 3 }}>{alive ? name : place ? `#${place}` : name}</span>
          </>
        );
        return others.length > 1
          ? <button key={n} className={`rival ${alive ? '' : 'out'}`} aria-pressed={picked} aria-label={`Send blocks to ${what}`} disabled={!alive || !me.alive || over} onClick={(e) => { match.pick(picked ? null : n); e.currentTarget.blur(); }}>{inside}</button>
          : <div key={n} className={`rival ${alive ? '' : 'out'}`} role="img" aria-label={what}>{inside}</div>;
      })}
    </div>
  );

  return (
    <main className={`game ${layout.wide ? 'wide' : 'tall'}`} ref={surface}>
      {layout.rivals?.where === 'top' && rivals}
      <div className="table">
        <div className="side" style={{ width: layout.left }}>
          <button className="box hold" style={{ width: side }} aria-label="Hold" onPointerDown={(e) => { e.preventDefault(); hands.tap('hold'); }}><small>Hold</small><canvas ref={holdBox} /></button>
          <dl ref={numbers}>{facts.map((fact) => <div key={fact}><dt>{names[fact]}</dt><dd data-fact={fact} /></div>)}</dl>
          {layout.rivals?.where === 'left' && rivals}
        </div>
        <div className="board" style={boardStyle}>
          <canvas ref={board} role="img" aria-label="Your board" />
          {phase.name === 'ready' && <p className="count" key={phase.seconds}>{phase.seconds}</p>}
        </div>
        <div className="side" style={{ width: side }}>
          <button className="pause" aria-label={match.pause ? 'Pause' : 'Leave'} onClick={(e) => { e.currentTarget.blur(); if (match.pause) pause(); else leave(); }}>{match.pause ? 'II' : '✕'}</button>
          <div className="box"><small>Next</small><canvas ref={nextBox} /></div>
        </div>
        {layout.rivals?.where === 'right' && rivals}
      </div>
      {layout.buttons > 0 && (
        <div className="buttons">
          {BUTTONS.map(([action, sign, name]) => (
            <button key={action} className={action} aria-label={name}
              onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); act(hands, action, true, pause); }}
              onPointerUp={() => act(hands, action, false, pause)} onPointerCancel={() => act(hands, action, false, pause)}>{sign}</button>
          ))}
        </div>
      )}
      {phase.name === 'waiting' && <div className="cover soft" role="status"><h2>{phase.who === 'the connection' ? 'Connection lost' : `Waiting for ${phase.who}`}</h2><p>{phase.seconds ? `The match goes on in ${phase.seconds} s at the latest.` : 'Trying again…'}</p></div>}
      {phase.name === 'paused' && (
        <div className="cover" role="dialog" aria-label="Paused">
          <h2>Paused</h2>
          <button className="go" autoFocus onClick={() => match.resume?.()}>Go on</button>
          {pausedActions}
        </div>
      )}
      {(over || watching) && <div className={`cover ${watching ? 'low' : ''}`} role="dialog" aria-label={over ? 'The end' : 'You are out'}>{ending()}</div>}
      {extra}
    </main>
  );
}
