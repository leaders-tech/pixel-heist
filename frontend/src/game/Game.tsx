// Game shell and room connection. Edit for new game modes. Copy dialog patterns for future settings.
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowLeft,
  Check,
  Copy,
  Eye,
  HelpCircle,
  Layers,
  Play,
  Plus,
  RotateCcw,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  X,
  LogIn,
  Scan,
  ChevronRight,
} from "lucide-react";
import { getWsUrl } from "../shared/api";
import { Editor } from "./Editor";
import { Poster } from "./Artwork";
import type { State, Level, Placed } from "./types";

const descriptions = {
  easy: "Move the pieces. Sizes and colours are set.",
  medium: "Move, resize and recolour all five pieces.",
  hard: "Find the five pieces among decoys, then rebuild.",
};
type Mode = "solo" | "host" | "join" | "help" | "exit";
type Match = State & { until: number };
let audio: AudioContext | undefined;
function tone(frequency: number) {
  if (!audio || audio.state !== "running") return;
  const gain = audio.createGain(),
    oscillator = audio.createOscillator();
  oscillator.connect(gain).connect(audio.destination);
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.055, audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.22);
  oscillator.start();
  oscillator.stop(audio.currentTime + 0.23);
}
function Timer({ match, sound }: { match: Match; sound: boolean }) {
  const [now, setNow] = useState(() => performance.now());
  const seconds = Math.max(0, Math.ceil((match.until - now) / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(performance.now()), 50);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (sound && seconds <= 3 && seconds > 0) tone(440);
  }, [seconds, sound]);
  return match.phase === "countdown" ? (
    <div className="count" key={seconds}>
      {seconds || "Go"}
    </div>
  ) : (
    <strong className={seconds <= 5 ? "timer urgent" : "timer"}>00:{String(seconds).padStart(2, "0")}</strong>
  );
}
function Results({ match, ready, leave }: { match: Match; ready: () => void; leave: () => void }) {
  const [opacity, setOpacity] = useState(0);
  const totals = match.scores.map((scores) => Number(scores.reduce((a, b) => a + b, 0).toFixed(1)));
  const last = match.number === match.rounds;
  const solo = !match.code;
  const mine = match.me;
  const { reports, winner, timed, elapsed } = match.results;
  const outcome = winner === null ? "Draw" : winner === mine ? "You win" : "Opponent wins";
  const gone = match.online.includes(false);
  return (
    <section className="center results">
      <div className="eyebrow">{solo ? "Solo practice" : last ? "Final score" : "Round " + match.number + " of " + match.rounds}</div>
      <h2>{solo ? totals[0] + "% match" : outcome}</h2>
      {!solo && (
        <p>
          Match total · You {totals[mine]} &nbsp; / &nbsp; Opponent {totals[1 - mine]}
        </p>
      )}
      {timed && (
        <p>
          Time tiebreak · You {(elapsed[mine] / 1000).toFixed(3)}s / Opponent {(elapsed[1 - mine] / 1000).toFixed(3)}s
        </p>
      )}
      <div className="comparisons">
        {match.boards.map((board, i) => (
          <div key={i}>
            <strong>
              {i === mine ? "Your poster" : "Opponent"} · {match.scores[i].at(-1)}%
            </strong>
            <Poster pieces={board} palette={match.palette} overlay={match.target} opacity={opacity} />
            <div className="accuracy">
              <b>
                Rank {reports[i].rank} · {match.level}
              </b>
              {Object.entries(reports[i].metrics).map(([name, value]) => (
                <div key={name}>
                  <span>{name}</span>
                  <progress aria-label={name} value={value} max={100} />
                  <span>{value}%</span>
                </div>
              ))}
            </div>
          </div>
        ))}
        {solo && (
          <div>
            <strong>Original</strong>
            <Poster pieces={match.target} palette={match.palette} />
          </div>
        )}
      </div>
      <label className="overlay">
        <button onClick={() => setOpacity(opacity ? 0 : 50)}>
          <Layers size={17} />
          {opacity ? "Hide original" : "Show original"}
        </button>
        <input aria-label="Original opacity" type="range" min="0" max="100" value={opacity} onChange={(e) => setOpacity(+e.target.value)} />
        {opacity}%
      </label>
      {gone ? <p>Your opponent left the room.</p> : null}
      <div className="buttons">
        <button className="secondary" onClick={leave}>
          Main menu
        </button>
        {!gone && (
          <button className="primary" disabled={match.ready[mine]} onClick={ready}>
            {match.ready[mine] ? (
              "Waiting for opponent…"
            ) : last ? (
              <>
                <RotateCcw />
                {solo ? "Play again" : "Rematch"}
              </>
            ) : (
              <>
                Next round <ArrowRight />
              </>
            )}
          </button>
        )}
      </div>
    </section>
  );
}

export function Game() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [level, setLevel] = useState<Level>("medium");
  const [rounds, setRounds] = useState(3);
  const [code, setCode] = useState("");
  const [sound, setSound] = useState(localStorage.getItem("audio") !== "off");

  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [match, setMatch] = useState<Match | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const soundOn = useRef(sound);
  const lastPhase = useRef("");
  const offline = "Could not reach the server. Please try again.";
  function open(next: Mode | null) {
    setMode(next);
    setError("");
  }
  function leave() {
    const old = socket.current;
    socket.current = null;
    old?.close();
    setMatch(null);
    setBusy(false);
    open(null);
    setCopied(false);
    lastPhase.current = "";
  }
  useEffect(
    () => () => {
      const old = socket.current;
      socket.current = null;
      old?.close();
    },
    [],
  );
  useEffect(() => {
    if (mode) dialog.current?.showModal();
    else dialog.current?.close();
  }, [mode]);
  function send(data: object) {
    if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(data));
  }
  function connect() {
    if (!navigator.onLine) {
      setError(offline);
      return;
    }
    setError("");
    setBusy(true);
    const ws = new WebSocket(getWsUrl() + "/game");
    socket.current = ws;
    const timeout = setTimeout(() => {
      if (ws.readyState === WebSocket.CONNECTING) ws.close();
    }, 9000);
    ws.onopen = () => {
      clearTimeout(timeout);
      ws.send(JSON.stringify({ action: mode, level, rounds, code }));
    };
    ws.onmessage = (e) => {
      if (socket.current !== ws) return;
      const data = JSON.parse(e.data);
      setBusy(false);
      if (data.error) {
        leave();
        setMode(mode);
        setError(data.error);
        return;
      }
      const state: State = data;
      if (state.phase !== lastPhase.current && soundOn.current) tone(state.phase === "result" ? 880 : 660);
      lastPhase.current = state.phase;
      setMode((current) => (current === "exit" ? current : null));
      setMatch({ ...state, until: performance.now() + state.remaining * 1000 });
      if (state.phase === "result" && !state.code) {
        const score = state.scores[0][0];
        if (score > Number(localStorage.getItem("weighted-" + state.level) ?? -1)) {
          localStorage.setItem("weighted-" + state.level, String(score));
        }
      }
    };
    ws.onclose = () => {
      clearTimeout(timeout);
      if (socket.current !== ws) return;
      leave();
      setError(offline);
    };
  }
  function submit(board: Placed[], lock: boolean) {
    send({ action: lock ? "lock" : "edit", board, round: match?.number });
  }
  const ready = () => send({ action: "ready" });
  const active = match?.phase === "preview" || match?.phase === "build";
  const me = match?.me ?? 0;
  const waiting = match?.ready[me];
  const levelOptions = Object.keys(descriptions) as Level[];
  return (
    <div
      className="game"
      onPointerDown={() => {
        if (!audio && window.AudioContext) audio = new AudioContext();
        if (audio?.state === "suspended") void audio.resume();
      }}
    >
      <header>
        <div className="nav">
          <button className="brand" aria-label="Pixel Heist home" onClick={() => (match ? open("exit") : open(null))}>
            <img src="/icon.svg" alt="" />
            Pixel Heist
          </button>
          <div className="navigation">
            {!match && (
              <>
                <button className="help" onClick={() => open("help")}>
                  <HelpCircle />
                  How to play
                </button>
                <span className="divider" />
              </>
            )}
            <button
              className="icon"
              title={sound ? "Mute sound" : "Enable sound"}
              aria-label={sound ? "Mute sound" : "Enable sound"}
              onClick={() => {
                soundOn.current = !sound;
                setSound(!sound);
                localStorage.setItem("audio", sound ? "off" : "on");
                if (!sound) tone(600);
              }}
            >
              {sound ? <Volume2 /> : <VolumeX />}
            </button>
            {match && (
              <button className="help" onClick={() => open("exit")}>
                <X />
                Leave
              </button>
            )}
          </div>
        </div>
      </header>
      {!match ? (
        <main className="home">
          <section className="hero">
            <div className="intro">
              <div className="kicker">
                <i />
                Visual memory game
              </div>
              <h1>
                PIXEL
                <br />
                <span>HEIST</span>
              </h1>
              <p>
                Five seconds to memorize a poster.
                <br />
                Thirty seconds to rebuild it from memory.
              </p>
              <div className="buttons">
                <button className="primary" onClick={() => open("solo")}>
                  <Play fill="currentColor" />
                  Solo Practice
                </button>
                <button className="secondary" onClick={() => open("host")}>
                  <Users />
                  Multiplayer
                </button>
              </div>
              <div className="best">
                <Trophy />
                Personal bests{" "}
                <strong>
                  {levelOptions
                    .map((l) => {
                      const value = localStorage.getItem("weighted-" + l);
                      return l + " " + (value === null ? "—" : value + "%");
                    })
                    .join(" · ")}
                </strong>
              </div>
              {error && !mode && <p role="alert">{error}</p>}
            </div>
            <div className="illustration">
              <img src="/cube.webp" alt="" fetchPriority="high" />
            </div>
          </section>
        </main>
      ) : (
        <main className="session" key={match.phase}>
          {match.phase === "lobby" && (
            <section className="panel center lobby">
              <div className="eyebrow">Private room</div>
              <h2>{match.ready.length === 2 ? "Room full" : "Invite a friend"}</h2>
              <p>Share this code with your opponent.</p>
              <button
                className="code"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(match.code);
                    setCopied(true);
                  } catch {
                    setError("Select the code and copy it manually.");
                  }
                }}
              >
                <span>{match.code}</span>
                {copied ? <Check /> : <Copy />}
              </button>
              <p className="caps">
                {match.level} · {match.rounds} {match.rounds === 1 ? "round" : "rounds"}
              </p>
              {[0, 1].map((i) => (
                <div key={i} className="row player">
                  <strong>{i === me ? "You" : i === 0 ? "Host" : "Opponent"}</strong>
                  <span>{match.ready[i] ? "Ready" : match.ready[i] === false ? "Joined" : "Waiting to join…"}</span>
                </div>
              ))}
              <button className="primary full" disabled={waiting} onClick={ready}>
                {waiting ? "Waiting for opponent…" : "Ready"}
                <Check />
              </button>
            </section>
          )}
          {match.phase === "countdown" && (
            <section className="center">
              <div className="eyebrow">
                Round {match.number} of {match.rounds}
              </div>
              <h2>Get ready</h2>
              <Timer match={match} sound={sound} />
              <p>You'll have 5 seconds to memorize the poster.</p>
            </section>
          )}
          {active && (
            <section className="stage">
              <div className="status">
                <div className="caps">
                  {match.code ? `Round ${match.number} / ${match.rounds}` : "Solo practice"} · {match.level}
                </div>
                <h2>{match.phase === "preview" ? "Memorize the poster" : "Rebuild from memory"}</h2>
                <Timer match={match} sound={sound} />
              </div>
              {match.phase === "preview" ? <Poster pieces={match.target} palette={match.palette} /> : <Editor state={match} submit={submit} />}
              {match.locked[1 - me] && <small>Opponent locked in</small>}
            </section>
          )}
          {match.phase === "result" && <Results match={match} ready={ready} leave={leave} />}
          {match.phase === "cancelled" && (
            <div className="center">
              <h2>Opponent disconnected</h2>
              <p>The match ended without a winner.</p>
              <button className="primary" onClick={leave}>
                Main menu
              </button>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
        </main>
      )}
      <dialog
        ref={dialog}
        onCancel={(e) => {
          e.preventDefault();
          if (busy) leave();
          else open(null);
        }}
        onClick={(e) => {
          if (e.target === dialog.current && !busy) open(null);
        }}
      >
        <section className="panel modal">
          <button className="close icon" aria-label="Close" onClick={() => (busy ? leave() : open(null))}>
            <X />
          </button>
          {!mode ? null : mode === "exit" ? (
            <>
              <h2>Leave game?</h2>
              <p>Your current game will end.</p>
              <div className="buttons">
                <button className="secondary" onClick={() => open(null)}>
                  Stay
                </button>
                <button className="primary" onClick={leave}>
                  Leave game
                </button>
              </div>
            </>
          ) : mode === "help" ? (
            <>
              <h2>How to play</h2>
              <div className="lesson">
                <Eye />
                <div>
                  <strong>Memorize · 5s</strong>
                  <p>Look at the title, shapes and colours. Remember the gaps between them.</p>
                </div>
              </div>
              <div className="lesson">
                <Scan />
                <div>
                  <strong>Rebuild · 30s</strong>
                  <p>Drag pieces onto the poster. On Medium and Hard, resize with the corners and pick colours. Lock in or wait for time to run out.</p>
                </div>
              </div>
              <div className="lesson">
                <Trophy />
                <div>
                  <strong>Compare your posters</strong>
                  <p>
                    Easy scores position only. Medium weighs position, size and colour at 50%, 30% and 20%. Hard uses 40%, 25%, 20% and 15% for shape and text.
                    Faster rebuilds break positive ties.
                  </p>
                </div>
              </div>
              <button className="primary full" onClick={() => open(null)}>
                Got it <Check />
              </button>
            </>
          ) : (
            <>
              <h2>{mode === "solo" ? "Solo Practice" : "Multiplayer"}</h2>
              {mode !== "solo" && (
                <div className="tabs">
                  <button className={mode === "host" ? "chosen" : ""} disabled={busy} onClick={() => open("host")}>
                    <Plus />
                    Create room
                  </button>
                  <button disabled={busy} className={mode === "join" ? "chosen" : ""} onClick={() => open("join")}>
                    <LogIn />
                    Join room
                  </button>
                </div>
              )}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!busy) connect();
                }}
              >
                {mode === "join" ? (
                  <label>
                    Room code
                    <input
                      className="entry"
                      required
                      minLength={5}
                      maxLength={5}
                      value={code}
                      onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                      placeholder="ABCDE"
                    />
                  </label>
                ) : (
                  <>
                    <strong>Difficulty</strong>
                    <div className="tabs">
                      {levelOptions.map((l) => (
                        <button type="button" className={level === l ? "chosen" : ""} aria-pressed={level === l} key={l} onClick={() => setLevel(l)}>
                          {l}
                        </button>
                      ))}
                    </div>
                    <p>{descriptions[level]}</p>
                    {mode === "host" && (
                      <label className="row">
                        Rounds{" "}
                        <div className="stepper">
                          <button type="button" aria-label="Fewer rounds" disabled={rounds === 1} onClick={() => setRounds(rounds - 1)}>
                            <ArrowLeft />
                          </button>
                          {rounds}
                          <button type="button" aria-label="More rounds" disabled={rounds === 10} onClick={() => setRounds(rounds + 1)}>
                            <ArrowRight />
                          </button>
                        </div>
                      </label>
                    )}
                  </>
                )}
                {error && <p role="alert">{error}</p>}
                <button disabled={busy || (mode === "join" && code.length !== 5)} className="primary full">
                  {busy ? "Connecting…" : mode === "solo" ? "Start practice" : mode === "host" ? "Create room" : "Join room"}
                  <ChevronRight />
                </button>
              </form>
            </>
          )}
        </section>
      </dialog>
    </div>
  );
}
