import { useState } from "react";
import { ANNOUNCE_MS } from "../../shared/announce.ts";
import { GAME_NAMES, type LobbyRoom, type SeatView } from "../../shared/protocol.ts";
import {
  DEFAULT_CAPITALE_TEAM,
  END_CHOICES,
  END_GAMES_MAX,
  END_GAMES_MIN,
  maxExtras,
  votedRules,
  GAME_END_HOLD_MS,
  gameModifiers,
  gameVariants,
  INTERMISSION_MS,
  RULES_MODES,
  TOUR_BOT_LEVELS,
  fitsGame,
  TOUR_GAMES,
  TOUR_MAX_PLAYERS,
  TOUR_POINTS,
  TOUR_TEAM_COLORS,
  TOUR_TEAMS,
  type TourBotLevel,
  type TourClientMessage,
  type TourEnd,
  type TourRulesMode,
  type TourView,
} from "../../shared/tour.ts";
import { Check, Options } from "../components/ui.tsx";
import { useSession } from "../stores/session.ts";
import { TableLobby, TableSize } from "../game/TableLobby.tsx";
import { TeamsPanel } from "../game/TeamsPanel.tsx";
import { TeamRules } from "../capitale/TeamRules.tsx";
import { ReadyVote, TourSound } from "./TourParts.tsx";
import { gamesCount, ProgrammeStrip, TourGamesSheet } from "./TourProgramme.tsx";

interface Props {
  view: TourView;
  send: (msg: TourClientMessage) => void;
  unread: number;
  onOpenChat: () => void;
  onLeave: () => void;
}

/** La tournée vue comme une table : les joueurs à la place des sièges, pour le salon d'attente commun */
export function lobbyRoomOf(view: TourView): LobbyRoom {
  const players = view.members.filter((m) => m.role === "player" && !m.left);
  const seats: SeatView[] = players.map((m) => ({
    id: m.userId,
    kind: m.kind,
    userId: m.kind === "bot" ? null : m.userId,
    name: m.name,
    avatar: m.avatar,
    photo: m.photo,
    connected: m.connected,
    autoplay: false,
    isHost: m.isHost,
    admin: m.admin,
    ...(m.team !== null ? { team: m.team } : {}),
  }));
  const watchers = view.members
    .filter((m) => m.role === "spectator" && !m.left && m.connected)
    .map((m) => ({ userId: m.userId, name: m.name }));
  return {
    code: view.code,
    game: "tour",
    status: view.status === "lobby" ? "lobby" : view.status === "finished" ? "finished" : "playing",
    settings: { visibility: view.settings.visibility, maxPlayers: view.settings.maxPlayers, lateJoin: Boolean(view.settings.lateJoin) },
    seats,
    spectators: [...watchers, ...view.spectators],
    you: {
      userId: view.you.userId,
      seatId: view.you.role === "player" ? view.you.userId : null,
      isHost: view.you.isHost,
      isAdmin: view.you.isAdmin,
    },
  };
}

// Des mots courts : les quatre façons de finir tiennent sur une ligne, même au téléphone (le compteur et la phrase dessous
// disent le reste)
const END_KINDS: { value: TourEnd["kind"]; label: string }[] = [
  { value: "games", label: "Jeux" },
  { value: "score", label: "Score" },
  { value: "time", label: "Durée" },
  { value: "endless", label: "Sans fin" },
];

/** La valeur proposée par défaut quand l'hôte change de façon de finir */
function endOf(kind: TourEnd["kind"]): TourEnd {
  switch (kind) {
    case "games":
      return { kind, count: 5 };
    case "score":
      return { kind, target: 50 };
    case "time":
      return { kind, minutes: 60 };
    case "endless":
      return { kind };
  }
}

export function TourLobby({ view, send, unread, onOpenChat, onLeave }: Props) {
  const room = lobbyRoomOf(view);
  const isHost = view.you.isHost;
  const s = view.settings;
  // Les jeux qu'on peut mettre au programme : ceux ouverts à ce compte (un jeu en bêta, seulement pour l'administrateur
  // du site), plus ceux déjà cochés par un autre hôte
  const mine = useSession((st) => st.games);
  const pickable = TOUR_GAMES.filter((g) => mine.includes(g) || s.games.includes(g));
  const present = room.seats.filter((x) => x.connected);
  const count = present.length;
  const humans = present.filter((x) => x.kind === "human").length;
  const bots = room.seats.filter((x) => x.kind === "bot").length;
  const fitting = s.games.filter((g) => fitsGame(g, Math.max(2, count)));
  const red = present.filter((x) => x.team === 0).length;
  const teamsOk = !s.teams || (red > 0 && red * 2 === count);
  const canStart = count >= 2 && humans > 0 && fitting.length > 0 && teamsOk;
  const startHint =
    count < 2
      ? "Il faut au moins deux joueurs : envoie le lien à tes amis ou ajoute un bot."
      : humans === 0
        ? "Il faut au moins un vrai joueur dans la tournée."
        : fitting.length === 0
          ? `Aucun jeu coché n'accueille ${count} joueurs.`
          : !teamsOk
            ? `Il faut deux équipes de même taille : c'est ${red} contre ${count - red}.`
            : undefined;
  const update = (settings: Extract<TourClientMessage, { t: "settings" }>["settings"]) => send({ t: "settings", settings });
  // Le choix des jeux, dans sa fenêtre : la liste de tous les jeux ne tient plus dans le salon
  const [sheet, setSheet] = useState(false);
  const table = Math.max(2, count);
  const skipped = s.games.filter((g) => !fitsGame(g, table));

  const end = s.end;
  const endValues =
    end.kind === "score"
      ? END_CHOICES.score.map((v) => ({ value: v, label: `${v} points` }))
      : end.kind === "time"
        ? END_CHOICES.time.map((v) => ({ value: v, label: `${v} min` }))
        : [];
  const endValue = end.kind === "score" ? end.target : end.kind === "time" ? end.minutes : 0;

  // Chaque jeu une seule fois : la tournée ne dure pas plus de jeux qu'il n'y en a de cochés. Le compteur va de un en un,
  // jusqu'aux jeux cochés (une seule fois) ou jusqu'à la borne du site (un jeu peut revenir)
  const longest = s.once ? s.games.length : END_GAMES_MAX;
  const length = end.kind === "games" ? Math.min(end.count, longest) : 0;
  const setLength = (n: number) => update({ end: { kind: "games", count: Math.max(END_GAMES_MIN, Math.min(END_GAMES_MAX, n)) } });
  const summary = [
    `${gamesCount(s.games.length)} au programme`,
    end.kind === "games"
      ? `fin après ${gamesCount(length)}`
      : end.kind === "score"
        ? `premier à ${end.target} points`
        : end.kind === "time"
          ? `fin au bout de ${end.minutes} min`
          : "sans fin",
    s.teams ? "deux équipes" : "chacun pour soi",
    `règles ${s.rules === "base" ? "de base" : s.rules === "random" ? "au hasard" : "votées"}`,
  ].join(" · ");

  return (
    <TableLobby
      kind="tour"
      room={room}
      send={(msg) => send(msg)}
      unread={unread}
      onOpenChat={onOpenChat}
      onLeave={onLeave}
      shareTitle="Viens faire une tournée"
      startLabel="Lancer la tournée"
      hostWillStart="va lancer la tournée"
      canStart={canStart}
      startHint={startHint}
      topActions={<TourSound />}
      // Le vote n'a lieu que s'il y a d'autres vrais joueurs que l'hôte ; sinon, on attend l'hôte comme avant
      vote={
        view.voters.some((id) => id !== view.hostId) ? (
          <ReadyVote
            view={view}
            send={send}
            action="la tournée part"
            hint={
              !isHost && !canStart ? startHint : !isHost ? `Ou ${room.seats.find((x) => x.isHost)?.name ?? "l'hôte"} la lance.` : undefined
            }
          />
        ) : undefined
      }
      seatNote={(seat) => (s.teams && seat.team !== undefined ? TOUR_TEAMS[seat.team as 0 | 1] : null)}
      aside={
        s.teams && room.seats.length > 0 ? (
          <TeamsPanel room={room} send={(msg) => send(msg)} names={TOUR_TEAMS} colors={TOUR_TEAM_COLORS} />
        ) : undefined
      }
      // Au pied de la liste des joueurs plutôt que sur une ligne à part
      playersFoot={
        view.you.member && view.you.role === "player" ? (
          <div className="tour-role">
            <button className="btn btn-ghost btn-sm" onClick={() => send({ t: "watch" })}>
              Je préfère regarder
            </button>
          </div>
        ) : undefined
      }
      summary={summary}
      rules={
        <>
          <div className="field">
            <div className="tour-prog-head">
              <span className="field-label">
                Au programme{" "}
                <span className="hint num">
                  {s.games.length} sur {pickable.length}
                </span>
              </span>
              <button type="button" className="btn btn-sm" onClick={() => setSheet(true)}>
                {isHost ? "Choisir les jeux" : "Voir les jeux"}
              </button>
            </div>
            <ProgrammeStrip games={s.games} players={table} />
            {skipped.length > 0 && (
              <p className="hint tour-prog-skip">
                À {table}, {skipped.map((g) => GAME_NAMES[g]).join(", ")} {skipped.length > 1 ? "seront passés" : "sera passé"} : trop de
                joueurs.
              </p>
            )}
            <div className="rule-list">
              <div className="rule-row" onClick={() => isHost && update({ once: !s.once })}>
                <Check label="Chaque jeu une seule fois" checked={s.once} disabled={!isHost} onChange={() => {}} />
                <span>
                  <strong>Chaque jeu une seule fois</strong>
                  <span className="hint">
                    {s.once ? "Un jeu joué ne revient plus." : "Sinon, un jeu peut revenir, jamais deux fois de suite."}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div className="field">
            <span className="field-label">Fin de la tournée</span>
            {/* La façon de finir et combien, sur une ligne quand la place le permet */}
            <div className="tour-end-row">
              <Options<TourEnd["kind"]>
                label="Fin de la tournée"
                value={end.kind}
                disabled={!isHost}
                onChange={(k) => update({ end: endOf(k) })}
                options={END_KINDS}
              />
              {end.kind === "games" && (
                <div className="tour-end-count">
                  <div className="stepper">
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={!isHost || length <= END_GAMES_MIN}
                      onClick={() => setLength(length - 1)}
                      aria-label="Un jeu de moins"
                    >
                      −
                    </button>
                    <strong className="num" aria-live="polite">
                      {length}
                    </strong>
                    <button
                      type="button"
                      className="btn btn-icon btn-sm"
                      disabled={!isHost || length >= longest}
                      onClick={() => setLength(length + 1)}
                      aria-label="Un jeu de plus"
                    >
                      +
                    </button>
                  </div>
                  <span>jeu{length > 1 ? "x" : ""}</span>
                  {isHost && s.once && length < s.games.length && (
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLength(s.games.length)}>
                      Tous les jeux cochés
                    </button>
                  )}
                </div>
              )}
              {endValues.length > 0 && (
                <Options<number>
                  label="Combien"
                  value={endValue}
                  disabled={!isHost}
                  onChange={(v) => update({ end: end.kind === "score" ? { kind: "score", target: v } : { kind: "time", minutes: v } })}
                  options={endValues}
                />
              )}
            </div>
            <p className="hint" style={{ margin: 0 }}>
              {end.kind === "games"
                ? s.once && length >= s.games.length
                  ? `Chaque jeu une seule fois : la tournée s'arrête quand les ${gamesCount(s.games.length)} cochés sont passés.`
                  : `La tournée s'arrête après ${gamesCount(length)}.`
                : end.kind === "score"
                  ? `La tournée s'arrête dès qu'un joueur${s.teams ? " (ou une équipe)" : ""} atteint ${end.target} points.`
                  : end.kind === "time"
                    ? `Au bout de ${end.minutes} minutes, le jeu en cours est le dernier.`
                    : "On enchaîne jusqu'à ce que l'hôte arrête la tournée."}
            </p>
          </div>

          <div className="field">
            <span className="field-label">Classement</span>
            <Options<"solo" | "teams">
              label="Classement"
              value={s.teams ? "teams" : "solo"}
              disabled={!isHost}
              onChange={(v) => update({ teams: v === "teams" })}
              options={[
                { value: "solo", label: "Chacun pour soi" },
                { value: "teams", label: "Deux équipes" },
              ]}
            />
            <p className="hint" style={{ margin: 0 }}>
              Points à chaque jeu : {TOUR_POINTS.map((p, i) => `${i + 1}${i === 0 ? "er" : "e"} ${p}`).join(", ")}, puis 1 point.
              {s.teams && ` Les ${TOUR_TEAMS[0]} et les ${TOUR_TEAMS[1]} additionnent les points de leurs joueurs.`}
              {s.teams && s.games.includes("capitale") && " Capitale en équipes se règle dans « Plus de règles »."}
            </p>
          </div>

          <TourGamesSheet
            open={sheet}
            onClose={() => setSheet(false)}
            games={s.games}
            pickable={pickable}
            players={table}
            isHost={isHost}
            onChange={(games) => update({ games })}
          />
        </>
      }
      moreRules={
        <>
          <div className="field">
            <span className="field-label">Règles des jeux</span>
            <Options<TourRulesMode>
              label="Règles des jeux"
              value={s.rules}
              disabled={!isHost}
              onChange={(rules) => update({ rules })}
              options={(Object.keys(RULES_MODES) as TourRulesMode[]).map((v) => ({ value: v, label: RULES_MODES[v].label }))}
            />
            <p className="hint" style={{ margin: 0 }}>
              {RULES_MODES[s.rules].hint}
            </p>
            {s.rules !== "base" && (
              // Une ligne par jeu coché : repliée, pour que la liste ne s'allonge pas avec le programme
              <details className="variant-details">
                <summary>Les règles possibles de chaque jeu ({gamesCount(s.games.length)})</summary>
                <ul className="variant-list">
                  {s.games.map((g) => {
                    // Un format (ils s'excluent), puis des règles à part : au hasard, tirées chacune de son côté et cumulables ;
                    // votées, chacune oui ou non
                    const extra = s.rules === "random" ? gameModifiers(g) : votedRules(g);
                    return (
                      <li key={g}>
                        <strong>{GAME_NAMES[g]}</strong> :{" "}
                        {gameVariants(g)
                          .map((v) => v.name)
                          .join(", ")}
                        {extra.length > 0 && (
                          <span className="hint">
                            {" "}
                            ·{" "}
                            {s.rules === "random"
                              ? extra.length > maxExtras(g)
                                ? `en plus, jusqu'à ${maxExtras(g)} au hasard`
                                : "en plus, au hasard"
                              : "en plus, chacune votée oui ou non"}{" "}
                            : {extra.map((m) => m.name).join(", ")}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </details>
            )}
          </div>

          {s.teams && s.games.includes("capitale") && (
            <div className="field tour-cap-team">
              <span className="field-label">Capitale en équipes</span>
              <span className="field-sub">
                Réglé à part, pour chaque partie de Capitale
                {s.rules === "random" ? ", jamais tiré au sort avec les règles" : s.rules === "vote" ? ", hors du vote" : ""} (à 4 joueurs
                ou plus, en équipes égales).
              </span>
              <TeamRules
                s={s.capitaleTeam ?? DEFAULT_CAPITALE_TEAM}
                disabled={!isHost}
                update={(patch) => update({ capitaleTeam: { ...(s.capitaleTeam ?? DEFAULT_CAPITALE_TEAM), ...patch } })}
              />
            </div>
          )}

          <div className="field">
            <span className="field-label">Niveau des bots</span>
            <Options<TourBotLevel>
              label="Niveau des bots"
              value={s.botLevel}
              disabled={!isHost}
              onChange={(botLevel) => update({ botLevel })}
              options={(Object.keys(TOUR_BOT_LEVELS) as TourBotLevel[]).map((v) => ({ value: v, label: TOUR_BOT_LEVELS[v].label }))}
            />
            <p className="hint" style={{ margin: 0 }}>
              {bots === 0 ? "Ajoute des bots dans la liste des joueurs pour compléter la tournée. " : ""}
              {s.botLevel === "easy"
                ? "Apprenti à Briques, Mousse à la bataille navale."
                : s.botLevel === "normal"
                  ? "Confirmé à Briques, Chasseur à la bataille navale."
                  : "Expert à Briques, Amiral à la bataille navale."}{" "}
              Ils jouent toute la tournée, marquent leurs points comme tout le monde, et cèdent leur place à un ami qui arrive.
            </p>
          </div>

          <TableSize room={room} send={(msg) => send(msg)} max={TOUR_MAX_PLAYERS} />
        </>
      }
      help={<TourHelp teams={s.teams} />}
    />
  );
}

/** Comment se passe une tournée : le tirage, l'entracte, l'annonce à chaque table, la feuille de fin, les points et les titres */
function TourHelp({ teams }: { teams: boolean }) {
  return (
    <div className="lobby-help">
      <h2>Comment jouer</h2>
      <p>
        <strong>Le but :</strong> finir la tournée avec le plus de points. La même bande enchaîne plusieurs jeux, et ta place à chacun
        rapporte des points{teams ? ", qui s'ajoutent à ceux de ton équipe" : ""}.
      </p>
      <ul>
        <li>
          La tournée part quand l'hôte la lance, ou dès que la moitié des joueurs a appuyé sur <strong>Je suis prêt</strong>.
        </li>
        <li>
          Chaque jeu est tiré au sort parmi ceux cochés qui accueillent tout le monde, jamais deux fois de suite le même quand il y a le
          choix.
        </li>
        <li>
          Entre deux jeux, un entracte de {INTERMISSION_MS / 1000} s : le classement, le tirage du jeu suivant et ses règles (un peu plus
          long quand on les vote). Il part plus tôt quand la moitié des joueurs est prête.
        </li>
        <li>
          À la table, une annonce de {ANNOUNCE_MS / 1000} s montre le jeu, ses règles et les équipes, le temps de choisir ton skin. Quand
          tous ont appuyé sur <strong>Je suis prêt</strong>, la partie part tout de suite.
        </li>
        <li>
          À la fin d'un jeu, sa feuille de résultats reste {GAME_END_HOLD_MS / 1000} s ; quand tous ceux qui l'ont joué ont appuyé sur{" "}
          <strong>Continuer</strong>, on n'attend plus : place à l'entracte, ou au podium après le dernier jeu.
        </li>
        <li>
          Points à chaque jeu selon ta place : {TOUR_POINTS.map((p, i) => `${i + 1}${i === 0 ? "er" : "e"} ${p}`).join(", ")}, puis 1 point.
        </li>
        <li>À la fin, le podium, et jusqu'à cinq titres pour les exploits de la tournée (deux au plus par joueur).</li>
      </ul>
    </div>
  );
}
