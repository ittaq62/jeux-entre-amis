import { useState, type FormEvent } from "react";
import {
  PLAYER_REPORT_CHAT_LINES,
  PLAYER_REPORT_COMMENT_MAX,
  PLAYER_REPORT_COMMENT_MIN,
  PLAYER_REPORT_REASON_HINTS,
  PLAYER_REPORT_REASON_NAMES,
  PLAYER_REPORT_REASONS,
  type PlayerReportReason,
  type ReportedChatLine,
} from "../../shared/playerReport.ts";
import type { ChatMessage } from "../../shared/protocol.ts";
import { api, ApiError } from "../lib/api.ts";
import { useSession } from "../stores/session.ts";
import { Icon } from "./Icon.tsx";
import { Modal } from "./ui.tsx";
import "./reportPlayer.css";

/** Le joueur qu'on signale */
export interface ReportTarget {
  id: string;
  pseudo: string;
}

/** Les derniers messages du chat, tels qu'on les a vus, pour que l'admin juge sur pièces */
function chatLines(chat: ChatMessage[] | undefined): ReportedChatLine[] {
  return (chat ?? []).slice(-PLAYER_REPORT_CHAT_LINES).map((m) => ({ userId: m.userId, name: m.name, text: m.text, at: m.at }));
}

/**
 * La fenêtre « Signaler ce joueur » : une raison, un mot facultatif (obligatoire pour « autre chose »), et ce qui part
 * avec. Depuis une table, `roomCode` et `chat` (les messages de la table) l'accompagnent ; le serveur ajoute lui-même la
 * table et la dernière partie jouée ensemble. Le joueur signalé n'en sait rien.
 */
export function ReportPlayerDialog({
  open,
  onClose,
  target,
  roomCode = null,
  chat,
}: {
  open: boolean;
  onClose: () => void;
  target: ReportTarget;
  roomCode?: string | null;
  chat?: ChatMessage[];
}) {
  const [reason, setReason] = useState<PlayerReportReason | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<"new" | "again" | null>(null);

  const lines = chatLines(chat);
  const needsWords = reason === "autre" && comment.trim().length < PLAYER_REPORT_COMMENT_MIN;
  const ready = reason !== null && !needsWords;

  function close() {
    onClose();
    // Après un envoi, la fenêtre repart de zéro ; fermée sans envoyer, elle garde le brouillon
    if (sent) {
      setSent(null);
      setReason(null);
      setComment("");
    }
    setError(null);
  }

  async function send(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.post<{ ok: true; already?: boolean }>("/player-reports", {
        targetId: target.id,
        reason,
        comment: comment.trim() || null,
        roomCode,
        chat: lines,
      });
      setSent(res.already ? "again" : "new");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "L'envoi n'a pas marché. Réessaie dans un instant.");
    }
    setBusy(false);
  }

  const joined = [
    roomCode ? `la table ${roomCode}` : null,
    "votre dernière partie ensemble s'il y en a une",
    lines.length > 0 ? `les ${lines.length} derniers messages du chat` : null,
  ].filter(Boolean);

  return (
    <Modal open={open} onClose={close} title={sent ? "Merci !" : `Signaler ${target.pseudo}`}>
      {sent ? (
        <div className="report-thanks">
          <p>
            {sent === "again"
              ? `Tu as déjà signalé ${target.pseudo} ${roomCode ? "à cette table" : "aujourd'hui"} : c'est bien noté, pas besoin de recommencer.`
              : `C'est envoyé. L'administrateur du site regarde chaque signalement et décide quoi faire. ${target.pseudo} ne saura pas que tu l'as signalé.`}
          </p>
          <button className="btn btn-primary" onClick={close} autoFocus>
            Fermer
          </button>
        </div>
      ) : (
        <form className="report-form" onSubmit={send}>
          <fieldset className="report-reasons" disabled={busy}>
            <legend className="visually-hidden">Ce qui ne va pas</legend>
            {PLAYER_REPORT_REASONS.map((r) => (
              <label key={r} className={`report-reason ${reason === r ? "is-picked" : ""}`}>
                <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} />
                <span>
                  <strong>{PLAYER_REPORT_REASON_NAMES[r]}</strong>
                  <span className="hint">{PLAYER_REPORT_REASON_HINTS[r]}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <label className="field">
            <span className="visually-hidden">Ce qui s'est passé</span>
            <textarea
              className="input report-text"
              value={comment}
              maxLength={PLAYER_REPORT_COMMENT_MAX}
              rows={3}
              disabled={busy}
              onChange={(e) => setComment(e.target.value)}
              placeholder={reason === "autre" ? "Ce qui s'est passé…" : "Ce qui s'est passé, si tu veux en dire plus (facultatif)…"}
            />
          </label>
          <p className="report-joined">
            Joint : {joined.join(", ")}. {target.pseudo} ne saura pas que tu l'as signalé.
          </p>
          {error && <p className="error-text report-error">{error}</p>}
          <div className="report-foot">
            <span className="hint num">
              {comment.length > 0 ? `${comment.length} / ${PLAYER_REPORT_COMMENT_MAX}` : needsWords ? "Quelques mots, s'il te plaît" : ""}
            </span>
            <span className="row-actions">
              <button type="button" className="btn btn-ghost" onClick={close}>
                Annuler
              </button>
              <button className="btn btn-primary" disabled={!ready || busy}>
                {busy ? <span className="spinner" /> : "Envoyer"}
              </button>
            </span>
          </div>
        </form>
      )}
    </Modal>
  );
}

/**
 * Le bouton « Signaler » d'un joueur (son profil, sa carte à une table). Rien pour soi-même. À une table, passer
 * `roomCode` et `chat` (les messages de la table) : ils partent avec le signalement.
 */
export function ReportPlayerButton({
  target,
  roomCode,
  chat,
  className = "btn btn-ghost btn-sm",
  label = "Signaler",
}: {
  target: ReportTarget;
  roomCode?: string | null;
  chat?: ChatMessage[];
  className?: string;
  label?: string;
}) {
  const me = useSession((s) => s.user);
  const [open, setOpen] = useState(false);
  if (!me || me.id === target.id) return null;
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={() => setOpen(true)}
        title={`Signaler ${target.pseudo}`}
        // Le drapeau seul (label vide) se nomme quand même pour les lecteurs d'écran
        aria-label={label ? undefined : `Signaler ${target.pseudo}`}
      >
        <Icon name="flag" size={15} />
        {label && ` ${label}`}
      </button>
      <ReportPlayerDialog open={open} onClose={() => setOpen(false)} target={target} roomCode={roomCode} chat={chat} />
    </>
  );
}
