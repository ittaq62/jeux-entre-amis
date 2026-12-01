// Le programme d'une tournée au salon : une bande de petites affiches et un bouton, au lieu de la liste de tous les jeux
// (elle grandissait à chaque nouveau jeu et faisait défiler le salon). Le choix se fait dans une fenêtre à part, rangée par
// familles, qu'on coche d'un coup ou jeu par jeu.

import { useLayoutEffect, useRef, useState } from "react";
import { GAME_NAMES, type GameId } from "../../shared/protocol.ts";
import { fitsGame, GAME_SEATS, TOUR_GAME_GROUPS, TOUR_GAMES } from "../../shared/tour.ts";
import { Modal } from "../components/ui.tsx";
import { GameTicket } from "./TourParts.tsx";

/** L'écart entre deux petites affiches de la bande (voir .tour-prog-strip) */
const STRIP_GAP = 6;

/** « 3 jeux », « 1 jeu », « aucun jeu » */
export const gamesCount = (n: number) => (n === 0 ? "aucun jeu" : `${n} jeu${n > 1 ? "x" : ""}`);

/**
 * Les jeux au programme en petites affiches, sur une seule ligne : autant qu'il en tient dans la largeur, puis « +N ». La
 * bande garde la même hauteur avec 3 jeux ou avec 30, au téléphone comme sur un grand écran.
 */
export function ProgrammeStrip({ games, players }: { games: GameId[]; players: number }) {
  const strip = useRef<HTMLUListElement>(null);
  // Combien de places tient la ligne : mesuré sur la largeur de la bande et celle d'une affiche
  const [room, setRoom] = useState(games.length);
  useLayoutEffect(() => {
    const ul = strip.current;
    if (!ul) return;
    const measure = () => {
      const first = ul.firstElementChild as HTMLElement | null;
      if (!first || ul.clientWidth === 0) return;
      setRoom(Math.max(2, Math.floor((ul.clientWidth + STRIP_GAP) / (first.offsetWidth + STRIP_GAP))));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(ul);
    return () => observer.disconnect();
  }, []);
  const shown = games.length > room ? games.slice(0, room - 1) : games;
  const rest = games.length - shown.length;
  return (
    <ul ref={strip} className="tour-prog-strip" aria-label={`Au programme : ${games.map((g) => GAME_NAMES[g]).join(", ")}`}>
      {shown.map((g) => (
        <li key={g} title={GAME_NAMES[g]}>
          <GameTicket game={g} size="sm" off={!fitsGame(g, players)} />
        </li>
      ))}
      {rest > 0 && (
        <li className="tour-prog-more num" aria-hidden="true">
          +{rest}
        </li>
      )}
    </ul>
  );
}

/**
 * Choisir les jeux de la tournée. Chaque coche part tout de suite au serveur, comme les autres réglages du salon ; seul
 * « Tout décocher » reste dans la fenêtre tant qu'aucun jeu n'est recoché (une tournée sans jeu n'existe pas : le
 * programme d'avant tient jusque-là).
 */
export function TourGamesSheet({
  open,
  onClose,
  games,
  pickable,
  players,
  isHost,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  /** Les jeux cochés */
  games: GameId[];
  /** Ceux qu'on peut cocher (les jeux ouverts à ce compte, plus ceux déjà au programme) */
  pickable: GameId[];
  /** Combien de joueurs sont là : un jeu qui ne les accueille pas tous sera passé */
  players: number;
  isHost: boolean;
  onChange: (games: GameId[]) => void;
}) {
  const [cleared, setCleared] = useState(false);
  const chosen = cleared ? [] : games;
  const close = () => {
    setCleared(false);
    onClose();
  };
  const set = (next: GameId[]) => {
    if (!isHost) return;
    // Dans l'ordre du catalogue, comme le serveur les garde
    const ordered = TOUR_GAMES.filter((g) => next.includes(g));
    if (ordered.length === 0) return setCleared(true);
    setCleared(false);
    onChange(ordered);
  };
  const toggle = (game: GameId) => set(chosen.includes(game) ? chosen.filter((g) => g !== game) : [...chosen, game]);
  const toggleGroup = (list: GameId[]) =>
    set(list.every((g) => chosen.includes(g)) ? chosen.filter((g) => !list.includes(g)) : [...chosen, ...list]);

  // Les familles, avec les seuls jeux qu'on peut cocher ; un jeu qui n'en aurait pas va dans « Autres »
  const grouped = new Set(TOUR_GAME_GROUPS.flatMap((g) => g.games));
  const groups = [
    ...TOUR_GAME_GROUPS.map((g) => ({ ...g, games: g.games.filter((x) => pickable.includes(x)) })),
    { id: "autres", label: "Autres", games: pickable.filter((g) => !grouped.has(g)) },
  ].filter((g) => g.games.length > 0);
  const skipped = chosen.filter((g) => !fitsGame(g, players));

  return (
    <Modal open={open} onClose={close} title="Les jeux de la tournée" wide>
      <div className="tour-sheet">
        <div className="tour-sheet-top">
          <p className="hint">
            <strong className="num">
              {chosen.length === 0 ? "Aucun jeu coché" : `${gamesCount(chosen.length)} coché${chosen.length > 1 ? "s" : ""}`}
            </strong>{" "}
            sur {pickable.length}. Les jeux cochés sortent au hasard
            {skipped.length > 0
              ? ` ; à ${players}, ${skipped.map((g) => GAME_NAMES[g]).join(", ")} ${skipped.length > 1 ? "seront passés" : "sera passé"}`
              : ""}
            .
          </p>
          {isHost && (
            <div className="tour-sheet-all">
              <button type="button" className="btn btn-sm" disabled={chosen.length === pickable.length} onClick={() => set(pickable)}>
                Tout cocher
              </button>
              <button type="button" className="btn btn-sm btn-ghost" disabled={chosen.length === 0} onClick={() => setCleared(true)}>
                Tout décocher
              </button>
            </div>
          )}
        </div>

        {groups.map((group) => {
          const on = group.games.filter((g) => chosen.includes(g)).length;
          return (
            <section key={group.id} className="tour-sheet-group" aria-label={group.label}>
              <h3>
                <button
                  type="button"
                  role="checkbox"
                  className="tour-group-toggle"
                  aria-checked={on === group.games.length ? true : on > 0 ? "mixed" : false}
                  disabled={!isHost}
                  onClick={() => toggleGroup(group.games)}
                >
                  {/* La case, pour l'œil : le bouton entier coche ou décoche la famille */}
                  <span className="check" aria-hidden="true" aria-checked={on === group.games.length ? true : on > 0 ? "mixed" : false} />
                  {group.label}
                  <span className="hint num">
                    {on} sur {group.games.length}
                  </span>
                </button>
              </h3>
              <div className="tour-games">
                {group.games.map((game) => {
                  const picked = chosen.includes(game);
                  const fits = fitsGame(game, players);
                  return (
                    <button
                      key={game}
                      type="button"
                      className={`tour-game-pick ${picked ? "is-on" : ""} ${fits ? "" : "is-full"}`}
                      aria-pressed={picked}
                      aria-label={`${GAME_NAMES[game]}, ${fits ? `${GAME_SEATS[game].min} à ${GAME_SEATS[game].max} joueurs` : `${GAME_SEATS[game].max} joueurs au plus : il sera passé`}`}
                      disabled={!isHost}
                      onClick={() => toggle(game)}
                    >
                      <GameTicket game={game} size="sm" dim={!picked} off={picked && !fits} />
                      <span className="tour-game-text">
                        <strong>{GAME_NAMES[game]}</strong>
                        <span className="hint">
                          {fits
                            ? `${GAME_SEATS[game].min} à ${GAME_SEATS[game].max} joueurs`
                            : `${GAME_SEATS[game].max} au plus : il sera passé`}
                        </span>
                      </span>
                      {/* La case, pour l'œil seulement : le bouton entier est la commande (un bouton dans un bouton n'est pas permis) */}
                      <span className="check" aria-hidden="true" aria-checked={picked} />
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        <div className="tour-sheet-foot">
          {cleared && <p className="hint">Coche au moins un jeu : d'ici là, le programme reste celui d'avant.</p>}
          <button type="button" className="btn btn-primary" onClick={close}>
            {isHost ? "C'est bon" : "Fermer"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
