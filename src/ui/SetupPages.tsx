/** What to choose before a game on this device. */
import { useState } from 'react';
import type { LocalSetup } from '../game/match';
import { loadBests, type BotLevel, type Solo } from '../game/saves';
import { storage, type ScreenProps } from './App';
import { BestList } from './Bests';
import { Choice, Page } from './Page';
import { ATTACKS, MODES } from './words';

export function SoloPage({ mode, start }: { mode: Solo; start(setup: LocalSetup): void }) {
  const [level, setLevel] = useState(1);
  const [bests] = useState(() => loadBests(storage));
  return (
    <Page title={MODES[mode].name} actions={<button className="go" onClick={() => start({ mode, level })}>Start</button>}>
      <p>{MODES[mode].text}</p>
      {mode === 'marathon' && <Stepper label="First level" value={level} from={1} to={15} onChange={setLevel} />}
      <h2>Your best</h2>
      <BestList mode={mode} list={bests[mode]} />
    </Page>
  );
}

export function Stepper({ label, value, from, to, onChange }: { label: string; value: number; from: number; to: number; onChange(value: number): void }) {
  return (
    <div className="stepper" role="group" aria-label={label}>
      <span>{label}</span>
      <button aria-label="Less" disabled={value <= from} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button aria-label="More" disabled={value >= to} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

export const BOTS: { id: BotLevel; name: string; text: string }[] = [
  { id: 'easy', name: 'Easy', text: 'Slow, and makes mistakes.' },
  { id: 'normal', name: 'Normal', text: 'Steady. Builds for four at once.' },
  { id: 'hard', name: 'Hard', text: 'Fast, and thinks ahead.' },
];

export function VersusPage({ settings, change, start }: ScreenProps & { start(setup: LocalSetup): void }) {
  const { bots, botLevel, attack } = settings;
  const [{ wins }] = useState(() => loadBests(storage));
  return (
    <Page title="Against the computer" actions={<button className="go" onClick={() => start({ mode: 'versus', bots, botLevel, attack })}>Start</button>}>
      <Stepper label="Opponents" value={bots} from={1} to={7} onChange={(value) => change({ bots: value })} />
      <Choice label="Level" value={botLevel} options={BOTS.map((bot) => ({ ...bot, text: `${bot.text}${wins[bot.id] ? ` Won ${wins[bot.id]}.` : ''}` }))} onChange={(value) => change({ botLevel: value })} />
      <Choice label="Rules" value={attack} options={ATTACKS} onChange={(value) => change({ attack: value })} />
    </Page>
  );
}
