/** Which screen is open. The address says so, so the back button works. */
import { useEffect, useState } from 'react';
import type { LocalSetup } from '../game/match';
import { browserStorage, loadPaused, loadSettings, saveSettings, type Settings } from '../game/saves';
import { Bests } from './Bests';
import { Help } from './Help';
import { LocalGame } from './LocalGame';
import { Menu } from './Menu';
import { OnlinePage } from './OnlinePage';
import { SettingsPage } from './SettingsPage';
import { SoloPage, VersusPage } from './SetupPages';
import { setVolumes } from './sound';

export const storage = browserStorage();

export interface ScreenProps {
  settings: Settings;
  change(part: Partial<Settings>): void;
}

export function App() {
  const [hash, setHash] = useState(location.hash);
  const [settings, setSettings] = useState(() => loadSettings(storage));
  /** What is being played on this device. A page opened again in the middle of it goes on with what was kept. */
  const [setup, setSetup] = useState<LocalSetup | null>(null);
  useEffect(() => {
    const follow = () => setHash(location.hash);
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);
  useEffect(() => {
    saveSettings(settings, storage);
    setVolumes(settings);
  }, [settings]);
  const [screen, code, server] = hash.replace(/^#/, '').split('/');
  // Only when the screen changes: a game that was just chosen is there before its address is.
  useEffect(() => {
    if (screen !== 'play') return setSetup(null);
    if (setup) return;
    const game = loadPaused(storage);
    if (game) setSetup({ mode: game.setup.mode as 'marathon', goOn: game });
    else location.replace('#');
  }, [screen]);

  const props: ScreenProps = { settings, change: (part) => setSettings((before) => ({ ...before, ...part })) };
  const start = (wanted: LocalSetup) => {
    setSetup(wanted);
    location.hash = 'play';
  };
  switch (screen) {
    case 'marathon':
    case 'sprint':
    case 'ultra':
      return <SoloPage key={screen} mode={screen} start={start} />;
    case 'versus':
      return <VersusPage {...props} start={start} />;
    case 'online':
    case 'join':
      return <OnlinePage key={hash} {...props} code={screen === 'join' ? (code ?? '') : ''} invitedTo={server ? decodeURIComponent(server) : ''} />;
    case 'best':
      return <Bests />;
    case 'settings':
      return <SettingsPage {...props} />;
    case 'help':
      return <Help settings={settings} />;
    case 'play':
      return setup && <LocalGame setup={setup} settings={settings} />;
    default:
      return <Menu />;
  }
}
