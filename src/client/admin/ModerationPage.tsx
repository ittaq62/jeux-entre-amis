// La modération : les joueurs signalés, un bloc par joueur (ceux qui ont des signalements à traiter d'abord), avec ce
// que chaque signalement dit et de quoi agir. Pour voir ce qu'il fait d'autre (ses parties, sa table du moment), sa fiche.

import { useCallback, useEffect, useState } from "react";
import { Link } from "wouter";
import type { AdminModeration, AdminReportedPlayer } from "../../shared/playerReport.ts";
import { PLAYER_REPORT_CHAT_DAYS, PLAYER_REPORT_KEEP_DAYS } from "../../shared/playerReport.ts";
import { PlayerName } from "../components/AdminBadge.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { Options, SkeletonRows, timeAgo } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { AdminHeading, useAdmin } from "./AdminShell.tsx";
import { ModerationActions, PlayerReportCard } from "./moderation.tsx";
import { failed } from "./parts.tsx";

/** Les signalements déjà traités d'un joueur restent repliés : on les ouvre au besoin */
const SHOWN_OPEN = 3;

function ReportedPlayer({ entry, onDone }: { entry: AdminReportedPlayer; onDone: () => void }) {
  const { user, pending, reports } = entry;
  const [all, setAll] = useState(false);
  const fresh = reports.filter((r) => r.status === "new");
  const old = reports.filter((r) => r.status !== "new");
  const shown = all ? reports : fresh.length > 0 ? fresh : old.slice(0, SHOWN_OPEN);
  const hidden = reports.length - shown.length;
  return (
    <section className={`panel admin-section reported-player ${pending > 0 ? "is-due" : ""}`}>
      <div className="reported-head">
        <Link href={`/admin/joueurs/${user.user.id}`} className="row-who">
          <span className="avatar-wrap">
            <Avatar avatar={user.user.avatar} userId={user.user.id} photo={user.user.photo} size={44} />
            <span className={`dot presence-dot ${user.online ? "dot-online" : ""}`} />
          </span>
          <span className="row-text">
            <strong>
              <PlayerName name={user.user.pseudo} admin={user.user.admin} />
            </strong>
            <span className="hint">
              {pending > 0 ? `${pending} à traiter · ` : ""}
              {entry.reporters} personne{entry.reporters > 1 ? "s" : ""} l'{entry.reporters > 1 ? "ont" : "a"} signalé
              {entry.warnings > 0 ? ` · averti ${entry.warnings} fois` : ""} · dernier {timeAgo(entry.lastAt)}
            </span>
          </span>
        </Link>
        <Link href={`/admin/joueurs/${user.user.id}`} className="btn btn-sm">
          Sa fiche
        </Link>
      </div>

      <ModerationActions user={user} pending={pending} reason={(fresh[0] ?? reports[0])?.reason ?? null} onDone={onDone} />

      <ul className="report-list">
        {shown.map((r) => (
          <PlayerReportCard key={r.id} report={r} side="target" />
        ))}
      </ul>
      {hidden > 0 && (
        <button className="btn btn-sm btn-ghost reported-more" onClick={() => setAll(true)}>
          Voir {hidden === 1 ? "l'autre signalement" : `les ${hidden} autres signalements`}
        </button>
      )}
    </section>
  );
}

export function ModerationPage() {
  const { overview, reload } = useAdmin();
  const [scope, setScope] = useState<"pending" | "all">("pending");
  const [list, setList] = useState<AdminModeration | null>(null);

  const load = useCallback(() => {
    api
      .get<AdminModeration>(`/admin/moderation${scope === "all" ? "?all=1" : ""}`)
      .then(setList)
      .catch(failed);
  }, [scope]);
  // Un nouveau signalement (la pastille bouge) recharge la liste
  useEffect(load, [load, overview?.playerReports]);

  const done = () => {
    load();
    reload();
  };

  return (
    <>
      <AdminHeading
        title="Modération"
        hint={`Les joueurs signalés par les autres. Le joueur signalé n'en sait rien ; s'il est averti, il lit ton message à sa prochaine visite. Les messages du chat joints s'effacent au bout de ${PLAYER_REPORT_CHAT_DAYS} jours, les signalements au bout de ${Math.round(PLAYER_REPORT_KEEP_DAYS / 30)} mois.`}
      >
        <Options
          label="Quels joueurs"
          value={scope}
          onChange={setScope}
          options={[
            { value: "pending", label: "À traiter" },
            { value: "all", label: "Tous" },
          ]}
        />
      </AdminHeading>

      {list === null ? (
        <SkeletonRows count={3} />
      ) : list.players.length === 0 ? (
        <section className="panel admin-section">
          <p className="empty">
            {scope === "pending" ? "Aucun signalement à traiter. Tout le monde est sage." : "Personne n'a encore été signalé."}
          </p>
        </section>
      ) : (
        list.players.map((entry) => <ReportedPlayer key={entry.user.user.id} entry={entry} onDone={done} />)
      )}
    </>
  );
}
