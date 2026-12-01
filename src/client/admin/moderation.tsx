// La modération côté admin : la carte d'un signalement de joueur (la raison, le mot de l'auteur, ce que le serveur a vu,
// le chat tel que l'auteur l'a vu) et les actions sur le joueur signalé (classer, avertir, suspendre).

import { useState } from "react";
import { Link } from "wouter";
import {
  PLAYER_REPORT_REASON_NAMES,
  PLAYER_REPORT_STATUS_NAMES,
  WARNING_MAX,
  WARNING_MIN,
  WARNING_TEMPLATES,
  type AdminPlayerReport,
  type PlayerReportReason,
} from "../../shared/playerReport.ts";
import { BAN_REASON_MAX, TABLE_NAMES, type AdminUser, type PublicUser } from "../../shared/protocol.ts";
import { Avatar } from "../components/Avatar.tsx";
import { ConfirmButton, timeAgo } from "../components/ui.tsx";
import { api } from "../lib/api.ts";
import { toast } from "../lib/toast.ts";
import { tableLabel } from "../lib/variantLabel.ts";
import { failed } from "./parts.tsx";

const STATUS_LABEL = { lobby: "en attente", playing: "en partie", finished: "terminée" } as const;

const fullDate = (ts: number) => new Date(ts).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
const clock = (ts: number) => new Date(ts).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Un joueur cité dans un signalement : son portrait et son pseudo, menant à sa fiche */
function Who({ user, size = 24 }: { user: PublicUser | null; size?: number }) {
  if (!user) return <span className="hint">un compte supprimé depuis</span>;
  return (
    <Link href={`/admin/joueurs/${user.id}`} className="admin-who">
      <Avatar avatar={user.avatar} userId={user.id} photo={user.photo} size={size} />
      <span>{user.pseudo}</span>
    </Link>
  );
}

/**
 * Un signalement. `side` dit de quel côté on le regarde : depuis le joueur signalé (on montre l'auteur), depuis l'auteur
 * (on montre qui il a signalé), ou depuis la modération (les deux).
 */
export function PlayerReportCard({ report: r, side = "both" }: { report: AdminPlayerReport; side?: "target" | "reporter" | "both" }) {
  const ctx = r.context;
  const shared = ctx?.sharedGame ?? null;
  const targetId = r.target.id;
  const reporterId = r.reporter?.id ?? null;
  return (
    <li className={`report-card player-report is-${r.status}`}>
      <div className="report-card-head">
        <span className={`report-kind reason-${r.reason}`}>{PLAYER_REPORT_REASON_NAMES[r.reason]}</span>
        <span className={`player-report-status is-${r.status}`}>{PLAYER_REPORT_STATUS_NAMES[r.status]}</span>
        <span className="hint report-date" title={fullDate(r.createdAt)}>
          {timeAgo(r.createdAt)}
        </span>
      </div>

      <p className="player-report-who">
        {side !== "reporter" && (
          <>
            <Who user={r.reporter} /> a signalé
          </>
        )}
        {side === "reporter" && "A signalé"} {side !== "target" ? <Who user={r.target} /> : "ce joueur"}
      </p>

      {r.comment ? <p className="report-message">« {r.comment} »</p> : <p className="hint">Sans commentaire.</p>}

      <dl className="report-facts">
        <div>
          <dt>Table</dt>
          <dd>
            {ctx?.table ? (
              <>
                {ctx.table.game === "tour" ? TABLE_NAMES.tour : tableLabel(ctx.table.game, ctx.table.variant)}, table{" "}
                <strong>{ctx.table.code}</strong> ({STATUS_LABEL[ctx.table.status]}) : {ctx.table.names.join(", ") || "personne"}
              </>
            ) : r.roomCode ? (
              <>
                Table <strong>{r.roomCode}</strong>, déjà fermée au moment du signalement
              </>
            ) : (
              "Signalé depuis son profil"
            )}
          </dd>
        </div>
        <div>
          <dt>Partie commune</dt>
          <dd>
            {shared ? (
              <>
                {tableLabel(shared.game, shared.variant)}, terminée {timeAgo(shared.endedAt)} :{" "}
                {shared.players.map((p, i) => (
                  <span key={i} className={p.userId === targetId ? "is-target" : p.userId === reporterId ? "is-reporter" : undefined}>
                    {i > 0 && ", "}
                    {p.rank}. {p.name}
                    {p.bot ? " (bot)" : ""}
                  </span>
                ))}
              </>
            ) : (
              <span className="hint">
                Aucune partie terminée ensemble {r.roomCode ? "à cette table dans les 24 h" : "dans les 7 jours"} avant le signalement.
              </span>
            )}
          </dd>
        </div>
        {ctx?.targetRoom && (
          <div>
            <dt>Le joueur était</dt>
            <dd>
              à la table <strong>{ctx.targetRoom.code}</strong> ({TABLE_NAMES[ctx.targetRoom.game]})
            </dd>
          </div>
        )}
        {r.handledAt && (
          <div>
            <dt>Traité</dt>
            <dd>
              {timeAgo(r.handledAt)}
              {r.handledBy ? ` par ${r.handledBy}` : ""}
            </dd>
          </div>
        )}
      </dl>

      {r.chat && r.chat.length > 0 && (
        <details className="player-report-chat">
          <summary>
            Le chat de la table, tel que {r.reporter?.pseudo ?? "l'auteur"} l'a vu ({r.chat.length} message{r.chat.length > 1 ? "s" : ""})
          </summary>
          <ol>
            {r.chat.map((line, i) => (
              <li key={i} className={line.userId === targetId ? "is-target" : line.userId === reporterId ? "is-reporter" : undefined}>
                {line.at > 0 && <span className="hint num">{clock(line.at)}</span>}
                <strong>{line.name}</strong>
                <span>{line.text}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </li>
  );
}

/** Ce que l'admin fait d'un joueur signalé : classer ses signalements, l'avertir, le suspendre */
export function ModerationActions({
  user,
  pending,
  reason,
  onDone,
}: {
  user: AdminUser;
  /** Signalements encore à traiter */
  pending: number;
  /** La raison du signalement le plus récent : elle choisit le message proposé */
  reason: PlayerReportReason | null;
  onDone: () => void;
}) {
  const [mode, setMode] = useState<"warn" | "ban" | null>(null);
  const [message, setMessage] = useState("");
  const [why, setWhy] = useState("");
  const [busy, setBusy] = useState(false);
  const banned = user.banned !== null;
  const admin = Boolean(user.user.admin);

  async function act(body: object, done: string) {
    setBusy(true);
    try {
      await api.post(`/admin/moderation/${user.user.id}`, body);
      toast({ title: done });
      setMode(null);
      onDone();
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  const openWarn = () => {
    setMessage(WARNING_TEMPLATES[reason ?? "autre"]);
    setMode(mode === "warn" ? null : "warn");
  };
  const openBan = () => {
    setWhy(reason ? `Signalé : ${PLAYER_REPORT_REASON_NAMES[reason].toLowerCase()}` : "");
    setMode(mode === "ban" ? null : "ban");
  };

  return (
    <div className="moderation-actions">
      <div className="row-actions">
        {pending > 0 && (
          <button
            className="btn btn-sm"
            disabled={busy}
            onClick={() => void act({ action: "dismiss" }, pending > 1 ? "Signalements classés" : "Signalement classé")}
          >
            Classer sans suite
          </button>
        )}
        <button className="btn btn-sm" aria-expanded={mode === "warn"} disabled={busy} onClick={openWarn}>
          Avertir…
        </button>
        {!banned && !admin && (
          <button className="btn btn-sm btn-danger" aria-expanded={mode === "ban"} disabled={busy} onClick={openBan}>
            Suspendre…
          </button>
        )}
        {banned && <span className="admin-banned">suspendu</span>}
      </div>

      {mode === "warn" && (
        <form
          className="stack-sm moderation-form"
          onSubmit={(e) => {
            e.preventDefault();
            void act({ action: "warn", message }, "Avertissement envoyé");
          }}
        >
          <label className="field">
            <span className="field-label">Le message qu'il lira à sa prochaine visite</span>
            <textarea
              className="input admin-textarea"
              rows={3}
              value={message}
              maxLength={WARNING_MAX}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <div className="admin-form-foot">
            <span className="hint">Il ne saura pas qui l'a signalé.</span>
            <button className="btn btn-primary btn-sm" disabled={busy || message.trim().length < WARNING_MIN}>
              Envoyer l'avertissement
            </button>
          </div>
        </form>
      )}

      {mode === "ban" && (
        <div className="stack-sm moderation-form">
          <input
            className="input"
            value={why}
            maxLength={BAN_REASON_MAX}
            onChange={(e) => setWhy(e.target.value)}
            placeholder="Raison, gardée pour toi (facultatif)"
            aria-label="Raison de la suspension"
          />
          <p className="hint">Il est déconnecté tout de suite et ne peut plus se reconnecter. Tu pourras le réactiver depuis sa fiche.</p>
          <div className="row-actions">
            <ConfirmButton
              className="btn btn-sm btn-danger"
              confirm="Suspendre ?"
              disabled={busy}
              onConfirm={() => void act({ action: "ban", reason: why }, "Compte suspendu")}
            >
              Suspendre le compte
            </ConfirmButton>
          </div>
        </div>
      )}
    </div>
  );
}
