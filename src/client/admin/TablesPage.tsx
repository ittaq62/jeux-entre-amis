// Les tables : celles ouvertes en ce moment (les regarder, les fermer) et les dernières parties terminées, de tous les
// jeux ou d'un seul. Le jeu choisi reste dans l'adresse : /admin/tables?jeu=bowling.

import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { TABLE_NAMES, type AdminGame, type GameId, type TableGame } from "../../shared/protocol.ts";
import { Options, SkeletonRows } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { AdminHeading, useAdmin } from "./AdminShell.tsx";
import { AdminSection, failed, GameLine, RoomLine } from "./parts.tsx";

const GAMES = Object.keys(TABLE_NAMES) as TableGame[];
const isTableGame = (v: string | null): v is TableGame => v !== null && (GAMES as string[]).includes(v);

type StatusFilter = "all" | "playing" | "lobby";

export function TablesPage() {
  const { overview, reload } = useAdmin();
  const search = useSearch();
  const [, navigate] = useLocation();
  const asked = new URLSearchParams(search).get("jeu");
  const game: TableGame | null = isTableGame(asked) ? asked : null;
  const [status, setStatus] = useState<StatusFilter>("all");
  const [games, setGames] = useState<AdminGame[] | null>(null);

  // La tournée n'a pas de parties à elle : ce sont celles de ses jeux
  const gameId: GameId | null = game && game !== "tour" ? game : null;
  useEffect(() => {
    setGames(null);
    if (game === "tour") return setGames([]);
    api
      .get<{ games: AdminGame[] }>(`/admin/recent-games${gameId ? `?game=${gameId}` : ""}`)
      .then((r) => setGames(r.games))
      .catch(failed);
  }, [game, gameId]);

  const choose = (g: TableGame | "") => navigate(g ? `/admin/tables?jeu=${g}` : "/admin/tables", { replace: true });

  const rooms = (overview?.rooms ?? []).filter((r) => (!game || r.game === game) && (status === "all" ? true : r.status === status));
  const countOf = (g: TableGame) => overview?.rooms.filter((r) => r.game === g && r.status !== "finished").length ?? 0;

  return (
    <>
      <AdminHeading title="Tables" hint="Les tables ouvertes, privées comprises, et celles terminées depuis moins d'une demi-heure.">
        <label className="admin-select">
          <span className="visually-hidden">Jeu</span>
          <select className="input" value={game ?? ""} onChange={(e) => choose(e.target.value as TableGame | "")}>
            <option value="">Tous les jeux</option>
            {GAMES.map((g) => {
              const n = countOf(g);
              return (
                <option key={g} value={g}>
                  {TABLE_NAMES[g]}
                  {n > 0 ? ` (${n})` : ""}
                </option>
              );
            })}
          </select>
        </label>
      </AdminHeading>

      <AdminSection
        title={
          <>
            {game ? `Tables de ${TABLE_NAMES[game]}` : "Tables"} <span className="hint num">{rooms.length}</span>
          </>
        }
        aside={
          <Options
            label="État des tables"
            value={status}
            onChange={setStatus}
            options={[
              { value: "all", label: "Toutes" },
              { value: "playing", label: "En partie" },
              { value: "lobby", label: "En attente" },
            ]}
          />
        }
      >
        {!overview ? (
          <SkeletonRows count={3} />
        ) : rooms.length === 0 ? (
          <p className="empty">{game ? `Aucune table de ${TABLE_NAMES[game]} en ce moment.` : "Aucune table ouverte en ce moment."}</p>
        ) : (
          <ul className="rows">
            {rooms.map((room) => (
              <RoomLine key={room.code} room={room} onClosed={reload} />
            ))}
          </ul>
        )}
      </AdminSection>

      <AdminSection title={game ? `Dernières parties de ${TABLE_NAMES[game]}` : "Dernières parties"}>
        {game === "tour" ? (
          <p className="empty">Les parties d'une tournée sont rangées avec leur jeu : choisis un jeu pour les voir.</p>
        ) : games === null ? (
          <SkeletonRows count={4} />
        ) : games.length === 0 ? (
          <p className="empty">Aucune partie terminée{game ? ` de ${TABLE_NAMES[game]}` : ""} pour l'instant.</p>
        ) : (
          <ul className="rows">
            {games.map((g) => (
              <GameLine key={g.id} game={g} />
            ))}
          </ul>
        )}
      </AdminSection>
    </>
  );
}
