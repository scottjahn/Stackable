/** Finding others on a server, and playing. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { BUILD } from '../game/online/build';
import { PHRASES, PLAYER_NAME_LENGTH, readCode, type Phrase } from '../game/online/protocol';
import { loadOnlineSettings, loadSeat, saveOnlineSettings } from '../game/online/seat';
import { askServer, inviteLink, readServer } from '../game/online/server';
import { openSession, type OnlineSnapshot, type Session } from '../game/online/session';
import { loadBests, saveBests } from '../game/saves';
import { storage, type ScreenProps } from './App';
import { GameScreen } from './GameScreen';
import { updateNow } from './install';
import { Choice, Page } from './Page';
import { Stepper } from './SetupPages';
import { play } from './sound';
import { ATTACKS, nth, time } from './words';

/** The folder this page is in. The game's own server serves both. */
const HERE = new URL('./', location.href.split('#')[0]).href;
type Found = 'asking' | 'yes' | 'none' | 'silent';

export function OnlinePage({ code, invitedTo, ...props }: ScreenProps & { code: string; invitedTo: string }) {
  const [typed, setTyped] = useState(() => loadOnlineSettings(storage).server);
  const [changing, setChanging] = useState(false);
  // A match to go back to comes first, then the server of an invitation, then the one that was typed in once.
  const server = loadSeat(storage)?.server ?? readServer(invitedTo) ?? readServer(typed) ?? HERE;
  const [found, setFound] = useState<Found>('asking');
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let old = false;
    setFound('asking');
    void askServer(server).then((answer) => {
      if (old) return;
      setFound(answer);
      // Somebody who was invited has nothing to type, next time either.
      if (answer === 'yes' && readServer(invitedTo) && !readServer(typed)) saveOnlineSettings({ ...loadOnlineSettings(storage), server: invitedTo }, storage);
    });
    return () => void (old = true);
  }, [server, tries]);
  if (found === 'yes' && !changing) return <Lobby key={server} server={server} code={code} changeServer={() => setChanging(true)} {...props} />;
  return (
    <Page title="Play online">
      {found === 'asking' ? <p>Looking for the game server…</p> : (
        <form className="card" onSubmit={(e) => {
          e.preventDefault();
          const address = String(new FormData(e.currentTarget).get('server')).trim();
          saveOnlineSettings({ ...loadOnlineSettings(storage), server: address }, storage);
          setTyped(address);
          setChanging(false);
          setTries(tries + 1);
        }}>
          <p>{changing ? 'Which server do you want to play on?' : found === 'silent' ? 'The game server does not answer. Check the address and your connection.' : server === HERE ? 'To play online, type in the address of a Stackable server. It is remembered.' : 'There is no Stackable server at that address.'}</p>
          <label className="name">Server address<input name="server" defaultValue={typed || invitedTo} placeholder="stackable.example.com" inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} /></label>
          <button className="go">Connect</button>
        </form>
      )}
    </Page>
  );
}

type LobbyProps = ScreenProps & { server: string; code: string; changeServer(): void };

function Lobby({ server, code, changeServer, ...props }: LobbyProps) {
  const [session] = useState(() => openSession({ server, build: BUILD, storage }));
  useEffect(() => {
    session.open();
    return () => session.close();
  }, [session]);
  const now = useSyncExternalStore(session.subscribe, session.getSnapshot);
  /** The match whose result was put away to go back to the room. */
  const [done, setDone] = useState(0);

  if (now.link === 'outdated') return <Page title="Play online"><p>This copy of the game and the server ({now.version}) have different versions. Update the game. If that does not help, the server has to be updated.</p><button className="go" onClick={() => void updateNow()}>Update</button></Page>;
  if (now.link === 'replaced') return <Page title="Play online"><p>This match was opened in another window.</p><button className="go" onClick={() => session.open()}>Play here instead</button></Page>;
  if (now.match && now.room && now.match.number !== done) return <OnlineGame session={session} now={now} settings={props.settings} toRoom={() => setDone(now.match!.number)} />;
  if (now.room) return <Waiting session={session} server={server} now={now} />;
  if (now.link !== 'on' || now.seated) return <Page title="Play online"><p>Connecting…</p>{now.notice && <p className="notice">{now.notice}</p>}{now.link === 'lost' && <button onClick={changeServer}>Another server</button>}</Page>;
  return <Entrance session={session} now={now} server={server} code={code} changeServer={changeServer} {...props} />;
}

function Entrance({ session, now, server, code, settings, change, changeServer }: LobbyProps & { session: Session; now: OnlineSnapshot }) {
  const [saved, setSaved] = useState(() => loadOnlineSettings(storage));
  const [typed, setTyped] = useState(code);
  const [seats, setSeats] = useState(2);
  const good = readCode(typed);
  const set = (part: Partial<typeof saved>) => {
    const next = { ...loadOnlineSettings(storage), ...part };
    setSaved(next);
    saveOnlineSettings(next, storage);
  };
  return (
    <Page title={code ? 'Join the match' : 'Play online'}>
      {now.notice && <p className="notice" role="alert">{now.notice}</p>}
      <div className="card">
        <label className="name">Your name<input value={saved.name} maxLength={PLAYER_NAME_LENGTH} placeholder="Optional" onChange={(e) => set({ name: e.target.value })} /></label>
      </div>
      <form className="card join" onSubmit={(e) => { e.preventDefault(); if (good) session.join(good, saved.name); }}>
        <label className="name">Invite code<input value={typed} maxLength={9} autoCapitalize="characters" autoCorrect="off" autoComplete="off" onChange={(e) => setTyped(e.target.value.toUpperCase())} /></label>
        <button className={code ? 'go' : ''} disabled={!good || now.asking}>Join</button>
      </form>
      {!code && (
        <div className="card">
          <h2>New match</h2>
          <Choice label="Rules" value={settings.attack} options={ATTACKS} onChange={(attack) => change({ attack })} />
          <Stepper label="Players, at most" value={seats} from={2} to={8} onChange={setSeats} />
          {now.needsKey && <label className="name">Key for making matches<input type="password" value={saved.createKey} autoComplete="off" onChange={(e) => set({ createKey: e.target.value })} /></label>}
          <button className="go" disabled={now.asking} onClick={() => session.create(saved.name, seats, settings.attack, saved.createKey)}>{seats === 2 ? 'Invite a friend' : 'Invite friends'}</button>
          <button disabled={now.asking} onClick={() => session.quickMatch(settings.attack, saved.createKey)}>Quick match with anyone</button>
        </div>
      )}
      {server !== HERE && <p className="quiet">On {new URL(server).host}. <button className="link" onClick={changeServer}>Change</button></p>}
    </Page>
  );
}

/** Everybody in the room, and what is left to do before the match. */
function Waiting({ session, server, now }: { session: Session; server: string; now: OnlineSnapshot }) {
  const room = now.room!;
  const [copied, setCopied] = useState(false);
  const link = inviteLink(server, room.code, HERE);
  const leave = () => { session.leave(); location.hash = 'online'; };
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ title: 'Stackable', text: 'Play Stackable with me!', url: link });
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Closed without sharing. The code is still there to read out.
    }
  };
  const me = room.guests[room.me];
  const here = room.guests.filter((guest) => guest.here).length;
  const mayStart = room.host === room.me && here >= 2;
  const seconds = useSeconds(now.startsAt);
  return (
    <Page title={room.kind === 'quick' ? 'Quick match' : 'Your match'} onBack={leave} actions={
      <>
        {!me.ready && <button className="go" onClick={() => session.ready()}>I am ready</button>}
        {mayStart && !room.playing && <button className={me.ready ? 'go' : ''} onClick={() => session.start()}>Start with {here} players</button>}
        <button onClick={leave}>Leave</button>
      </>
    }>
      {now.link !== 'on' && <p className="notice" role="status">Connection lost. Trying again…</p>}
      {now.notice && <p className="notice" role="alert">{now.notice}</p>}
      {room.kind === 'friend' && room.guests.length < room.seats && (
        <div className="card center">
          <p>Send the link, or read out the code:</p>
          <p className="code">{room.code}</p>
          <button className={here < 2 ? 'go' : ''} onClick={() => void share()}>{copied ? 'Link copied' : 'Send the invite'}</button>
        </div>
      )}
      <p role="status">
        {seconds !== null ? `Starts in ${seconds} s. Others can still come in.`
          : room.playing ? 'A match is on. You are in the next one.'
          : here < 2 ? (room.kind === 'quick' ? 'Looking for others. The match starts by itself.' : 'Nobody else is here yet.')
          : room.guests.every((guest) => guest.ready) ? (mayStart ? 'Start when you like, or wait for more.' : 'The host starts the match.') : 'Waiting until everybody is ready.'}
      </p>
      <ul className="guests">
        {room.guests.map((guest, n) => <li key={n} className={guest.here ? '' : 'away'}><b>{guest.name}{n === room.me ? ' (you)' : ''}</b><span>{!guest.here ? 'Not connected' : guest.ready ? 'Ready' : 'Not ready'}{n === room.host ? ', host' : ''}</span></li>)}
      </ul>
      <p className="quiet">{ATTACKS.find(({ id }) => id === room.attack)!.name} rules. {ATTACKS.find(({ id }) => id === room.attack)!.text}</p>
    </Page>
  );
}

function useSeconds(until: number | null): number | null {
  const [, tick] = useState(0);
  useEffect(() => {
    if (until === null) return;
    const timer = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? null : Math.max(0, Math.ceil((until - Date.now()) / 1000));
}

function OnlineGame({ session, now, settings, toRoom }: { session: Session; now: OnlineSnapshot; settings: ScreenProps['settings']; toRoom(): void }) {
  const match = now.match!;
  const room = now.room!;
  const [talking, setTalking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const counted = useRef(-1);
  const quit = () => { session.leave(); location.hash = ''; };
  const me = match.players[match.mine];
  const isOver = () => match.phase.name === 'over';
  const ready = room.guests[room.me]?.ready;
  const others = room.guests.filter((guest, n) => guest.here && n !== room.me);
  const willing = others.filter((guest) => guest.ready).length;
  const seconds = useSeconds(now.startsAt);
  const two = match.players.length === 2;

  const finish = () => {
    if (match.watching || counted.current === match.number) return;
    counted.current = match.number;
    const bests = loadBests(storage);
    bests.online.played++;
    if (me.place === 1) bests.online.won++;
    saveBests(bests, storage);
    play(me.place === 1 ? 'win' : 'lose');
  };
  const title = () => {
    const winner = match.players.find(({ place }) => place === 1);
    return match.watching ? `${winner?.name ?? 'Nobody'} wins` : me.place === 1 ? 'You win!' : two ? `${winner?.name ?? 'Your opponent'} wins` : `${nth(me.place ?? 0)} place`;
  };
  return (
    <GameScreen
      key={match.number}
      match={match}
      settings={settings}
      leave={() => setLeaving(true)}
      onPhase={(phase) => { if (phase.name === 'over') finish(); }}
      ending={() => isOver() ? (
        <>
          <h2>{title()}</h2>
          {!two && <ol className="places">{[...match.players].sort((a, b) => (a.place ?? 9) - (b.place ?? 9)).map((player, n) => <li key={n} className={player === me && !match.watching ? 'me' : ''}><b>{player.name}</b><span>{player.game.sent} rows sent</span></li>)}</ol>}
          {!match.watching && <dl className="result">
            <div><dt>Rows sent</dt><dd>{me.game.sent}</dd></div>
            <div><dt>Stacks</dt><dd>{me.game.stacks}</dd></div>
            <div><dt>Time</dt><dd>{time(Math.max(...match.players.map(({ game }) => game.step)))}</dd></div>
          </dl>}
          {!others.length ? <p>{two ? 'Your opponent has left.' : 'The others have left.'}</p>
            : seconds !== null ? <p>Starts in {seconds} s</p>
            : ready ? <p>Waiting for the others… ({willing} of {others.length} ready)</p>
            : willing > 0 && <p>{two ? `${others[0].name} wants to play again!` : `${willing} of ${others.length} want to play again.`}</p>}
          {!ready && others.length > 0 && <button className="go" autoFocus onClick={() => session.ready()}>Play again</button>}
          <button onClick={() => { session.ready(); toRoom(); }}>{room.kind === 'friend' ? 'Back to the room' : 'Wait for others'}</button>
          <button onClick={quit}>Leave</button>
        </>
      ) : match.watching ? <p>You are in the next match.</p> : <><h2>{nth(me.place ?? 0)} place</h2><p>Watching the others</p><button onClick={quit}>Leave</button></>}
      extra={
        <>
          {now.said && <p key={now.said.id} className={`said ${now.said.mine ? 'mine' : ''}`} role="status">{!now.said.mine && !two ? `${now.said.name}: ` : ''}{PHRASES[now.said.phrase]}</p>}
          {leaving && !isOver() && (
            <div className="cover" role="dialog" aria-label="Leave the match?">
              <h2>Leave the match?</h2><p>It goes on meanwhile, and leaving counts as losing.</p>
              <button className="go" autoFocus onClick={() => setLeaving(false)}>Play on</button><button onClick={quit}>Leave</button>
            </div>
          )}
          <button className="talk" aria-label="Say something" aria-expanded={talking} onClick={(e) => { e.currentTarget.blur(); setTalking(!talking); }}>…</button>
          {talking && (
            <div className="phrases">
              {(Object.keys(PHRASES) as Phrase[]).map((phrase) => <button key={phrase} onClick={() => { session.say(phrase); setTalking(false); }}>{PHRASES[phrase]}</button>)}
              <button onClick={() => { session.mute(!now.muted); setTalking(false); }}>{now.muted ? 'Listen to the others' : 'Mute the others'}</button>
            </div>
          )}
        </>
      }
    />
  );
}
