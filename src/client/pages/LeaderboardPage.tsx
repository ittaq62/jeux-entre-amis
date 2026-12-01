import { useEffect, useState, type CSSProperties } from "react";
import { Link } from "wouter";
import { TABLE_NAMES, type PublicUser, type TableGame } from "../../shared/protocol.ts";
import { BOT_ELO, ELO_START } from "../../shared/elo.ts";
import { formatSprint } from "../lib/countdown.ts";
import { POINTS_TIME, RANKING_POINTS } from "../../shared/ranking.ts";
import { AppHeader } from "../components/AppHeader.tsx";
import { PlayerName } from "../components/AdminBadge.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Options } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { useSession } from "../stores/session.ts";
import "./leaderboard.css";

interface Entry {
  rank: number;
  user: PublicUser;
  played: number;
  won: number;
  points: number;
  elo: number;
  bestStreak: number;
  bestSprint: number | null;
}

type Sort = "points" | "elo" | "sprint";
/** Un jeu, la tournée, ou tous les jeux (leurs points additionnés) */
type Board = TableGame | "all";

/** Comment une partie rapporte des points (shared/ranking.ts), en clair */
function PointsRule() {
  return (
    <>
      Une partie rapporte selon ton résultat et le temps joué : pour {POINTS_TIME.refMinutes} minutes, {RANKING_POINTS.win} points si tu
      gagnes, {RANKING_POINTS.human} par joueur terminé derrière toi ({POINTS_TIME.opponents * RANKING_POINTS.human} au plus) et{" "}
      {POINTS_TIME.presence} pour être resté jusqu'au bout ; face à des bots, la victoire et la place comptent moitié. Une partie plus
      courte rapporte moins, une plus longue davantage, jusqu'à {POINTS_TIME.capMinutes} minutes.
    </>
  );
}

export function LeaderboardPage() {
  const me = useSession((s) => s.user);
  const games = useSession((s) => s.games);
  const tourOn = useSession((s) => s.tour);
  // « Tous les jeux » d'abord, dès qu'il y a plus d'un jeu à additionner
  const choices: Board[] = [...(games.length > 1 ? (["all"] as const) : []), ...games, ...(tourOn ? (["tour"] as const) : [])];
  const [scope, setScope] = useState<"friends" | "all">("friends");
  const [picked, setGame] = useState<Board | null>(null);
  const game: Board = picked ?? (games.length > 1 ? "all" : "uno");
  const tour = game === "tour";
  const overall = game === "all";
  const [sort, setSort] = useState<Sort>("points");
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setEntries(null);
    setFailed(false);
    api
      .get<{ entries: Entry[] }>(`/leaderboard?scope=${scope}&game=${game}&sort=${sort}`)
      .then((r) => setEntries(r.entries))
      .catch(() => setFailed(true));
  }, [scope, game, sort]);

  // Les records du solo n'existent qu'à Briques, et l'Elo se mesure jeu par jeu
  useEffect(() => {
    if ((sort === "sprint" && game !== "bricks") || (sort === "elo" && overall)) setSort("points");
  }, [game, sort, overall]);

  // Le podium : les trois premiers en grand, la liste reprend au quatrième
  const podium = entries !== null && entries.length >= 3 && !failed;
  const listed = entries ? (podium ? entries.slice(3) : entries) : [];
  const mainStat = (e: Entry): string =>
    tour
      ? `${e.won} gagnée${e.won > 1 ? "s" : ""}`
      : sort === "sprint"
        ? formatSprint(e.bestSprint ?? 0)
        : sort === "elo" && !overall
          ? `Elo ${e.elo}`
          : `${e.points.toLocaleString("fr-FR")} pts`;

  const bots =
    game === "naval"
      ? `Les bots comptent pour ${BOT_ELO.naval.mousse} (Mousse), ${BOT_ELO.naval.chasseur} (Chasseur) ou ${BOT_ELO.naval.amiral} (Amiral).`
      : game === "bricks"
        ? `Les bots comptent pour ${BOT_ELO.bricks.apprenti} (Apprenti), ${BOT_ELO.bricks.confirme} (Confirmé) ou ${BOT_ELO.bricks.expert} (Expert).`
        : game === "capitale"
          ? `Les bots comptent pour ${BOT_ELO.capitale.facile} (Facile), ${BOT_ELO.capitale.moyen} (Moyen) ou ${BOT_ELO.capitale.fort} (Fort).`
          : game === "meche"
            ? `Les bots comptent pour ${BOT_ELO.meche.facile} (Facile), ${BOT_ELO.meche.moyen} (Moyen) ou ${BOT_ELO.meche.fort} (Fort).`
            : game === "crampons"
              ? `L'ordinateur compte pour ${BOT_ELO.crampons["0"]} (Débutant) à ${BOT_ELO.crampons["3"]} (Légende).`
              : game === "culbute"
                ? `Les bots comptent pour ${BOT_ELO.culbute.facile} (Facile), ${BOT_ELO.culbute.moyen} (Moyen) ou ${BOT_ELO.culbute.fort} (Fort).`
                : game === "bolides"
                  ? `Les bots comptent pour ${BOT_ELO.bolides.facile} (Facile), ${BOT_ELO.bolides.moyen} (Moyen) ou ${BOT_ELO.bolides.fort} (Fort).`
                  : game === "escarmouche"
                    ? `Les bots comptent pour ${BOT_ELO.escarmouche.facile} (Facile), ${BOT_ELO.escarmouche.moyen} (Moyen) ou ${BOT_ELO.escarmouche.fort} (Fort).`
                    : game === "minigolf"
                      ? `Les bots comptent pour ${BOT_ELO.minigolf.facile} (Facile), ${BOT_ELO.minigolf.moyen} (Moyen) ou ${BOT_ELO.minigolf.fort} (Fort).`
                      : game === "bowling"
                        ? `Les bots comptent pour ${BOT_ELO.bowling.facile} (Facile), ${BOT_ELO.bowling.moyen} (Moyen) ou ${BOT_ELO.bowling.fort} (Fort).`
                        : game === "billard"
                          ? `Les bots comptent pour ${BOT_ELO.billard.facile} (Facile), ${BOT_ELO.billard.moyen} (Moyen) ou ${BOT_ELO.billard.fort} (Fort).`
                          : game === "cour"
                            ? `Les bots de la foule comptent pour ${BOT_ELO.cour.facile} (Facile), ${BOT_ELO.cour.moyen} (Moyen) ou ${BOT_ELO.cour.fort} (Fort).`
                            : game === "toque"
                              ? `En brigade, chaque étoile rapporte 10 points ; en duel, les commis comptent pour ${BOT_ELO.toque.facile} (Facile), ${BOT_ELO.toque.moyen} (Moyen) ou ${BOT_ELO.toque.fort} (Fort).`
                              : `Les bots comptent pour ${BOT_ELO.uno}.`;

  return (
    <div className="felt page">
      <AppHeader />
      <main className="narrow">
        <div className="page-heading">
          <h1>Classement</h1>
          <div className="tabs" role="group" aria-label="Qui afficher">
            <button aria-pressed={scope === "friends"} onClick={() => setScope("friends")}>
              Entre amis
            </button>
            <button aria-pressed={scope === "all"} onClick={() => setScope("all")}>
              Tout le monde
            </button>
          </div>
        </div>
        <div className="board-filters">
          {choices.length > 1 && (
            <Options<Board>
              label="Jeu"
              value={game}
              onChange={setGame}
              options={choices.map((g) => ({ value: g, label: g === "all" ? "Tous les jeux" : TABLE_NAMES[g] }))}
            />
          )}
          {!tour && !overall && (
            <Options<Sort>
              label="Classer par"
              value={sort}
              onChange={setSort}
              options={[
                { value: "points", label: "Points" },
                { value: "elo", label: "Elo" },
                ...(game === "bricks" ? [{ value: "sprint" as const, label: "Records 40 lignes" }] : []),
              ]}
            />
          )}
        </div>
        <p className="hint" style={{ margin: 0, maxWidth: "62ch" }}>
          {overall ? (
            <>
              Les points de tous tes jeux additionnés. <PointsRule /> Ils ne baissent jamais. L'Elo, lui, se regarde jeu par jeu.
            </>
          ) : tour ? (
            <>
              Les tournées gagnées d'abord, puis le total des points marqués en tournée (10 pour une victoire de jeu, 7 pour la 2e place…).
            </>
          ) : sort === "sprint" ? (
            <>Le meilleur temps de chacun au solo 40 lignes, du plus rapide au plus lent.</>
          ) : sort === "points" ? (
            <>
              <PointsRule /> Les points ne baissent jamais.
            </>
          ) : (
            <>
              L'Elo mesure ton niveau : il monte quand tu termines devant plus fort que toi et baisse quand tu termines derrière. Tout le
              monde part de {ELO_START}. {bots}
            </>
          )}
        </p>
        <section className="board panel">
          {failed ? (
            <p className="empty board-note">Le classement n'a pas pu se charger. Réessaie dans un instant.</p>
          ) : entries === null ? (
            <p className="hint board-note">Chargement…</p>
          ) : entries.length === 0 ? (
            <p className="empty board-note">
              {scope === "friends"
                ? tour
                  ? "Ni toi ni tes amis n'avez encore terminé de tournée."
                  : "Ni toi ni tes amis n'avez encore terminé de partie ici. La première ouvrira le tableau."
                : tour
                  ? "Personne n'a encore terminé de tournée. Lance la première depuis l'accueil."
                  : "Personne n'a encore terminé de partie. La première victoire ouvrira le tableau."}
            </p>
          ) : (
            <>
              {podium && (
                <ol className="podium" aria-label="Les trois premiers">
                  {/* Le deuxième à gauche, le premier au milieu, le troisième à droite */}
                  {[1, 0, 2].map((k) => {
                    const e = entries[k]!;
                    return (
                      <li
                        key={e.user.id}
                        className={`podium-step medal-${Math.min(e.rank, 3)} ${e.user.id === me?.id ? "is-me" : ""} rise`}
                        style={{ "--i": k } as CSSProperties}
                      >
                        <Link href={`/joueur/${encodeURIComponent(e.user.pseudo)}`} className="podium-who">
                          <Avatar avatar={e.user.avatar} userId={e.user.id} photo={e.user.photo} size={k === 0 ? 64 : 52} />
                          <strong>
                            <PlayerName name={e.user.pseudo} admin={e.user.admin} />
                          </strong>
                        </Link>
                        <span className="podium-stat num">{mainStat(e)}</span>
                        <span className="podium-block num" aria-label={`${e.rank}e place`}>
                          {e.rank}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}
              {listed.length > 0 && (
                <>
                  <div className="board-head" aria-hidden="true">
                    <span className="board-head-who">Joueur</span>
                    {tour ? (
                      <>
                        <span className="board-stat board-extra">Tournées</span>
                        <span className="board-stat board-score is-main">Gagnées</span>
                        <span className="board-stat board-score">Points</span>
                      </>
                    ) : sort === "sprint" ? (
                      <span className="board-stat board-score board-time is-main">Record</span>
                    ) : overall ? (
                      <>
                        <span className="board-stat board-extra">Victoires</span>
                        <span className="board-stat board-score is-main">Points</span>
                      </>
                    ) : (
                      <>
                        <span className="board-stat board-extra">Victoires</span>
                        <span className={`board-stat board-score ${sort === "elo" ? "is-main" : ""}`}>Elo</span>
                        <span className={`board-stat board-score ${sort === "points" ? "is-main" : ""}`}>Points</span>
                      </>
                    )}
                  </div>
                  <ol className="rows" style={{ margin: 0 }} start={podium ? 4 : 1}>
                    {listed.map((e, i) => (
                      <li
                        key={e.user.id}
                        className={`board-row ${e.user.id === me?.id ? "is-me" : ""} ${e.rank <= 3 ? `top medal-${e.rank}` : ""} rise`}
                        style={{ "--i": i + (podium ? 3 : 0) } as CSSProperties}
                      >
                        <span className="board-rank num">{e.rank}</span>
                        <Link href={`/joueur/${encodeURIComponent(e.user.pseudo)}`} className="board-who">
                          <Avatar avatar={e.user.avatar} userId={e.user.id} photo={e.user.photo} size={34} />
                          <strong>
                            <PlayerName name={e.user.pseudo} admin={e.user.admin} />
                          </strong>
                        </Link>
                        {tour ? (
                          <>
                            <span className="board-stat board-extra" aria-label={`${e.played} tournées terminées`}>
                              <strong>{e.played}</strong>
                            </span>
                            <span className="board-stat board-score is-main" aria-label={`${e.won} tournées gagnées`}>
                              <strong>{e.won}</strong>
                            </span>
                            <span className="board-stat board-score" aria-label={`${e.points} points de tournée`}>
                              <strong>{e.points.toLocaleString("fr-FR")}</strong>
                            </span>
                          </>
                        ) : sort === "sprint" ? (
                          <span
                            className="board-stat board-score board-time is-main"
                            aria-label={`Record en ${formatSprint(e.bestSprint ?? 0)}`}
                          >
                            <strong>{formatSprint(e.bestSprint ?? 0)}</strong>
                          </span>
                        ) : overall ? (
                          <>
                            <span className="board-stat board-extra" aria-label={`${e.won} victoires sur ${e.played} parties`}>
                              <strong>
                                {e.won.toLocaleString("fr-FR")} / {e.played.toLocaleString("fr-FR")}
                              </strong>
                            </span>
                            <span className="board-stat board-score is-main" aria-label={`${e.points} points`}>
                              <strong>{e.points.toLocaleString("fr-FR")}</strong>
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="board-stat board-extra" aria-label={`${e.won} victoires sur ${e.played} parties`}>
                              <strong>
                                {e.won} / {e.played}
                              </strong>
                            </span>
                            <span className={`board-stat board-score ${sort === "elo" ? "is-main" : ""}`} aria-label={`Elo ${e.elo}`}>
                              <strong>{e.elo}</strong>
                            </span>
                            <span
                              className={`board-stat board-score ${sort === "points" ? "is-main" : ""}`}
                              aria-label={`${e.points} points`}
                            >
                              <strong>{e.points.toLocaleString("fr-FR")}</strong>
                            </span>
                          </>
                        )}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </>
          )}
        </section>
        {scope === "friends" && entries !== null && entries.every((e) => e.user.id === me?.id) && (
          <p className="hint" style={{ margin: 0 }}>
            Tes amis apparaîtront ici dès qu'ils auront joué. <Link href="/amis">Ajouter des amis</Link>
          </p>
        )}
      </main>
    </div>
  );
}
