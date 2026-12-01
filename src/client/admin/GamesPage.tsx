// Les jeux : lesquels sont encore en bêta (visibles des admins et de leurs invités seulement), lesquels sont ouverts à
// tous, avec pour chacun ses tables du moment et ses parties des huit dernières semaines.

import { useEffect, useState } from "react";
import { Link } from "wouter";
import { PLAY_WEEKS, type AdminPlay } from "../../shared/adminPlay.ts";
import { BETA_GAMES, TABLE_NAMES, type TableGame } from "../../shared/protocol.ts";
import { Check, SkeletonRows } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import { useSession } from "../stores/session.ts";
import { AdminHeading, useAdmin } from "./AdminShell.tsx";
import { AdminSection, failed } from "./parts.tsx";

const ALL = Object.keys(TABLE_NAMES) as TableGame[];
const isBetaGame = (g: TableGame) => (BETA_GAMES as readonly TableGame[]).includes(g);

export function GamesPage() {
  const { overview, reload } = useAdmin();
  const [play, setPlay] = useState<AdminPlay | null>(null);
  const [busy, setBusy] = useState<TableGame | null>(null);

  useEffect(() => {
    api.get<AdminPlay>("/admin/play").then(setPlay).catch(failed);
  }, []);

  async function toggle(game: TableGame, inBeta: boolean) {
    if (busy) return;
    setBusy(game);
    try {
      await api.post("/admin/games", { game, beta: !inBeta });
      await useSession.getState().load();
      toast({ title: inBeta ? `${TABLE_NAMES[game]} est ouvert à tous` : `${TABLE_NAMES[game]} repasse en bêta` });
      reload();
    } catch (err) {
      failed(err);
    }
    setBusy(null);
  }

  const beta = overview?.betaGames ?? [];
  const tables = (game: TableGame) => overview?.rooms.filter((r) => r.game === game && r.status !== "finished").length ?? 0;
  const played = (game: TableGame) => play?.games.find((g) => g.game === game)?.total ?? 0;
  // Les jeux en bêta d'abord : c'est là qu'il y a une décision à prendre
  const order = [...ALL].sort((a, b) => Number(beta.includes(b)) - Number(beta.includes(a)));

  return (
    <>
      <AdminHeading
        title="Jeux"
        hint="Un jeu en bêta n'apparaît que pour les admins ; leurs invités s'y assoient grâce au lien d'une table. Décoche la case pour l'ouvrir à tout le monde."
      />
      {!overview ? (
        <SkeletonRows count={6} />
      ) : (
        <AdminSection>
          <ul className="rows admin-games">
            {order.map((game) => {
              const inBeta = beta.includes(game);
              const open = tables(game);
              const total = played(game);
              return (
                <li key={game} className={`row admin-game ${inBeta ? "is-beta" : ""}`}>
                  {isBetaGame(game) ? (
                    <span className="admin-game-check">
                      <Check
                        label={`${TABLE_NAMES[game]} en bêta`}
                        checked={inBeta}
                        disabled={busy !== null}
                        onChange={() => void toggle(game, inBeta)}
                      />
                    </span>
                  ) : (
                    <span className="admin-game-check" aria-hidden="true" />
                  )}
                  <span className="row-text">
                    <strong>
                      {TABLE_NAMES[game]}{" "}
                      <span className={`admin-state ${inBeta ? "is-beta" : "is-open"}`}>{inBeta ? "bêta" : "ouvert à tous"}</span>
                    </strong>
                    <span className="hint">
                      {open > 0 ? `${open} table${open > 1 ? "s" : ""} ouverte${open > 1 ? "s" : ""}` : "Aucune table ouverte"}
                      {play && ` · ${total} partie${total > 1 ? "s" : ""} en ${PLAY_WEEKS} semaines`}
                      {!isBetaGame(game) && " · toujours ouvert"}
                    </span>
                  </span>
                  <Link href={`/admin/tables?jeu=${game}`} className="btn btn-sm">
                    Ses tables
                  </Link>
                </li>
              );
            })}
          </ul>
        </AdminSection>
      )}
    </>
  );
}
