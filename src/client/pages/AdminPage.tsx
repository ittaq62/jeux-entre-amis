import { Redirect, Route, Switch, useLocation, useSearch } from "wouter";
import { AdminHeading, AdminShell, useAdmin } from "../admin/AdminShell.tsx";
import { AnnouncePage } from "../admin/AnnouncePage.tsx";
import { GamesPage } from "../admin/GamesPage.tsx";
import { ModerationPage } from "../admin/ModerationPage.tsx";
import { OverviewPage } from "../admin/OverviewPage.tsx";
import { PlayerPage } from "../admin/PlayerPage.tsx";
import { PlayersPage } from "../admin/PlayersPage.tsx";
import { StatsPage } from "../admin/StatsPage.tsx";
import { TablesPage } from "../admin/TablesPage.tsx";
import { AppHeader } from "../components/AppHeader.tsx";
import { useSession } from "../stores/session.ts";
import { AdminReports } from "./AdminReports.tsx";
import { NotFound } from "./NotFoundPage.tsx";

/** Les bugs, problèmes et idées envoyés depuis la fin des parties et le menu du compte */
function FeedbackPage() {
  const { overview, reload } = useAdmin();
  return (
    <>
      <AdminHeading
        title="Bugs et idées"
        hint="Ce que les joueurs envoient avec « Signaler un problème » : un bug, un problème ou une idée, avec le jeu, la table et l'appareil."
      />
      <AdminReports fresh={overview?.newReports ?? 0} onChange={reload} />
    </>
  );
}

/**
 * L'administration, une rubrique par adresse : /admin (vue d'ensemble), /admin/statistiques, /admin/joueurs (et la fiche
 * /admin/joueurs/<id>), /admin/moderation, /admin/tables, /admin/jeux, /admin/annonces, /admin/retours.
 */
export function AdminPage() {
  const me = useSession((s) => s.user)!;
  const [location] = useLocation();
  const search = useSearch();

  if (!me.admin)
    return (
      <div className="felt page">
        <AppHeader />
        <p className="empty center-text" style={{ margin: "60px auto" }}>
          Cette page est réservée à l'administrateur du site.
        </p>
      </div>
    );

  // L'ancienne adresse de l'onglet des signalements
  if (location === "/admin" && new URLSearchParams(search).get("onglet") === "signalements")
    return <Redirect to="/admin/retours" replace />;

  return (
    <AdminShell>
      <Switch>
        <Route path="/admin" component={OverviewPage} />
        <Route path="/admin/statistiques" component={StatsPage} />
        <Route path="/admin/joueurs" component={PlayersPage} />
        <Route path="/admin/joueurs/:id">{(params) => <PlayerPage key={params.id} id={params.id} />}</Route>
        <Route path="/admin/moderation" component={ModerationPage} />
        <Route path="/admin/tables" component={TablesPage} />
        <Route path="/admin/jeux" component={GamesPage} />
        <Route path="/admin/annonces" component={AnnouncePage} />
        <Route path="/admin/retours" component={FeedbackPage} />
        <Route>
          <NotFound title="Cette rubrique n'existe pas" text="Choisis-en une dans le menu de l'administration." />
        </Route>
      </Switch>
    </AdminShell>
  );
}
