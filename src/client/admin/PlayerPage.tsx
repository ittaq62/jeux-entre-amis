// La fiche d'un joueur : qui il est, où il joue en ce moment (pour aller le regarder), ses dernières parties (avec qui,
// à quelle place, combien de temps), les signalements reçus et envoyés, les avertissements, et la gestion du compte.

import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "wouter";
import type { AdminPlayerGame, AdminPlayerSheet } from "../../shared/admin.ts";
import { TABLE_NAMES } from "../../shared/protocol.ts";
import { Icon } from "../components/Icon.tsx";
import { SkeletonRows, timeAgo } from "../components/ui.tsx";
import { api, ApiError } from "../lib/api.ts";
import { tableHref } from "../lib/arrival.ts";
import { tableLabel } from "../lib/variantLabel.ts";
import { useSession } from "../stores/session.ts";
import { NotFound } from "../pages/NotFoundPage.tsx";
import { useAdmin } from "./AdminShell.tsx";
import { ModerationActions, PlayerReportCard } from "./moderation.tsx";
import { AdminSection, failed, shortDuration, UserActions, UserHead } from "./parts.tsx";

/** Une partie vue depuis la fiche : sa place, le jeu, avec qui, quand et combien de temps */
function SheetGame({ game, userId }: { game: AdminPlayerGame; userId: string }) {
  const others = game.players.filter((p) => p.userId !== userId);
  const won = game.rank === 1;
  return (
    <li className="row admin-sheet-game">
      <span className={`admin-rank ${won ? "is-first" : ""}`} aria-label={`${game.rank}e place`}>
        {game.rank}
      </span>
      <span className="row-text">
        <strong>{tableLabel(game.game, game.variant)}</strong>
        <span className="hint">
          avec{" "}
          {others.length === 0
            ? "personne"
            : others.map((p, i) => (
                <span key={i}>
                  {i > 0 && ", "}
                  {p.userId && !p.bot ? <Link href={`/admin/joueurs/${p.userId}`}>{p.name}</Link> : `${p.name}${p.bot ? " (bot)" : ""}`}
                </span>
              ))}
        </span>
      </span>
      <span
        className="hint admin-sheet-when"
        title={new Date(game.endedAt).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" })}
      >
        {timeAgo(game.endedAt)}
        <br />
        {shortDuration(Math.max(0, (game.endedAt - game.startedAt) / 1000))}
      </span>
    </li>
  );
}

export function PlayerPage({ id }: { id: string }) {
  const me = useSession((s) => s.user)!;
  const { reload } = useAdmin();
  const [, navigate] = useLocation();
  const [sheet, setSheet] = useState<AdminPlayerSheet | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(() => {
    api
      .get<AdminPlayerSheet>(`/admin/users/${encodeURIComponent(id)}`)
      .then(setSheet)
      .catch((err: unknown) => (err instanceof ApiError && err.status === 404 ? setMissing(true) : failed(err)));
  }, [id]);
  useEffect(load, [load]);

  if (missing) return <NotFound title="Ce compte n'existe plus" text="Il a peut-être été supprimé." />;
  if (!sheet)
    return (
      <>
        <BackLink />
        <SkeletonRows count={5} />
      </>
    );

  const { user, room, received, sent, warnings, games } = sheet;
  const pending = received.filter((r) => r.status === "new");
  const latestReason = (pending[0] ?? received[0])?.reason ?? null;
  const dismissedSent = sent.filter((r) => r.status === "dismissed").length;
  const done = () => {
    load();
    reload();
  };

  return (
    <>
      <BackLink />
      <section className="panel admin-section admin-player-head">
        <UserHead user={user} />
        <ul className="admin-facts">
          <li>
            {user.online ? <span className="dot dot-online" /> : <span className="dot" />}
            {user.online ? "En ligne" : `Vu ${timeAgo(user.lastSeenAt)}`}
          </li>
          <li>
            {sheet.friends} ami{sheet.friends > 1 ? "s" : ""}
          </li>
          <li className={pending.length > 0 ? "is-due" : undefined}>
            {received.length === 0
              ? "Jamais signalé"
              : `${received.length} signalement${received.length > 1 ? "s" : ""} reçu${received.length > 1 ? "s" : ""}${pending.length > 0 ? `, ${pending.length} à traiter` : ""}`}
          </li>
          {warnings.length > 0 && (
            <li>
              Averti {warnings.length} fois{warnings[0] ? `, la dernière ${timeAgo(warnings[0].at)}` : ""}
            </li>
          )}
        </ul>
        {room ? (
          <div className="admin-now">
            <span>
              En ce moment à la table <strong className="room-code">{room.code}</strong> ({TABLE_NAMES[room.game]},{" "}
              {room.status === "playing" ? "en partie" : room.status === "lobby" ? "en attente" : "terminée"})
            </span>
            <Link href={tableHref(room.code, "watch")} className="btn btn-sm btn-primary">
              <Icon name="eye" size={16} /> Regarder
            </Link>
          </div>
        ) : null}
        {!user.pending && <ModerationActions user={user} pending={pending.length} reason={latestReason} onDone={done} />}
      </section>

      <div className="admin-grid">
        <div className="admin-col">
          <AdminSection
            title={
              <>
                Signalements reçus <span className="hint num">{received.length}</span>
              </>
            }
          >
            {received.length === 0 ? (
              <p className="empty">Personne ne l'a signalé.</p>
            ) : (
              <ul className="report-list">
                {received.map((r) => (
                  <PlayerReportCard key={r.id} report={r} side="target" />
                ))}
              </ul>
            )}
          </AdminSection>

          {warnings.length > 0 && (
            <AdminSection title="Avertissements">
              <ul className="rows">
                {warnings.map((w) => (
                  <li key={w.id} className="row">
                    <span className="row-text">
                      <span className="admin-sent-text">{w.message}</span>
                      <span className="hint">
                        {timeAgo(w.at)}
                        {w.from ? `, par ${w.from}` : ""} · {w.seenAt ? `lu ${timeAgo(w.seenAt)}` : "pas encore lu"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </AdminSection>
          )}

          <AdminSection
            title={
              <>
                Signalements envoyés <span className="hint num">{sent.length}</span>
              </>
            }
          >
            {sent.length === 0 ? (
              <p className="empty">Il n'a signalé personne.</p>
            ) : (
              <>
                {dismissedSent > 0 && (
                  <p className="hint">
                    {dismissedSent} sur {sent.length} classé{dismissedSent > 1 ? "s" : ""} sans suite.
                  </p>
                )}
                <ul className="report-list">
                  {sent.map((r) => (
                    <PlayerReportCard key={r.id} report={r} side="reporter" />
                  ))}
                </ul>
              </>
            )}
          </AdminSection>

          <AdminSection title="Gérer le compte">
            <UserActions
              user={user}
              meId={me.id}
              onUpdated={(u) => {
                setSheet((s) => s && { ...s, user: u });
                reload();
              }}
              onDeleted={() => {
                reload();
                navigate("/admin/joueurs", { replace: true });
              }}
            />
          </AdminSection>
        </div>

        <div className="admin-col">
          <AdminSection
            title={
              <>
                Dernières parties <span className="hint num">{games.length}</span>
              </>
            }
          >
            {games.length === 0 ? (
              <p className="empty">Aucune partie terminée.</p>
            ) : (
              <ul className="rows">
                {games.map((g) => (
                  <SheetGame key={g.id} game={g} userId={user.user.id} />
                ))}
              </ul>
            )}
          </AdminSection>
        </div>
      </div>
    </>
  );
}

function BackLink() {
  return (
    <Link href="/admin/joueurs" className="admin-back">
      <Icon name="back" size={16} /> Joueurs
    </Link>
  );
}
