import { useEffect, useState } from 'react';
import { ACTIONS, USUAL, type Action, type Settings } from '../game/saves';
import type { ScreenProps } from './App';
import { Page } from './Page';
import { buzz, play } from './sound';

export const ACTION_NAMES: Record<Action, string> = { left: 'Left', right: 'Right', soft: 'Down', hard: 'Drop', clockwise: 'Turn right', counter: 'Turn left', hold: 'Hold', pause: 'Pause' };
const SIGNS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Escape: 'Esc', ControlLeft: 'Left Ctrl', ControlRight: 'Right Ctrl', ShiftLeft: 'Left Shift', ShiftRight: 'Right Shift' };
export const keyName = (code: string): string => SIGNS[code] ?? code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num ');

export function SettingsPage({ settings, change }: ScreenProps) {
  const [asking, setAsking] = useState<Action | null>(null);
  useEffect(() => {
    if (!asking) return;
    const hear = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const { code } = event;
      // A key does one thing only, so whatever had it before loses it. The old keys of this action make way for the new one.
      const keys = Object.fromEntries(ACTIONS.map((action) => [action, action === asking ? [code] : settings.keys[action].filter((other) => other !== code)])) as Settings['keys'];
      change({ keys });
      setAsking(null);
    };
    window.addEventListener('keydown', hear, { capture: true, once: true });
    return () => window.removeEventListener('keydown', hear, { capture: true });
  }, [asking, settings.keys]);

  const slider = (key: 'sound' | 'music' | 'delay' | 'repeat', label: string, max: number, step: number, words: (value: number) => string, min = 0) => (
    <label className="slider"><span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={settings[key]} onChange={(e) => change({ [key]: Number(e.target.value) })} onPointerUp={() => key === 'sound' && play('clear')} />
      <output>{words(settings[key])}</output></label>
  );
  const toggle = (key: 'vibration' | 'buttons' | 'ghost' | 'calm', label: string, text: string) => (
    <label className="toggle"><input type="checkbox" checked={settings[key]} onChange={(e) => { change({ [key]: e.target.checked }); if (key === 'vibration' && e.target.checked) buzz(40); }} /><span><b>{label}</b><small>{text}</small></span></label>
  );
  const percent = (value: number) => (value ? `${Math.round(value * 100)}%` : 'Off');
  return (
    <Page title="Settings">
      <section className="card">
        {slider('sound', 'Sounds', 1, 0.1, percent)}
        {slider('music', 'Music', 1, 0.1, percent)}
        {toggle('vibration', 'Vibration', 'On phones that can.')}
      </section>
      <section className="card">
        {toggle('buttons', 'Buttons on the screen', 'Instead of dragging and tapping. Both work.')}
        {toggle('ghost', 'Show where the piece will land', 'An outline at the bottom.')}
        {toggle('calm', 'Less movement', 'No shaking and no flying bits.')}
      </section>
      <section className="card">
        <h2>Keyboard</h2>
        {slider('delay', 'A held key repeats after', 400, 10, (ms) => `${ms} ms`, 50)}
        {slider('repeat', 'Then every', 150, 1, (ms) => (ms < 2 ? 'At once' : `${ms} ms`))}
        <ul className="keys">
          {ACTIONS.map((action) => (
            <li key={action}><span>{ACTION_NAMES[action]}</span><button aria-label={`Change the key for ${ACTION_NAMES[action]}`} onClick={() => setAsking(action)}>{asking === action ? 'Press a key…' : settings.keys[action].map(keyName).join(' or ') || 'None'}</button></li>
          ))}
        </ul>
        <button onClick={() => change({ keys: structuredClone(USUAL.keys), delay: USUAL.delay, repeat: USUAL.repeat })}>Usual keys</button>
      </section>
    </Page>
  );
}
