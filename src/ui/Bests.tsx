import { useState } from 'react';
import { loadBests, type Best, type Solo } from '../game/saves';
import { storage } from './App';
import { Page } from './Page';
import { MODES, time } from './words';

export function BestList({ mode, list }: { mode: Solo; list: Best[] }) {
  if (!list.length) return <p className="quiet">Nothing yet.</p>;
  return (
    <ol className="bests">
      {list.map(({ value, lines, when }) => (
        <li key={when}><b>{mode === 'sprint' ? time(value, true) : value.toLocaleString('en')}</b><span>{lines} lines</span><time>{new Date(when).toLocaleDateString()}</time></li>
      ))}
    </ol>
  );
}

export function Bests() {
  const [bests] = useState(() => loadBests(storage));
  const { wins, online } = bests;
  return (
    <Page title="Best results">
      {(Object.keys(MODES) as Solo[]).map((mode) => <section key={mode}><h2>{MODES[mode].name}</h2><BestList mode={mode} list={bests[mode]} /></section>)}
      <h2>Matches won</h2>
      <p>Against the computer: {wins.easy} on Easy, {wins.normal} on Normal, {wins.hard} on Hard.</p>
      <p>Online: {online.won} of {online.played}.</p>
      <p className="quiet">Results are kept on this device only.</p>
    </Page>
  );
}
