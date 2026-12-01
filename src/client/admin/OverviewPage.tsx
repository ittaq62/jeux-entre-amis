// La vue d'ensemble : ce qui se passe en ce moment, ce qui attend l'admin, et les dernières parties. Chaque bloc mène à sa
// rubrique.

import { Link } from "wouter";
import { SkeletonRows, timeAgo } from "../components/ui.tsx";
import { AdminHeading, useAdmin } from "./AdminShell.tsx";
import { AdminSection, GameLine, LedgerRow } from "./parts.tsx";

/** Une chose qui attend l'admin, ou « rien à signaler » */
function Todo({
  href,
  count,
  one,
  many,
  none,
  calm,
}: {
  href: string;
  count: number;
  one: string;
  many: string;
  none: string;
  /** Ce n'est pas une urgence : le nombre reste discret */
  calm?: boolean;
}) {
  return (
    <li className={`admin-todo ${count > 0 && !calm ? "is-due" : ""}`}>
      <Link href={href}>
        {count > 0 ? (
          <>
            <span className={`admin-todo-count num ${calm ? "is-calm" : ""}`}>{count}</span> {count > 1 ? many : one}
          </>
        ) : (
          none
        )}
      </Link>
    </li>
  );
}

export function OverviewPage() {
  const { overview } = useAdmin();
  const open = overview?.rooms.filter((r) => r.status !== "finished") ?? [];
  const seated = open.reduce((n, r) => n + r.humans, 0);

  return (
    <>
      <AdminHeading
        title="Administration"
        hint="Visible par les admins seulement. Les chiffres se mettent à jour toutes les 15 secondes."
      />
      {!overview ? (
        <SkeletonRows count={4} />
      ) : (
        <div className="admin-grid">
          <div className="admin-col">
            <AdminSection title="En ce moment">
              <dl className="ledger">
                <LedgerRow label="Joueurs en ligne" value={overview.online} strong />
                <LedgerRow label="Tables ouvertes" value={open.length} detail={`${seated} joueur${seated > 1 ? "s" : ""} assis`} />
                <LedgerRow label="Comptes" value={overview.accounts} detail={`${overview.newThisWeek} cette semaine`} />
                <LedgerRow label="Parties jouées" value={overview.games} detail={`${overview.gamesToday} en 24 h`} />
                <LedgerRow label="Comptes suspendus" value={overview.banned} />
              </dl>
              <Link href="/admin/statistiques" className="admin-more">
                Toutes les statistiques
              </Link>
            </AdminSection>

            <AdminSection title="À traiter">
              <ul className="admin-todos">
                <Todo
                  href="/admin/moderation"
                  count={overview.playerReports}
                  one="signalement de joueur à regarder"
                  many="signalements de joueurs à regarder"
                  none="Aucun joueur signalé à regarder."
                />
                <Todo
                  href="/admin/retours"
                  count={overview.newReports}
                  one="bug ou idée à lire"
                  many="bugs ou idées à lire"
                  none="Aucun bug ni idée à lire."
                />
                <Todo
                  href="/admin/jeux"
                  calm
                  count={overview.betaGames.length}
                  one="jeu encore en bêta"
                  many="jeux encore en bêta"
                  none="Tous les jeux sont ouverts à tous."
                />
              </ul>
              {overview.announcement && (
                <p className="hint">
                  Annonce en cours, envoyée {timeAgo(overview.announcement.at)} : « {overview.announcement.text} »{" "}
                  <Link href="/admin/annonces">Voir</Link>
                </p>
              )}
            </AdminSection>
          </div>

          <div className="admin-col">
            <AdminSection
              title="Dernières parties"
              aside={
                <Link href="/admin/tables" className="admin-more">
                  Par jeu
                </Link>
              }
            >
              {overview.recentGames.length === 0 ? (
                <p className="empty">Aucune partie terminée pour l'instant.</p>
              ) : (
                <ul className="rows">
                  {overview.recentGames.slice(0, 8).map((g) => (
                    <GameLine key={g.id} game={g} />
                  ))}
                </ul>
              )}
            </AdminSection>
          </div>
        </div>
      )}
    </>
  );
}
