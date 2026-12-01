import { motion } from "motion/react";
import { useEffect, useState, type CSSProperties } from "react";
import { GAME_NAMES, type GameId } from "../../shared/protocol.ts";
import { fitsGame, type TourClientMessage, type TourView } from "../../shared/tour.ts";
import { Avatar } from "../components/Avatar.tsx";
import { ReportButton } from "../components/ReportButton.tsx";
import { lateJoinHint } from "../../shared/lateJoin.ts";
import { ConfirmButton, Options } from "../components/ui.tsx";
import { formatClock, useCountdown } from "../lib/countdown.ts";
import { play } from "../lib/sound.ts";
import { usePrefs } from "../stores/prefs.ts";
import { drawSchedule } from "./drawTiming.ts";
import { GameTicket, playedGames, ReadyVote, rulesName, Standings, TourTop } from "./TourParts.tsx";
import { ProgrammeStrip } from "./TourProgramme.tsx";
import { TourRules } from "./TourRules.tsx";

interface Props {
  view: TourView;
  send: (msg: TourClientMessage) => void;
  serverOffset: number;
  unread: number;
  onOpenChat: () => void;
  onLeave: () => void;
}

/** Entre deux jeux : les résultats du jeu qui vient de finir, le classement, et le tirage du suivant. */
export function TourIntermission({ view, send, serverOffset, unread, onOpenChat, onLeave }: Props) {
  const last = playedGames(view).at(-1) ?? null;
  const left = useCountdown(view.next?.at ?? null, serverOffset);
  const isHost = view.you.isHost;
  const paused = view.next !== null && view.next.at === null;
  const players = view.members.filter((m) => m.role === "player" && !m.left && m.connected).length;
  // Comme au serveur : une place libre, ou un bot qui la cède
  const seated = view.members.filter((m) => m.role === "player" && !m.left);
  const canSit = seated.length < view.settings.maxPlayers || seated.some((m) => m.kind === "bot");
  const lateJoin = Boolean(view.settings.lateJoin);
  const seatOf = (id: string) => view.members.find((m) => m.userId === id);
  const [now, setNow] = useState(() => Date.now() + serverOffset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + serverOffset), 15_000);
    return () => clearInterval(t);
  }, [serverOffset]);
  // Le tirage révèle le jeu, puis vient le tour des règles ; un nouveau tirage repart de zéro
  const drawKey = view.next ? `${view.games.length}-${view.next.game}` : "";
  const [revealedKey, setRevealedKey] = useState("");
  const revealed = drawKey !== "" && revealedKey === drawKey;
  // Les dernières secondes du compte à rebours se font entendre
  const lastSeconds = !paused && !view.notice && left !== null && left > 0 && left <= 5;
  useEffect(() => {
    if (lastSeconds) play("tick", { volume: 0.55, rate: left === 1 ? 1.25 : 1 });
  }, [lastSeconds, left]);
  const lastRules = last && view.settings.rules !== "base" ? rulesName(last.game, last.variant) : null;

  return (
    <div className="felt page tour-page">
      <TourTop view={view} now={now} unread={unread} onOpenChat={onOpenChat} onLeave={onLeave} />
      <main className="tour-break">
        <div className="break-left">
          <section className="tour-draw panel" aria-label="Prochain jeu">
            <h2>{view.games.length === 0 ? "Premier jeu" : "Prochain jeu"}</h2>
            {view.next ? (
              <TourDraw
                key={drawKey}
                games={view.settings.games}
                pick={view.next.game}
                players={players}
                onDone={() => setRevealedKey(drawKey)}
              />
            ) : view.settings.games.length >= REEL_FROM ? (
              // Pas de tirage en cours : le programme en petit, sans rangées qui s'empilent
              <ProgrammeStrip games={view.settings.games} players={Math.max(2, players)} />
            ) : (
              <div className="tour-draw-row">
                {view.settings.games.map((g) => (
                  <GameTicket key={g} game={g} dim off={!fitsGame(g, Math.max(2, players))} />
                ))}
              </div>
            )}
            <TourRules view={view} send={send} revealed={revealed} />
            <div className={`tour-countdown ${lastSeconds ? "is-last" : ""}`} aria-live="polite">
              {view.notice ? (
                <p className="tour-notice">{view.notice}</p>
              ) : paused ? (
                <p>
                  <strong>En pause.</strong> {isHost ? "Relance quand tout le monde est prêt." : "L'hôte relancera la tournée."}
                </p>
              ) : view.next && left !== null ? (
                <p>
                  {/* Le nom du jeu n'est pas écrit ici : c'est le tirage qui le révèle */}
                  Départ dans{" "}
                  <strong key={lastSeconds ? left : "clock"} className="num countdown-num">
                    {left > 59 ? formatClock(left) : `${left} s`}
                  </strong>
                </p>
              ) : null}
            </div>
            {view.next && <ReadyVote view={view} send={send} action="le jeu est lancé" />}
            {isHost && (
              <div className="tour-host-actions">
                {view.next && !paused && (
                  <button className="btn btn-primary" onClick={() => send({ t: "launch" })}>
                    Lancer maintenant
                  </button>
                )}
                {view.next && !paused && (
                  <button className="btn" onClick={() => send({ t: "pause" })}>
                    Pause
                  </button>
                )}
                {(paused || !view.next) && (
                  <button className="btn btn-primary" onClick={() => send({ t: "resume" })}>
                    Reprendre
                  </button>
                )}
                <ConfirmButton className="btn btn-ghost" confirm="Terminer maintenant ?" onConfirm={() => send({ t: "finish" })}>
                  Terminer la tournée
                </ConfirmButton>
              </div>
            )}
            {isHost && (
              <div className="field tour-late">
                <span className="field-label">Rejoindre en cours de route</span>
                <Options<"yes" | "no">
                  label="Rejoindre en cours de route"
                  value={lateJoin ? "yes" : "no"}
                  onChange={(v) => send({ t: "settings", settings: {}, lateJoin: v === "yes" })}
                  options={[
                    { value: "yes", label: "Oui" },
                    { value: "no", label: "Non" },
                  ]}
                />
                <p className="hint" style={{ margin: 0 }}>
                  {lateJoinHint("tour", lateJoin)}
                </p>
              </div>
            )}
            {view.you.member && view.you.role === "spectator" && canSit && lateJoin && (
              <button className="btn" onClick={() => send({ t: "sit" })}>
                Jouer au prochain jeu
              </button>
            )}
            {view.you.member && view.you.role === "spectator" && !lateJoin && (
              <p className="hint" style={{ margin: 0 }}>
                La tournée n'accepte plus de joueurs en cours de route : tu la suis, sans y entrer.
              </p>
            )}
            {view.you.role === "player" && view.members.find((m) => m.userId === view.you.userId)?.waiting && (
              <p className="hint" style={{ margin: 0 }}>
                Tu entres dans la tournée au prochain jeu.
              </p>
            )}
          </section>

          {last?.results && (
            // Le dernier jeu : son podium ; les points de chacun sont dans le classement
            <section className="tour-last paper" aria-label="Résultats du dernier jeu">
              <GameTicket game={last.game} size="sm" />
              <div className="tour-last-text">
                <p className="tour-last-title">
                  {GAME_NAMES[last.game]}
                  <span>
                    {" "}
                    · jeu {last.index}
                    {lastRules ? ` · ${lastRules}` : ""}
                  </span>
                </p>
                <ol className="tour-last-podium">
                  {last.results
                    .filter((r) => r.rank <= 3)
                    .slice(0, 3)
                    .map((r) => {
                      const m = seatOf(r.userId);
                      return (
                        <li key={r.userId} className={r.userId === view.you.userId ? "is-me" : ""}>
                          <span className={`tour-last-rank place-${r.rank} num`}>{r.rank}</span>
                          {m && <Avatar avatar={m.avatar} userId={m.userId} photo={m.photo} size={22} />}
                          <span className="tour-last-name">{r.name}</span>
                          <b className="num">+{r.points}</b>
                        </li>
                      );
                    })}
                </ol>
                <ReportButton
                  game={last.game}
                  variant={lastRules}
                  code={last.code}
                  tour={view.code}
                  role={last.players.includes(view.you.userId) ? "player" : "watcher"}
                />
              </div>
            </section>
          )}
        </div>

        <section className="tour-standings panel" aria-label="Classement de la tournée">
          <h2>Classement</h2>
          <Standings view={view} last={last} meId={view.you.userId} celebrate teams={view.settings.teams} />
        </section>
      </main>
    </div>
  );
}

/**
 * À partir de combien de jeux au programme le tirage défile dans un bandeau d'une ligne : en dessous, toutes les affiches
 * tiennent sur deux rangées au plus ; au-delà, les rangées s'empilaient et poussaient le classement hors de l'écran.
 */
const REEL_FROM = 9;
/** Les affiches montées de chaque côté de la lumière : le cadre coupe celles qui dépassent */
const REEL_SIDE = 5;

/**
 * Le tirage : les dés roulent, la lumière passe d'une affiche à l'autre, ralentit, et s'arrête sur le jeu tiré. Avec
 * beaucoup de jeux, ce sont les affiches qui défilent sous la lumière, au centre d'un bandeau, comme une roue de loterie.
 */
function TourDraw({ games, pick, players, onDone }: { games: GameId[]; pick: GameId; players: number; onDone: () => void }) {
  const reduced = usePrefs((s) => s.reducedEffects);
  const target = Math.max(0, games.indexOf(pick));
  // Le pas de la lumière, compté sans revenir à zéro : l'affiche éclairée est `step` modulo le nombre de jeux, et le
  // bandeau avance toujours dans le même sens
  const [step, setStep] = useState(reduced ? target : 0);
  // Le temps d'un glissement du bandeau : court quand la lumière file, plus long quand elle hésite
  const [slide, setSlide] = useState(0);
  const [done, setDone] = useState(reduced);
  // La tournée est rediffusée à chaque arrivée : le tirage ne repart que si le programme change vraiment
  const count = games.length;
  const lit = step % Math.max(1, count);
  const table = Math.max(2, players);

  useEffect(() => {
    if (reduced || count <= 1) {
      setStep(target);
      setDone(true);
      onDone();
      return;
    }
    play("tourShake");
    // La durée est fixée d'avance selon le nombre de jeux (voir drawTiming.ts), les pas s'y répartissent
    const { steps, doneAt } = drawSchedule(count, target);
    const timers = steps.map(({ at }, k) =>
      setTimeout(() => {
        setSlide(Math.min(420, ((steps[k + 1]?.at ?? doneAt) - at) * 0.9));
        setStep(k + 1);
        play("tourTick", { volume: 0.16 });
      }, at),
    );
    timers.push(
      setTimeout(() => {
        setDone(true);
        play("tourThrow");
        play("tourReveal", { delay: 120 });
        onDone();
      }, doneAt),
    );
    return () => timers.forEach(clearTimeout);
    // Le tirage ne repart que si le programme change vraiment, pas à chaque nouvelle vue
  }, [count, target, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  if (count >= REEL_FROM) {
    const slots = Array.from({ length: 2 * REEL_SIDE + 1 }, (_, i) => i - REEL_SIDE);
    return (
      <div className={`tour-reel ${done ? "is-done" : ""}`} style={{ "--slide": `${Math.round(slide)}ms` } as CSSProperties}>
        {slots.map((offset) => {
          const v = step + offset;
          const g = games[((v % count) + count) % count]!;
          const center = offset === 0;
          return (
            <span
              key={v}
              className={`tour-reel-slot ${center ? "is-center" : ""}`}
              style={{ "--at": offset } as CSSProperties}
              aria-hidden={!center}
            >
              <GameTicket game={g} lit={!done && center} chosen={done && center} dim={done && !center} off={!fitsGame(g, table)} />
            </span>
          );
        })}
      </div>
    );
  }

  return (
    <div className="tour-draw-row">
      {games.map((g, i) => (
        <motion.span
          key={g}
          animate={done && g === pick ? { scale: 1.08, y: -6 } : { scale: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 300, damping: 18 }}
        >
          <GameTicket game={g} lit={!done && i === lit} chosen={done && g === pick} dim={done && g !== pick} off={!fitsGame(g, table)} />
        </motion.span>
      ))}
    </div>
  );
}
