// Ce que partagent les pages de l'administration : le message d'échec, les lignes de chiffres, une partie, une table et
// la fiche d'action d'un compte.

import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { PSEUDO_MAX } from "../../shared/app.ts";
import {
  BAN_REASON_MAX,
  TABLE_NAMES,
  type AdminGame,
  type AdminRoom,
  type AdminUser,
  type AdminUserAction,
} from "../../shared/protocol.ts";
import { AdminBadge } from "../components/AdminBadge.tsx";
import { Avatar } from "../components/Avatar.tsx";
import { ConfirmButton, timeAgo } from "../components/ui.tsx";
import { api, ApiError } from "../lib/api.ts";
import { tableHref } from "../lib/arrival.ts";
import { toast } from "../lib/toast.ts";
import { tableLabel } from "../lib/variantLabel.ts";

export const failed = (err: unknown) => toast({ tone: "danger", title: err instanceof ApiError ? err.message : "Ça n'a pas marché." });

/** Une rubrique de l'administration : un cadre, un titre, de quoi agir à droite du titre */
export function AdminSection({
  title,
  aside,
  children,
  className = "",
}: {
  title?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`panel admin-section ${className}`}>
      {(title || aside) && (
        <div className="admin-section-head">
          {title && <h2>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

export function LedgerRow({ label, value, detail, strong }: { label: string; value: number; detail?: string; strong?: boolean }) {
  return (
    <div className={`ledger-row ${strong ? "is-key" : ""}`}>
      <dt>
        {label}
        {detail && <span className="ledger-detail">{detail}</span>}
      </dt>
      <dd className="num">{value.toLocaleString("fr-FR")}</dd>
    </div>
  );
}

/** Une durée en mots courts : « 45 s », « 7 min », « 1 h 30 » */
export function shortDuration(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** Les adversaires d'une partie : les six premiers, puis combien d'autres (une épreuve de la Cour en compte trente) */
export function againstLine(players: { name: string; bot: boolean }[], shown = 6): string {
  if (players.length === 0) return "personne";
  const names = players.slice(0, shown).map((p) => `${p.name}${p.bot ? " (bot)" : ""}`);
  const more = players.length - shown;
  return more > 0 ? `${names.join(", ")} et ${more} autre${more > 1 ? "s" : ""}` : names.join(", ");
}

/** Une partie terminée : qui gagne, à quoi, contre qui, quand */
export function GameLine({ game }: { game: AdminGame }) {
  const [winner, ...others] = game.players;
  return (
    <li className="row">
      <span className="row-text">
        <strong>
          {winner ? `${winner.name}${winner.bot ? " (bot)" : ""} gagne` : "Partie"}, {tableLabel(game.game, game.variant)}
          {game.rounds > 1 ? `, ${game.rounds} manches` : ""}
        </strong>
        <span className="hint">contre {againstLine(others)}</span>
      </span>
      <span className="hint">{timeAgo(game.endedAt)}</span>
    </li>
  );
}

/** Une table ouverte : qui l'a ouverte, à quoi on y joue, qui est assis ; la regarder ou la fermer */
export function RoomLine({ room, onClosed }: { room: AdminRoom; onClosed: () => void }) {
  const status = room.status === "playing" ? "en partie" : room.status === "lobby" ? "en attente" : "terminée";
  async function close() {
    try {
      await api.del(`/admin/rooms/${room.code}`);
      toast({ title: `Table ${room.code} fermée` });
      onClosed();
    } catch (err) {
      failed(err);
    }
  }
  return (
    <li className="row admin-room">
      <span className="room-code">{room.code}</span>
      <span className="row-text">
        <strong>
          {room.game === "tour"
            ? room.hostName
              ? `Tournée de ${room.hostName}`
              : "Tournée sans hôte"
            : room.hostName
              ? `Table de ${room.hostName}`
              : "Table sans hôte"}
        </strong>
        <span className="hint">
          {room.game === "tour" ? TABLE_NAMES.tour : tableLabel(room.game, room.variant)}, {room.humans} joueur
          {room.humans > 1 ? "s" : ""}
          {room.bots > 0 ? ` et ${room.bots} bot${room.bots > 1 ? "s" : ""}` : ""}, {status},{" "}
          {room.visibility === "public" ? "ouverte à tous" : "privée"}
          {room.names.length > 0 && <> : {room.names.join(", ")}</>}
        </span>
      </span>
      <span className="row-actions">
        <Link href={tableHref(room.code, "watch")} className="btn btn-sm">
          Regarder
        </Link>
        <ConfirmButton className="btn btn-sm btn-danger" confirm="Sûr ?" onConfirm={() => void close()}>
          Fermer
        </ConfirmButton>
      </span>
    </li>
  );
}

/** Les actions sur un compte : renommer, retirer la photo, remettre à zéro, nommer admin, suspendre, supprimer */
export function UserActions({
  user,
  meId,
  onUpdated,
  onDeleted,
}: {
  user: AdminUser;
  meId: string;
  onUpdated: (u: AdminUser) => void;
  onDeleted: (id: string) => void;
}) {
  const [pseudo, setPseudo] = useState(user.pending ? "" : user.user.pseudo);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const self = user.user.id === meId;
  const isAdmin = Boolean(user.user.admin);

  useEffect(() => {
    setPseudo(user.pending ? "" : user.user.pseudo);
    setReason("");
  }, [user.user.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: AdminUserAction, done: string) {
    setBusy(true);
    try {
      const res = await api.post<{ user: AdminUser }>(`/admin/users/${user.user.id}`, action);
      onUpdated(res.user);
      toast({ title: done });
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  async function remove() {
    setBusy(true);
    try {
      await api.del(`/admin/users/${user.user.id}`);
      toast({ title: "Compte supprimé" });
      onDeleted(user.user.id);
    } catch (err) {
      failed(err);
      setBusy(false);
    }
  }

  return (
    <div className="admin-sheet">
      {user.banned && (
        <p className="admin-ban-note">
          Suspendu {timeAgo(user.banned.at)}
          {user.banned.reason ? ` : ${user.banned.reason}` : "."}
        </p>
      )}

      <form
        className="admin-action"
        onSubmit={(e) => {
          e.preventDefault();
          void act({ action: "rename", pseudo }, "Pseudo changé");
        }}
      >
        <label className="field">
          <span className="field-label">Pseudo</span>
          <span className="join-row">
            <input className="input" value={pseudo} maxLength={PSEUDO_MAX} onChange={(e) => setPseudo(e.target.value)} />
            <button className="btn" disabled={busy || !pseudo.trim() || pseudo === user.user.pseudo}>
              Renommer
            </button>
          </span>
        </label>
      </form>

      <div className="admin-action">
        <span className="field-label">Profil</span>
        <div className="row-actions">
          {user.user.photo > 0 && (
            <ConfirmButton className="btn btn-sm" onConfirm={() => void act({ action: "removePhoto" }, "Photo retirée")} disabled={busy}>
              Retirer la photo
            </ConfirmButton>
          )}
          <ConfirmButton
            className="btn btn-sm"
            onConfirm={() => void act({ action: "resetStats" }, "Statistiques remises à zéro")}
            disabled={busy}
          >
            Remettre stats et points à zéro
          </ConfirmButton>
          {!self && (
            <ConfirmButton
              className="btn btn-sm"
              onConfirm={() => void act({ action: "setAdmin", on: !isAdmin }, isAdmin ? "Rôle d'admin retiré" : "Nommé admin")}
              disabled={busy}
            >
              {isAdmin ? "Retirer le rôle d'admin" : "Nommer admin"}
            </ConfirmButton>
          )}
        </div>
      </div>

      {!self && (
        <div className="admin-action">
          <span className="field-label">Sanctions</span>
          {user.banned ? (
            <div className="row-actions">
              <button className="btn btn-sm" disabled={busy} onClick={() => void act({ action: "unban" }, "Compte réactivé")}>
                Réactiver le compte
              </button>
            </div>
          ) : isAdmin ? (
            <p className="hint">Un admin ne peut pas être suspendu : retire-lui d'abord le rôle.</p>
          ) : (
            <div className="stack-sm">
              <input
                className="input"
                value={reason}
                maxLength={BAN_REASON_MAX}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Raison, gardée pour toi (facultatif)"
                aria-label="Raison de la suspension"
              />
              <p className="hint">Le joueur est déconnecté tout de suite et ne peut plus se reconnecter.</p>
              <div className="row-actions">
                <ConfirmButton
                  className="btn btn-sm btn-danger"
                  confirm="Suspendre ?"
                  onConfirm={() => void act({ action: "ban", reason }, "Compte suspendu")}
                  disabled={busy}
                >
                  Suspendre le compte
                </ConfirmButton>
              </div>
            </div>
          )}
          <div className="row-actions admin-delete">
            <ConfirmButton
              className="btn btn-sm btn-danger"
              confirm="Supprimer pour de bon ?"
              onConfirm={() => void remove()}
              disabled={busy}
            >
              Supprimer le compte
            </ConfirmButton>
            <span className="hint">Efface le compte, ses amis, ses stats et sa photo.</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** L'en-tête d'une fiche de compte : portrait, pseudo, email, ancienneté, chiffres */
export function UserHead({ user }: { user: AdminUser }) {
  const since = new Date(user.createdAt).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  return (
    <div className="admin-sheet-head">
      <Avatar avatar={user.user.avatar} userId={user.user.id} photo={user.user.photo} size={64} />
      <div>
        <h3>
          {user.pending ? "Sans pseudo" : user.user.pseudo} {user.user.admin && <AdminBadge />}
        </h3>
        <p className="hint">{user.email}</p>
        <p className="hint">
          Inscrit le {since}, vu {timeAgo(user.lastSeenAt)}
          {user.online ? ", en ligne" : ""}. {user.played} partie{user.played > 1 ? "s" : ""}, {user.won} gagnée
          {user.won > 1 ? "s" : ""}, {user.points.toLocaleString("fr-FR")} points.
        </p>
        {!user.pending && (
          <Link href={`/joueur/${encodeURIComponent(user.user.pseudo)}`} className="admin-profile-link">
            Voir son profil public
          </Link>
        )}
      </div>
    </div>
  );
}
